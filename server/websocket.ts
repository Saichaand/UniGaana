import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';
import { storage } from './storage';
import { wsMessageSchema, type WSMessage, type Device } from '@shared/schema';
import { randomUUID } from 'crypto';

interface ClientConnection {
  ws: WebSocket;
  deviceId: string;
  roomCode?: string;
  lastHeartbeat: number;
}

export class SyncCastWebSocketServer {
  private wss: WebSocketServer;
  private clients: Map<string, ClientConnection> = new Map();

  constructor(server: Server) {
    this.wss = new WebSocketServer({ 
      server, 
      path: '/ws',
      perMessageDeflate: false // Better for real-time audio
    });

    this.wss.on('connection', this.handleConnection.bind(this));
    
    // Heartbeat interval to detect disconnected clients
    setInterval(() => this.checkHeartbeats(), 30000); // 30 seconds
  }

  private handleConnection(ws: WebSocket) {
    const clientId = randomUUID();
    const client: ClientConnection = {
      ws,
      deviceId: clientId,
      lastHeartbeat: Date.now()
    };

    this.clients.set(clientId, client);
    
    console.log(`New WebSocket connection: ${clientId}`);

    ws.on('message', async (data) => {
      try {
        const message = JSON.parse(data.toString());
        const validatedMessage = wsMessageSchema.parse(message);
        await this.handleMessage(clientId, validatedMessage);
      } catch (error) {
        console.error('Invalid message:', error);
        this.sendError(ws, 'Invalid message format');
      }
    });

    ws.on('close', () => {
      this.handleDisconnection(clientId);
    });

    ws.on('error', (error) => {
      console.error(`WebSocket error for ${clientId}:`, error);
      this.handleDisconnection(clientId);
    });

    // Send connection confirmation
    this.sendMessage(ws, {
      type: 'connection_established',
      deviceId: clientId
    });
  }

  private async handleMessage(clientId: string, message: WSMessage) {
    const client = this.clients.get(clientId);
    if (!client) return;

    try {
      switch (message.type) {
        case 'create_room':
          await this.handleCreateRoom(client, message);
          break;
        
        case 'join_room':
          await this.handleJoinRoom(client, message);
          break;
        
        case 'leave_room':
          await this.handleLeaveRoom(client, message);
          break;
        
        case 'device_move':
          await this.handleDeviceMove(client, message);
          break;
        
        case 'volume_change':
          await this.handleVolumeChange(client, message);
          break;
        
        case 'mute_toggle':
          await this.handleMuteToggle(client, message);
          break;
        
        case 'audio_start':
          await this.handleAudioStart(client, message);
          break;
        
        case 'audio_stop':
          await this.handleAudioStop(client, message);
          break;
        
        case 'sync_time':
          await this.handleSyncTime(client, message);
          break;
          
        case 'time_request':
          await this.handleTimeRequest(client, message);
          break;
        
        case 'sync_ping':
          await this.handleSyncPing(client, message);
          break;
        
        case 'heartbeat':
          client.lastHeartbeat = Date.now();
          break;
        
        case 'webrtc-signal':
          await this.handleWebRTCSignal(client, message as any);
          break;
        
        default:
          console.warn(`Unhandled message type:`, message);
      }
    } catch (error) {
      console.error(`Error handling message:`, error);
      this.sendError(client.ws, 'Failed to process message');
    }
  }

  private async handleCreateRoom(client: ClientConnection, message: WSMessage & { type: 'create_room' }) {
    const device: Device = {
      id: client.deviceId,
      name: message.device.name,
      type: message.device.type,
      position: { x: 50, y: 50 }, // Center position
      volume: 75,
      isMuted: false,
      isConnected: true,
      latency: 0,
      lastSeen: Date.now()
    };

    const room = await storage.createRoom(message.roomName, device);
    client.roomCode = room.code;

    this.sendMessage(client.ws, {
      type: 'room_created',
      room: {
        code: room.code,
        name: room.name,
        devices: room.devices
      }
    });

    console.log(`Room created: ${room.code} by device ${client.deviceId}`);
  }

