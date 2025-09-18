import type { WSMessage } from '@shared/schema';

export interface WebSocketClient {
  connect: () => Promise<void>;
  disconnect: () => void;
  send: (message: WSMessage) => void;
  onMessage: (callback: (message: any) => void) => void;
  onConnect: (callback: () => void) => void;
  onDisconnect: (callback: () => void) => void;
  onError: (callback: (error: Event) => void) => void;
  isConnected: () => boolean;
}

class SyncCastWebSocket implements WebSocketClient {
  private ws: WebSocket | null = null;
  private messageHandlers: ((message: any) => void)[] = [];
  private connectHandlers: (() => void)[] = [];
  private disconnectHandlers: (() => void)[] = [];
  private errorHandlers: ((error: Event) => void)[] = [];
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private deviceId: string | null = null;

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/ws`;
        
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
          console.log('Connected to SyncCast server');
          this.startHeartbeat();
          this.connectHandlers.forEach(handler => handler());
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            
            // Handle connection establishment
            if (message.type === 'connection_established') {
              this.deviceId = message.deviceId;
              console.log(`Device ID assigned: ${this.deviceId}`);
            }
            
            this.messageHandlers.forEach(handler => handler(message));
          } catch (error) {
            console.error('Failed to parse WebSocket message:', error);
          }
        };

        this.ws.onclose = () => {
          console.log('Disconnected from SyncCast server');
          this.stopHeartbeat();
          this.disconnectHandlers.forEach(handler => handler());
          this.scheduleReconnect();
        };

        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error);
          this.errorHandlers.forEach(handler => handler(error));
          reject(error);
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    
    this.stopHeartbeat();
    
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.close();
    }
    this.ws = null;
  }

  send(message: WSMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    } else {
      console.warn('WebSocket not connected, message not sent:', message);
    }
  }

  onMessage(callback: (message: any) => void): void {
    this.messageHandlers.push(callback);
  }

  onConnect(callback: () => void): void {
    this.connectHandlers.push(callback);
  }

  onDisconnect(callback: () => void): void {
    this.disconnectHandlers.push(callback);
  }

  onError(callback: (error: Event) => void): void {
    this.errorHandlers.push(callback);
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  getDeviceId(): string | null {
    return this.deviceId;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    
    this.heartbeatTimer = setInterval(() => {
      if (this.deviceId) {
        this.send({
          type: 'heartbeat',
          deviceId: this.deviceId,
          timestamp: Date.now()
        });
      }
    }, 30000); // Send heartbeat every 30 seconds
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    
    // Exponential backoff for reconnection
    const delay = Math.min(1000 * Math.pow(2, Math.random()), 30000);
    
    this.reconnectTimer = setTimeout(() => {
      console.log('Attempting to reconnect...');
      this.connect().catch(error => {
        console.error('Reconnection failed:', error);
      });
    }, delay);
  }
}

// Singleton instance
export const webSocketClient = new SyncCastWebSocket();