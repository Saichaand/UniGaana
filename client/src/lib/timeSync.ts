// High-precision Time Synchronization System
// Uses NTP-like protocol for millisecond-accurate sync across devices

interface TimeSyncMessage {
  type: 'time_request' | 'time_response' | 'sync_ping' | 'sync_pong';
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
  private syncIntervalRef: NodeJS.Timeout | null = null;
  private clockOffset: number = 0;
  private networkLatency: number = 0;
  private isActive: boolean = false;
  private deviceId: string = '';
  
  // Configuration
  private syncInterval: number = 5000; // Sync every 5 seconds
  private maxMeasurements: number = 10; // Keep last 10 measurements
  private minSamples: number = 3; // Minimum samples for accurate sync

  constructor() {
    // Use performance.now() for high precision timestamps
    this.bindMethods();
  }

  private bindMethods() {
    this.handleSyncMessage = this.handleSyncMessage.bind(this);
    this.performSync = this.performSync.bind(this);
  }

  // Initialize time sync with WebSocket connection
  initialize(websocket: WebSocket, deviceId: string) {
    this.websocket = websocket;
    this.deviceId = deviceId;
    this.isActive = true;
    
    // Start periodic sync
    this.startPeriodicSync();
    
    console.log('Time synchronization initialized');
  }

  // Start periodic synchronization
  private startPeriodicSync() {
    if (this.syncIntervalRef) {
      clearInterval(this.syncIntervalRef);
    }
    
    // Perform initial sync immediately
    this.performSync();
    
    // Set up periodic sync
    this.syncIntervalRef = setInterval(() => {
      this.performSync();
    }, this.syncInterval);
  }

  // Perform time synchronization with server
  private performSync() {
    if (!this.websocket || this.websocket.readyState !== WebSocket.OPEN) {
      console.warn('Cannot sync time: WebSocket not connected');
      return;
    }

    const syncId = this.generateSyncId();
    const clientTimestamp = this.getHighPrecisionTime();

    const message: TimeSyncMessage = {
      type: 'time_request',
      clientTimestamp,
      id: syncId,
      deviceId: this.deviceId
    };

    // Store request timestamp for RTT calculation
    this.pendingRequests.set(syncId, clientTimestamp);

    // Send sync request to server
    this.websocket.send(JSON.stringify(message));
  }

  private pendingRequests: Map<string, number> = new Map();

  // Handle time sync messages from server
  handleSyncMessage(message: TimeSyncMessage) {
    switch (message.type) {
      case 'time_response':
        this.handleTimeResponse(message);
        break;
      case 'sync_pong':
        this.handleSyncPong(message);
        break;
      default:
        console.warn('Unknown time sync message type:', message.type);
    }
  }

  private handleTimeResponse(message: TimeSyncMessage) {
    const requestTimestamp = this.pendingRequests.get(message.id);
    if (!requestTimestamp || !message.serverTimestamp) {
      return;
    }

    const responseTimestamp = this.getHighPrecisionTime();
    const roundTripTime = responseTimestamp - requestTimestamp;
    const networkLatency = roundTripTime / 2;
    
    // Calculate clock offset using proper NTP-like algorithm
    // client_mid = (T1 + T4) / 2 where T1=request, T4=response
    const clientMid = (requestTimestamp + responseTimestamp) / 2;
    
    // Adjust server timestamp for network latency (assume symmetric)
    const adjustedServerTime = message.serverTimestamp - networkLatency;
    
    // Clock offset: adjusted_server_time - client_mid
    const clockOffset = adjustedServerTime - clientMid;

    const measurement: SyncMeasurement = {
      roundTripTime,
      clockOffset,
      timestamp: responseTimestamp,
      serverTime: message.serverTimestamp,
      networkLatency
    };

    this.addMeasurement(measurement);
    this.pendingRequests.delete(message.id);
  }

  private handleSyncPong(message: TimeSyncMessage) {
    // Handle ping-pong style sync (alternative method)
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
    
    // Keep only the most recent measurements
    if (this.measurements.length > this.maxMeasurements) {
      this.measurements.shift();
    }

    // Calculate new sync parameters
    this.calculateSyncParameters();
    
    console.log(`Time sync measurement: offset=${measurement.clockOffset.toFixed(2)}ms, latency=${measurement.networkLatency.toFixed(2)}ms, rtt=${measurement.roundTripTime.toFixed(2)}ms`);
  }

