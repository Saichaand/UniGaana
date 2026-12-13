import type { WSMessage } from "@shared/schema";

export interface WebSocketClient {
  connect: () => Promise<void>;
  disconnect: () => void;
  send: (message: WSMessage) => void;
  onMessage: (callback: (message: any) => void) => () => void;
  onConnect: (callback: () => void) => () => void;
  onDisconnect: (callback: () => void) => () => void;
  onError: (callback: (error: Event) => void) => () => void;
  isConnected: () => boolean;
  getWebSocket: () => WebSocket | null;
}

class SyncCastWebSocket implements WebSocketClient {
  private ws: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;
  private messageHandlers: Set<(message: any) => void> = new Set();
  private connectHandlers: Set<() => void> = new Set();
  private disconnectHandlers: Set<() => void> = new Set();
  private errorHandlers: Set<(error: Event) => void> = new Set();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private deviceId: string | null = null;
  private manualDisconnect = false;
  private reconnectAttempt = 0;

  async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.manualDisconnect = false;

    this.connectPromise = new Promise((resolve, reject) => {
      try {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/ws`;

        const socket = new WebSocket(wsUrl);
        this.ws = socket;

        socket.onopen = () => {
          console.log("Connected to SyncCast server");
          this.reconnectAttempt = 0;
          this.connectPromise = null;
          this.startHeartbeat();
          this.connectHandlers.forEach((handler) => handler());
          resolve();
        };

        socket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);

            if (message.type === "connection_established") {
              this.deviceId = message.deviceId;
              console.log(`Device ID assigned: ${this.deviceId}`);
            }

            this.messageHandlers.forEach((handler) => handler(message));
          } catch (error) {
            console.error("Failed to parse WebSocket message:", error);
          }
        };

        socket.onclose = () => {
          console.log("Disconnected from SyncCast server");
          this.connectPromise = null;
          this.stopHeartbeat();
          if (this.ws === socket) {
            this.ws = null;
          }
          this.disconnectHandlers.forEach((handler) => handler());
          if (!this.manualDisconnect) {
            this.scheduleReconnect();
          }
        };

        socket.onerror = (error) => {
          console.error("WebSocket error:", error);
          this.connectPromise = null;
          this.errorHandlers.forEach((handler) => handler(error));
          reject(error);
        };
      } catch (error) {
        this.connectPromise = null;
        reject(error);
      }
    });

    return this.connectPromise;
  }

  disconnect(): void {
    this.manualDisconnect = true;
    this.connectPromise = null;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.stopHeartbeat();

    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }
  }

  send(message: WSMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      console.warn("WebSocket not connected, message not sent:", message);
    }
  }

  onMessage(callback: (message: any) => void): () => void {
    this.messageHandlers.add(callback);
    return () => {
      this.messageHandlers.delete(callback);
    };
  }

  onConnect(callback: () => void): () => void {
    this.connectHandlers.add(callback);
    return () => {
      this.connectHandlers.delete(callback);
    };
  }

  onDisconnect(callback: () => void): () => void {
    this.disconnectHandlers.add(callback);
    return () => {
      this.disconnectHandlers.delete(callback);
    };
  }

  onError(callback: (error: Event) => void): () => void {
    this.errorHandlers.add(callback);
    return () => {
      this.errorHandlers.delete(callback);
    };
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  getWebSocket(): WebSocket | null {
    return this.ws;
  }

  getDeviceId(): string | null {
    return this.deviceId;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();

    this.heartbeatTimer = setInterval(() => {
      if (this.deviceId && this.isConnected()) {
        this.send({
          type: "heartbeat",
          deviceId: this.deviceId,
          timestamp: Date.now(),
        });
      }
    }, 25000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.manualDisconnect) {
      return;
    }

    this.reconnectAttempt += 1;
    const delay = Math.min(1000 * Math.pow(1.6, this.reconnectAttempt - 1), 15000);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualDisconnect) {
        console.log("Attempting to reconnect...");
        this.connect().catch((error) => {
          console.error("Reconnection failed:", error);
        });
      }
    }, delay);
  }
}

// Singleton instance
export const webSocketClient = new SyncCastWebSocket();