  private async handleJoinRoom(client: ClientConnection, message: WSMessage & { type: 'join_room' }) {
    const room = await storage.getRoom(message.roomCode);
    
    if (!room) {
      this.sendError(client.ws, 'Room not found');
      return;
    }

    const device: Device = {
      id: client.deviceId,
      name: message.device.name,
      type: message.device.type,
      position: { 
        x: 20 + Math.random() * 60, // Random position 
        y: 20 + Math.random() * 60 
      },
      volume: 75,
      isMuted: false,
      isConnected: true,
      latency: 0,
      lastSeen: Date.now()
    };

    await storage.addDeviceToRoom(message.roomCode, device);
    client.roomCode = message.roomCode;

    // Get updated room data
    const updatedRoom = await storage.getRoom(message.roomCode);
    
    // Notify all clients in the room
    this.broadcastToRoom(message.roomCode, {
      type: 'room_updated',
      room: {
        code: updatedRoom!.code,
        name: updatedRoom!.name,
        devices: updatedRoom!.devices
      }
    });

    console.log(`Device ${client.deviceId} joined room: ${message.roomCode}`);
  }

  private async handleLeaveRoom(client: ClientConnection, message: WSMessage & { type: 'leave_room' }) {
    await storage.removeDeviceFromRoom(message.roomCode, message.deviceId);
    client.roomCode = undefined;

    // Notify remaining clients
    this.broadcastToRoom(message.roomCode, {
      type: 'device_left',
      deviceId: message.deviceId
    }, client.deviceId);

    this.sendMessage(client.ws, {
      type: 'left_room',
      roomCode: message.roomCode
    });

    console.log(`Device ${client.deviceId} left room: ${message.roomCode}`);
  }

  private async handleDeviceMove(client: ClientConnection, message: WSMessage & { type: 'device_move' }) {
    await storage.updateDevice(message.roomCode, message.deviceId, {
      position: message.position,
      lastSeen: Date.now()
    });

    // Broadcast position update to other devices
    this.broadcastToRoom(message.roomCode, {
      type: 'device_moved',
      deviceId: message.deviceId,
      position: message.position
    }, client.deviceId);
  }

  private async handleVolumeChange(client: ClientConnection, message: WSMessage & { type: 'volume_change' }) {
    await storage.updateDevice(message.roomCode, message.deviceId, {
      volume: message.volume,
      lastSeen: Date.now()
    });

    this.broadcastToRoom(message.roomCode, {
      type: 'device_volume_changed',
      deviceId: message.deviceId,
      volume: message.volume
    }, client.deviceId);
  }

  private async handleMuteToggle(client: ClientConnection, message: WSMessage & { type: 'mute_toggle' }) {
    const room = await storage.getRoom(message.roomCode);
    if (!room) return;

    const device = room.devices.find(d => d.id === message.deviceId);
    if (!device) return;

    const isMuted = !device.isMuted;
    
    await storage.updateDevice(message.roomCode, message.deviceId, {
      isMuted,
      lastSeen: Date.now()
    });

    this.broadcastToRoom(message.roomCode, {
      type: 'device_mute_changed',
      deviceId: message.deviceId,
      isMuted
    }, client.deviceId);
  }

  private async handleAudioStart(client: ClientConnection, message: WSMessage & { type: 'audio_start' }) {
    // Broadcast audio start to all devices in room
    this.broadcastToRoom(message.roomCode, {
      type: 'audio_stream_started',
      hostDeviceId: message.deviceId,
      source: message.source,
      timestamp: Date.now()
    });

    console.log(`Audio streaming started in room ${message.roomCode} by device ${message.deviceId}`);
  }

  private async handleAudioStop(client: ClientConnection, message: WSMessage & { type: 'audio_stop' }) {
    this.broadcastToRoom(message.roomCode, {
      type: 'audio_stream_stopped',
      hostDeviceId: message.deviceId,
      timestamp: Date.now()
    });

    console.log(`Audio streaming stopped in room ${message.roomCode} by device ${message.deviceId}`);
  }