  private calculateSyncParameters() {
    if (this.measurements.length < this.minSamples) {
      return;
    }

    // Filter out outliers (measurements with very high RTT)
    const validMeasurements = this.measurements
      .filter(m => m.roundTripTime < 1000) // Ignore RTT > 1 second
      .sort((a, b) => a.roundTripTime - b.roundTripTime)
      .slice(0, Math.ceil(this.measurements.length * 0.75)); // Keep best 75%

    if (validMeasurements.length === 0) {
      return;
    }

    // Calculate weighted average (give more weight to measurements with lower RTT)
    let totalWeight = 0;
    let weightedOffsetSum = 0;
    let weightedLatencySum = 0;

    validMeasurements.forEach(measurement => {
      // Weight inversely proportional to RTT (lower RTT = higher weight)
      const weight = 1 / (1 + measurement.roundTripTime);
      totalWeight += weight;
      
      weightedOffsetSum += measurement.clockOffset * weight;
      weightedLatencySum += measurement.networkLatency * weight;
    });

    this.clockOffset = weightedOffsetSum / totalWeight;
    this.networkLatency = weightedLatencySum / totalWeight;

    // Notify about sync status
    if (this.isActive && validMeasurements.length >= this.minSamples) {
      this.onSyncUpdate?.(this.getSyncStatus());
    }
  }

  // Get current synchronized server time
  getServerTime(): number {
    const localTime = this.getHighPrecisionTime();
    return localTime + this.clockOffset;
  }

  // Get high-precision local timestamp
  private getHighPrecisionTime(): number {
    // Use performance.now() for sub-millisecond precision
    // performance.now() gives time since page load with microsecond precision
    return performance.now();
  }

  // Generate unique sync ID for request/response matching
  private generateSyncId(): string {
    return `sync_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  // Get current sync status
  getSyncStatus(): {
    isActive: boolean;
    clockOffset: number;
    networkLatency: number;
    measurementCount: number;
    lastSyncTime: number | null;
    accuracy: 'high' | 'medium' | 'low' | 'unknown';
  } {
    const lastMeasurement = this.measurements[this.measurements.length - 1];
    
    let accuracy: 'high' | 'medium' | 'low' | 'unknown' = 'unknown';
    
    if (this.measurements.length >= this.minSamples) {
      const avgLatency = this.networkLatency;
      if (avgLatency < 10) accuracy = 'high';
      else if (avgLatency < 50) accuracy = 'medium';
      else accuracy = 'low';
    }

    return {
      isActive: this.isActive,
      clockOffset: this.clockOffset,
      networkLatency: this.networkLatency,
      measurementCount: this.measurements.length,
      lastSyncTime: lastMeasurement ? lastMeasurement.timestamp : null,
      accuracy
    };
  }

  // Schedule action to execute at specific server time
  scheduleAtServerTime(serverTime: number, callback: () => void): NodeJS.Timeout {
    const currentServerTime = this.getServerTime();
    const delay = serverTime - currentServerTime;
    
    if (delay <= 0) {
      // Time has already passed, execute immediately
      callback();
      return setTimeout(() => {}, 0);
    }

    console.log(`Scheduling action in ${delay.toFixed(2)}ms (server time: ${serverTime})`);
    
    return setTimeout(callback, delay);
  }

  // Calculate optimal sync delay for multi-device coordination
  calculateSyncDelay(targetDevices: string[]): number {
    // Add buffer time to account for network latency variations
    const bufferTime = Math.max(50, this.networkLatency * 2);
    const syncDelay = bufferTime + 100; // Add 100ms base delay
    
    return syncDelay;
  }

  // Stop time synchronization
  stop() {
    this.isActive = false;
    
    if (this.syncIntervalRef) {
      clearInterval(this.syncIntervalRef);
      this.syncIntervalRef = null;
    }
    
    this.pendingRequests.clear();
    this.measurements = [];
    this.websocket = null;
    
    console.log('Time synchronization stopped');
  }

  // Event callbacks
  onSyncUpdate?: (status: ReturnType<typeof this.getSyncStatus>) => void;
}

// Singleton instance
export const timeSyncClient = new TimeSyncClient();