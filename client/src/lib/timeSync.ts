// High-precision Time Synchronization System
// Uses NTP-like protocol for millisecond-accurate sync across devices

interface TimeSyncMessage {
  type: "time_request" | "time_response" | "sync_ping" | "sync_pong";
  clientTimestamp: number;
  serverTimestamp?: number;
  id: string;
  deviceId: string;
}

interface SyncMeasurement {
  roundTripTime: number;
  clockOffset: number;
  timestamp: number;
  serverTime: number;
  networkLatency: number;
}

export class TimeSyncClient {
  private websocket: WebSocket | null = null;
  private measurements: SyncMeasurement[] = [];
  private syncIntervalRef: ReturnType<typeof setInterval> | null = null;
  private burstTimeouts: ReturnType<typeof setTimeout>[] = [];
  private pendingRequests: Map<string, number> = new Map();
  private clockOffset = 0;
  private networkLatency = 0;
  private isActive = false;
  private deviceId = "";

  // Configuration
  private syncInterval = 5000;
  private maxMeasurements = 10;
  private minSamples = 3;

  constructor() {
    this.handleSyncMessage = this.handleSyncMessage.bind(this);
    this.performSync = this.performSync.bind(this);
  }

  initialize(websocket: WebSocket, deviceId: string) {
    this.stop();
    this.websocket = websocket;
    this.deviceId = deviceId;
    this.isActive = true;

    this.startPeriodicSync();
    console.log("Time synchronization initialized");
  }

  private startPeriodicSync() {
    // Perform an initial 3-sample burst so accuracy locks within ~0.6s
    this.performSync();
    this.burstTimeouts.push(setTimeout(() => this.performSync(), 250));
    this.burstTimeouts.push(setTimeout(() => this.performSync(), 550));

    this.syncIntervalRef = setInterval(() => {
      this.performSync();
    }, this.syncInterval);
  }

  private performSync() {
    if (!this.websocket || this.websocket.readyState !== WebSocket.OPEN) {
      return;
    }

    const syncId = this.generateSyncId();
    const clientTimestamp = this.getHighPrecisionTime();

    const message: TimeSyncMessage = {
      type: "time_request",
      clientTimestamp,
      id: syncId,
      deviceId: this.deviceId,
    };

    this.pendingRequests.set(syncId, clientTimestamp);
    this.websocket.send(JSON.stringify(message));
  }

  handleSyncMessage(message: TimeSyncMessage) {
    switch (message.type) {
      case "time_response":
        this.handleTimeResponse(message);
        break;
      case "sync_pong":
        this.handleSyncPong(message);
        break;
    }
  }

  private handleTimeResponse(message: TimeSyncMessage) {
    const requestTimestamp = this.pendingRequests.get(message.id);
    if (requestTimestamp === undefined || message.serverTimestamp === undefined) {
      return;
    }

    const responseTimestamp = this.getHighPrecisionTime();
    const roundTripTime = Math.max(0, responseTimestamp - requestTimestamp);
    const networkLatency = roundTripTime / 2;

    const clientMid = (requestTimestamp + responseTimestamp) / 2;
    const adjustedServerTime = message.serverTimestamp - networkLatency;
    const clockOffset = adjustedServerTime - clientMid;

    const measurement: SyncMeasurement = {
      roundTripTime,
      clockOffset,
      timestamp: responseTimestamp,
      serverTime: message.serverTimestamp,
      networkLatency,
    };

    this.addMeasurement(measurement);
    this.pendingRequests.delete(message.id);
  }

  private handleSyncPong(message: TimeSyncMessage) {
    const now = this.getHighPrecisionTime();
    const pingId = message.id;

    if (this.pendingRequests.has(pingId)) {
      const pingTime = this.pendingRequests.get(pingId)!;
      const rtt = now - pingTime;
      console.log(`Ping RTT: ${rtt.toFixed(2)}ms`);
      this.pendingRequests.delete(pingId);
    }
  }

  private addMeasurement(measurement: SyncMeasurement) {
    this.measurements.push(measurement);

    if (this.measurements.length > this.maxMeasurements) {
      this.measurements.shift();
    }

    this.calculateSyncParameters();
  }

  private calculateSyncParameters() {
    if (this.measurements.length === 0) return;

    const validMeasurements = this.measurements
      .filter((m) => m.roundTripTime < 2000)
      .sort((a, b) => a.roundTripTime - b.roundTripTime)
      .slice(0, Math.max(1, Math.ceil(this.measurements.length * 0.75)));

    let totalWeight = 0;
    let weightedOffsetSum = 0;
    let weightedLatencySum = 0;

    validMeasurements.forEach((measurement) => {
      const weight = 1 / (1 + measurement.roundTripTime);
      totalWeight += weight;
      weightedOffsetSum += measurement.clockOffset * weight;
      weightedLatencySum += measurement.networkLatency * weight;
    });

    if (totalWeight > 0) {
      this.clockOffset = weightedOffsetSum / totalWeight;
      this.networkLatency = weightedLatencySum / totalWeight;
    }

    if (this.isActive) {
      this.onSyncUpdate?.(this.getSyncStatus());
    }
  }

  getServerTime(): number {
    return this.getHighPrecisionTime() + this.clockOffset;
  }

  private getHighPrecisionTime(): number {
    return performance.timeOrigin + performance.now();
  }

  private generateSyncId(): string {
    return `sync_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  getSyncStatus(): {
    isActive: boolean;
    clockOffset: number;
    networkLatency: number;
    measurementCount: number;
    lastSyncTime: number | null;
    accuracy: "high" | "medium" | "low" | "unknown";
  } {
    const lastMeasurement = this.measurements[this.measurements.length - 1];

    let accuracy: "high" | "medium" | "low" | "unknown" = "unknown";
    if (this.measurements.length >= this.minSamples) {
      if (this.networkLatency < 15) accuracy = "high";
      else if (this.networkLatency < 60) accuracy = "medium";
      else accuracy = "low";
    } else if (this.measurements.length > 0) {
      accuracy = this.networkLatency < 60 ? "medium" : "low";
    }

    return {
      isActive: this.isActive,
      clockOffset: this.clockOffset,
      networkLatency: this.networkLatency,
      measurementCount: this.measurements.length,
      lastSyncTime: lastMeasurement ? lastMeasurement.timestamp : null,
      accuracy,
    };
  }

  scheduleAtServerTime(serverTime: number, callback: () => void): ReturnType<typeof setTimeout> {
    const delay = serverTime - this.getServerTime();
    if (delay <= 0) {
      callback();
      return setTimeout(() => {}, 0);
    }
    return setTimeout(callback, delay);
  }

  calculateSyncDelay(): number {
    return Math.max(50, this.networkLatency * 2) + 100;
  }

  stop() {
    this.isActive = false;

    if (this.syncIntervalRef) {
      clearInterval(this.syncIntervalRef);
      this.syncIntervalRef = null;
    }

    this.burstTimeouts.forEach((t) => clearTimeout(t));
    this.burstTimeouts = [];
    this.pendingRequests.clear();
    this.measurements = [];
    this.websocket = null;
    this.clockOffset = 0;
    this.networkLatency = 0;
  }

  onSyncUpdate?: (status: ReturnType<typeof this.getSyncStatus>) => void;
}

// Singleton instance
export const timeSyncClient = new TimeSyncClient();
