import { WebSocketServer, WebSocket } from "ws";
import { Server } from "http";
import { storage } from "./storage";
import { wsMessageSchema, type WSMessage, type Device, type Room } from "@shared/schema";
import { randomUUID } from "crypto";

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
      path: "/ws",
      perMessageDeflate: false, // Better for real-time audio signaling
    });

    this.wss.on("connection", this.handleConnection.bind(this));

    // Heartbeat interval to detect disconnected clients
    setInterval(() => this.checkHeartbeats(), 30000);
  }

  private serializeRoom(room: Room) {
    return {
      code: room.code,
      name: room.name,
      hostDeviceId: room.hostDeviceId,
      devices: room.devices,
      playbackState: room.playbackState,
    };
  }

  private getEpochHighResNow(): number {
    return performance.timeOrigin + performance.now();
  }

  private handleConnection(ws: WebSocket) {
    const clientId = randomUUID();
    const client: ClientConnection = {
      ws,
      deviceId: clientId,
      lastHeartbeat: Date.now(),
    };

    this.clients.set(clientId, client);
    console.log(`New WebSocket connection: ${clientId}`);

    ws.on("message", async (data) => {
      try {
        const message = JSON.parse(data.toString());
        const validatedMessage = wsMessageSchema.parse(message);
        await this.handleMessage(clientId, validatedMessage);
      } catch (error) {
        console.error("Invalid message:", error);
        this.sendError(ws, "Invalid message format");
      }
    });

    ws.on("close", () => {
      this.handleDisconnection(clientId);
    });

    ws.on("error", (error) => {
      console.error(`WebSocket error for ${clientId}:`, error);
      this.handleDisconnection(clientId);
    });

    this.sendMessage(ws, {
      type: "connection_established",
      deviceId: clientId,
    });
  }

  private async handleMessage(clientId: string, message: WSMessage) {
    const client = this.clients.get(clientId);
    if (!client) return;

    client.lastHeartbeat = Date.now();

    try {
      switch (message.type) {
        case "create_room":
          await this.handleCreateRoom(client, message);
          break;

        case "join_room":
          await this.handleJoinRoom(client, message);
          break;

        case "leave_room":
          await this.handleLeaveRoom(client, message);
          break;

        case "device_move":
          await this.handleDeviceMove(client, message);
          break;

        case "device_update":
          await this.handleDeviceUpdate(client, message);
          break;

        case "volume_change":
          await this.handleVolumeChange(client, message);
          break;

        case "mute_toggle":
          await this.handleMuteToggle(client, message);
          break;

        case "latency_report":
          await this.handleLatencyReport(client, message);
          break;

        case "audio_start":
          await this.handleAudioStart(client, message);
          break;

        case "audio_stop":
          await this.handleAudioStop(client, message);
          break;

        case "audio_chunk":
          this.broadcastToRoom(
            message.roomCode,
            {
              type: "audio_chunk",
              fromPeer: client.deviceId,
              sampleRate: message.sampleRate,
              data: message.data,
            },
            client.deviceId,
          );
          break;

        case "playback_control":
          await this.handlePlaybackControl(client, message);
          break;

        case "sync_time":
          await this.handleSyncTime(client, message);
          break;

        case "time_request":
          await this.handleTimeRequest(client, message);
          break;

        case "sync_ping":
          await this.handleSyncPing(client, message);
          break;

        case "heartbeat":
          client.lastHeartbeat = Date.now();
          if (client.roomCode) {
            await storage.updateDevice(client.roomCode, client.deviceId, {
              lastSeen: Date.now(),
              isConnected: true,
            });
          }
          break;

        case "webrtc-signal":
          await this.handleWebRTCSignal(client, message);
          break;
      }
    } catch (error) {
      console.error("Error handling message:", error);
      this.sendError(client.ws, "Failed to process message");
    }
  }

  private async handleCreateRoom(
    client: ClientConnection,
    message: WSMessage & { type: "create_room" },
  ) {
    // Leave any previous room first
    if (client.roomCode) {
      await this.removeClientFromCurrentRoom(client);
    }

    const device: Device = {
      id: client.deviceId,
      name: message.device.name,
      type: message.device.type,
      position: { x: 50, y: 50 },
      volume: 75,
      isMuted: false,
      isConnected: true,
      latency: 0,
      lastSeen: Date.now(),
    };

    const room = await storage.createRoom(message.roomName, device);
    client.roomCode = room.code;

    this.sendMessage(client.ws, {
      type: "room_created",
      room: this.serializeRoom(room),
    });

    console.log(`Room created: ${room.code} by device ${client.deviceId}`);
  }

  private async handleJoinRoom(
    client: ClientConnection,
    message: WSMessage & { type: "join_room" },
  ) {
    const normalizedCode = message.roomCode.trim().toUpperCase();
    const room = await storage.getRoom(normalizedCode);

    if (!room || !room.isActive) {
      this.sendError(client.ws, `Room "${normalizedCode}" not found or inactive`);
      return;
    }

    // Leave previous room if switching
    if (client.roomCode && client.roomCode !== room.code) {
      await this.removeClientFromCurrentRoom(client);
    }

    // Place joining devices around the listening center
    const existingCount = room.devices.length;
    const angle = (existingCount * 137.5 * Math.PI) / 180;
    const radius = 26;
    const x = Math.round(Math.max(15, Math.min(85, 50 + Math.cos(angle) * radius)));
    const y = Math.round(Math.max(15, Math.min(85, 50 + Math.sin(angle) * radius)));

    const device: Device = {
      id: client.deviceId,
      name: message.device.name,
      type: message.device.type,
      position: { x, y },
      volume: 75,
      isMuted: false,
      isConnected: true,
      latency: 0,
      lastSeen: Date.now(),
    };

    await storage.addDeviceToRoom(room.code, device);
    client.roomCode = room.code;

    const updatedRoom = await storage.getRoom(room.code);
    if (!updatedRoom) return;

    // Notify joining client explicitly
    this.sendMessage(client.ws, {
      type: "room_joined",
      room: this.serializeRoom(updatedRoom),
    });

    // Notify all peers in room (including updated device roster)
    this.broadcastToRoom(room.code, {
      type: "room_updated",
      room: this.serializeRoom(updatedRoom),
    });

    console.log(`Device ${client.deviceId} (${device.name}) joined room: ${room.code}`);
  }

  private async removeClientFromCurrentRoom(client: ClientConnection) {
    const previousRoomCode = client.roomCode;
    if (!previousRoomCode) return;

    await storage.removeDeviceFromRoom(previousRoomCode, client.deviceId);
    client.roomCode = undefined;

    const updatedRoom = await storage.getRoom(previousRoomCode);
    this.broadcastToRoom(
      previousRoomCode,
      {
        type: "device_left",
        deviceId: client.deviceId,
        room: updatedRoom ? this.serializeRoom(updatedRoom) : undefined,
      },
      client.deviceId,
    );
  }

  private async handleLeaveRoom(
    client: ClientConnection,
    message: WSMessage & { type: "leave_room" },
  ) {
    const roomCode = (client.roomCode || message.roomCode).trim().toUpperCase();
    await this.removeClientFromCurrentRoom(client);

    this.sendMessage(client.ws, {
      type: "left_room",
      roomCode,
    });

    console.log(`Device ${client.deviceId} left room: ${roomCode}`);
  }

  private async handleDeviceMove(
    client: ClientConnection,
    message: WSMessage & { type: "device_move" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    await storage.updateDevice(roomCode, message.deviceId, {
      position: message.position,
      lastSeen: Date.now(),
    });

    this.broadcastToRoom(
      roomCode,
      {
        type: "device_moved",
        deviceId: message.deviceId,
        position: message.position,
      },
      client.deviceId,
    );
  }

  private async handleDeviceUpdate(
    client: ClientConnection,
    message: WSMessage & { type: "device_update" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const updates: Partial<Device> = { lastSeen: Date.now() };
    if (message.name) updates.name = message.name;
    if (message.deviceType) updates.type = message.deviceType;

    await storage.updateDevice(roomCode, message.deviceId, updates);
    const updatedRoom = await storage.getRoom(roomCode);
    if (updatedRoom) {
      this.broadcastToRoom(roomCode, {
        type: "room_updated",
        room: this.serializeRoom(updatedRoom),
      });
    }
  }

  private async handleVolumeChange(
    client: ClientConnection,
    message: WSMessage & { type: "volume_change" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    await storage.updateDevice(roomCode, message.deviceId, {
      volume: message.volume,
      lastSeen: Date.now(),
    });

    this.broadcastToRoom(
      roomCode,
      {
        type: "device_volume_changed",
        deviceId: message.deviceId,
        volume: message.volume,
      },
      client.deviceId,
    );
  }

  private async handleMuteToggle(
    client: ClientConnection,
    message: WSMessage & { type: "mute_toggle" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const room = await storage.getRoom(roomCode);
    if (!room) return;

    const device = room.devices.find((d) => d.id === message.deviceId);
    if (!device) return;

    const isMuted = !device.isMuted;

    await storage.updateDevice(roomCode, message.deviceId, {
      isMuted,
      lastSeen: Date.now(),
    });

    this.broadcastToRoom(
      roomCode,
      {
        type: "device_mute_changed",
        deviceId: message.deviceId,
        isMuted,
      },
      client.deviceId,
    );
  }

  private async handleLatencyReport(
    client: ClientConnection,
    message: WSMessage & { type: "latency_report" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const roundedLatency = Math.round(message.latency);

    await storage.updateDevice(roomCode, message.deviceId, {
      latency: roundedLatency,
      lastSeen: Date.now(),
    });

    this.broadcastToRoom(
      roomCode,
      {
        type: "device_latency_updated",
        deviceId: message.deviceId,
        latency: roundedLatency,
      },
      client.deviceId,
    );
  }

  private async handleAudioStart(
    _client: ClientConnection,
    message: WSMessage & { type: "audio_start" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const playbackState = await storage.updatePlaybackState(roomCode, {
      isStreaming: true,
      isPlaying: true,
      isPaused: false,
      hostDeviceId: message.deviceId,
      source: {
        name: message.source.name,
        type: message.source.type,
        isActive: true,
      },
    });

    await storage.updateRoom(roomCode, { hostDeviceId: message.deviceId });

    this.broadcastToRoom(roomCode, {
      type: "audio_stream_started",
      hostDeviceId: message.deviceId,
      source: message.source,
      playbackState,
      timestamp: Date.now(),
    });

    console.log(`Audio streaming started in room ${roomCode} by device ${message.deviceId}`);
  }

  private async handleAudioStop(
    _client: ClientConnection,
    message: WSMessage & { type: "audio_stop" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const playbackState = await storage.updatePlaybackState(roomCode, {
      isStreaming: false,
      isPlaying: false,
      isPaused: false,
      source: null,
    });

    this.broadcastToRoom(roomCode, {
      type: "audio_stream_stopped",
      hostDeviceId: message.deviceId,
      playbackState,
      timestamp: Date.now(),
    });

    console.log(`Audio streaming stopped in room ${roomCode} by device ${message.deviceId}`);
  }

  private async handlePlaybackControl(
    client: ClientConnection,
    message: WSMessage & { type: "playback_control" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const updates: Record<string, any> = {};

    if (message.action === "play") {
      updates.isPlaying = true;
      updates.isPaused = false;
    } else if (message.action === "pause") {
      updates.isPlaying = false;
      updates.isPaused = true;
    } else if (message.action === "stop") {
      updates.isPlaying = false;
      updates.isPaused = false;
      updates.isStreaming = false;
    } else if (message.action === "volume" && typeof message.masterVolume === "number") {
      updates.masterVolume = message.masterVolume;
    }

    const playbackState = await storage.updatePlaybackState(roomCode, updates);

    this.broadcastToRoom(
      roomCode,
      {
        type: "playback_control",
        action: message.action,
        masterVolume: message.masterVolume,
        hostDeviceId: client.deviceId,
        playbackState,
        timestamp: this.getEpochHighResNow(),
      },
      client.deviceId,
    );
  }

  private async handleSyncTime(
    client: ClientConnection,
    message: WSMessage & { type: "sync_time" },
  ) {
    const serverTime = Date.now();
    const roomCode = message.roomCode.trim().toUpperCase();

    this.sendMessage(client.ws, {
      type: "sync_time_response",
      serverTime,
      clientTime: message.timestamp,
      roundTripTime: serverTime - message.timestamp,
    });

    this.broadcastToRoom(
      roomCode,
      {
        type: "sync_signal",
        timestamp: serverTime,
        hostDeviceId: client.deviceId,
      },
      client.deviceId,
    );
  }

  private async handleTimeRequest(
    client: ClientConnection,
    message: WSMessage & { type: "time_request" },
  ) {
    this.sendMessage(client.ws, {
      type: "time_response",
      clientTimestamp: message.clientTimestamp,
      serverTimestamp: this.getEpochHighResNow(),
      id: message.id,
      deviceId: message.deviceId,
    });
  }

  private async handleSyncPing(
    client: ClientConnection,
    message: WSMessage & { type: "sync_ping" },
  ) {
    this.sendMessage(client.ws, {
      type: "sync_pong",
      id: message.id,
      deviceId: message.deviceId,
      serverTimestamp: this.getEpochHighResNow(),
    });
  }

  private async handleWebRTCSignal(
    client: ClientConnection,
    message: WSMessage & { type: "webrtc-signal" },
  ) {
    const roomCode = message.roomCode.trim().toUpperCase();
    const { targetPeer, offer, answer, candidate } = message;

    let signalType: "offer" | "answer" | "ice-candidate";
    let signalData: Record<string, any>;

    if (offer) {
      signalType = "offer";
      signalData = { offer };
    } else if (answer) {
      signalType = "answer";
      signalData = { answer };
    } else if (candidate) {
      signalType = "ice-candidate";
      signalData = { candidate };
    } else {
      console.warn("Unknown WebRTC signal payload");
      return;
    }

    const signalMessage = {
      type: "webrtc-signal",
      signalType,
      fromPeer: client.deviceId,
      roomCode,
      ...signalData,
    };

    if (targetPeer) {
      for (const peerClient of Array.from(this.clients.values())) {
        if (peerClient.roomCode === roomCode && peerClient.deviceId === targetPeer) {
          this.sendMessage(peerClient.ws, signalMessage);
          break;
        }
      }
    } else {
      this.broadcastToRoom(roomCode, signalMessage, client.deviceId);
    }
  }

  private async handleDisconnection(clientId: string) {
    const client = this.clients.get(clientId);
    if (!client) return;

    this.clients.delete(clientId);

    if (client.roomCode) {
      const roomCode = client.roomCode;
      await storage.removeDeviceFromRoom(roomCode, client.deviceId);
      const updatedRoom = await storage.getRoom(roomCode);

      this.broadcastToRoom(
        roomCode,
        {
          type: "device_disconnected",
          deviceId: client.deviceId,
          room: updatedRoom ? this.serializeRoom(updatedRoom) : undefined,
        },
        clientId,
      );
    }

    console.log(`Client disconnected: ${clientId}`);
  }

  private broadcastToRoom(roomCode: string, message: any, excludeClientId?: string) {
    const normalized = roomCode.trim().toUpperCase();
    for (const [clientId, client] of Array.from(this.clients.entries())) {
      if (client.roomCode === normalized && clientId !== excludeClientId) {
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
      type: "error",
      message: error,
    });
  }

  private checkHeartbeats() {
    const now = Date.now();
    const timeout = 60000;

    for (const [clientId, client] of Array.from(this.clients.entries())) {
      if (now - client.lastHeartbeat > timeout) {
        console.log(`Client ${clientId} heartbeat timeout, disconnecting`);
        client.ws.terminate();
        this.handleDisconnection(clientId);
      }
    }
  }
}