  private async handleSyncTime(client: ClientConnection, message: WSMessage & { type: 'sync_time' }) {
    const serverTime = Date.now();
    
    // Send time sync response
    this.sendMessage(client.ws, {
      type: 'sync_time_response',
      serverTime,
      clientTime: message.timestamp,
      roundTripTime: serverTime - message.timestamp
    });

    // Broadcast sync signal to all devices in room for coordinated playback
    this.broadcastToRoom(message.roomCode, {
      type: 'sync_signal',
      timestamp: serverTime,
      hostDeviceId: client.deviceId
    }, client.deviceId);
  }

  private async handleTimeRequest(client: ClientConnection, message: WSMessage & { type: 'time_request' }) {
    const serverTimestamp = performance.now();
    
    this.sendMessage(client.ws, {
      type: 'time_response',
      clientTimestamp: message.clientTimestamp,
      serverTimestamp,
      id: message.id,
      deviceId: message.deviceId
    });
  }

  private async handleSyncPing(client: ClientConnection, message: WSMessage & { type: 'sync_ping' }) {
    this.sendMessage(client.ws, {
      type: 'sync_pong',
      id: message.id,
      deviceId: message.deviceId,
      serverTimestamp: performance.now()
    });
  }

  private async handleWebRTCSignal(client: ClientConnection, message: any) {
    const { roomCode, targetPeer, offer, answer, candidate } = message;
    
    // Determine signal type
    let signalType: string;
    let signalData: any;
    
    if (offer) {
      signalType = 'offer';
      signalData = { offer };
    } else if (answer) {
      signalType = 'answer';
      signalData = { answer };
    } else if (candidate) {
      signalType = 'ice-candidate';
      signalData = { candidate };
    } else {
      console.warn('Unknown WebRTC signal type');
      return;
    }
    
    const signalMessage = {
      type: 'webrtc-signal',
      signalType,
      fromPeer: client.deviceId,
      roomCode,
      ...signalData
    };
    
    // Forward WebRTC signaling message to target peer or all peers in room
    if (targetPeer) {
      // Send to specific peer
      for (const [clientId, peerClient] of this.clients) {
        if (peerClient.roomCode === roomCode && peerClient.deviceId === targetPeer) {
          this.sendMessage(peerClient.ws, signalMessage);
          break;
        }
      }
    } else {
      // Broadcast to all peers in room except sender
      this.broadcastToRoom(roomCode, signalMessage, client.deviceId);
    }
    
    console.log(`Forwarded WebRTC ${signalType} signal in room ${roomCode} from ${client.deviceId}`);
  }

  private handleDisconnection(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client) return;

    if (client.roomCode) {
      storage.updateDevice(client.roomCode, client.deviceId, {
        isConnected: false,
        lastSeen: Date.now()
      });

      // Notify other clients in the room
      this.broadcastToRoom(client.roomCode, {
        type: 'device_disconnected',
        deviceId: client.deviceId
      }, clientId);
    }

    this.clients.delete(clientId);
    console.log(`Client disconnected: ${clientId}`);
  }

  private broadcastToRoom(roomCode: string, message: any, excludeClientId?: string) {
    for (const [clientId, client] of Array.from(this.clients.entries())) {
      if (client.roomCode === roomCode && clientId !== excludeClientId) {
        if (client.ws.readyState === WebSocket.OPEN) {
          this.sendMessage(client.ws, message);
        }
      }
    }
  }

  private sendMessage(ws: WebSocket, message: any) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  private sendError(ws: WebSocket, error: string) {
    this.sendMessage(ws, {
      type: 'error',
      message: error
    });
  }

  private checkHeartbeats() {
    const now = Date.now();
    const timeout = 60000; // 60 seconds

    for (const [clientId, client] of Array.from(this.clients.entries())) {
      if (now - client.lastHeartbeat > timeout) {
        console.log(`Client ${clientId} heartbeat timeout, disconnecting`);
        client.ws.terminate();
        this.handleDisconnection(clientId);
      }
    }
  }
}