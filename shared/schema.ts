import { z } from "zod";

// Room Management Types
export interface Room {
  code: string;
  name: string;
  createdAt: number;
  devices: Device[];
  isActive: boolean;
  hostDeviceId: string;
}

export interface Device {
  id: string;
  name: string;
  type: "mobile" | "desktop" | "tablet" | "tv";
  position: { x: number; y: number };
  volume: number;
  isMuted: boolean;
  isConnected: boolean;
  latency: number;
  lastSeen: number;
}

export interface AudioSource {
  name: string;
  type: "system" | "application" | "microphone";
  isActive: boolean;
}

// WebSocket Message Types
export const wsMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join_room"),
    roomCode: z.string(),
    device: z.object({
      name: z.string(),
      type: z.enum(["mobile", "desktop", "tablet", "tv"]),
    })
  }),
  z.object({
    type: z.literal("create_room"),
    roomName: z.string(),
    device: z.object({
      name: z.string(),
      type: z.enum(["mobile", "desktop", "tablet", "tv"]),
    })
  }),
  z.object({
    type: z.literal("leave_room"),
    roomCode: z.string(),
    deviceId: z.string()
  }),
  z.object({
    type: z.literal("device_move"),
    roomCode: z.string(),
    deviceId: z.string(),
    position: z.object({
      x: z.number(),
      y: z.number()
    })
  }),
  z.object({
    type: z.literal("volume_change"),
    roomCode: z.string(),
    deviceId: z.string(),
    volume: z.number()
  }),
  z.object({
    type: z.literal("mute_toggle"),
    roomCode: z.string(),
    deviceId: z.string()
  }),
  z.object({
    type: z.literal("audio_start"),
    roomCode: z.string(),
    deviceId: z.string(),
    source: z.object({
      name: z.string(),
      type: z.enum(["system", "application", "microphone"])
    })
  }),
  z.object({
    type: z.literal("audio_stop"),
    roomCode: z.string(),
    deviceId: z.string()
  }),
  z.object({
    type: z.literal("sync_time"),
    roomCode: z.string(),
    timestamp: z.number()
  }),
  z.object({
    type: z.literal("time_request"),
    id: z.string(),
    deviceId: z.string(),
    clientTimestamp: z.number()
  }),
  z.object({
    type: z.literal("time_response"),
    id: z.string(),
    deviceId: z.string(),
    clientTimestamp: z.number(),
    serverTimestamp: z.number()
  }),
  z.object({
    type: z.literal("sync_ping"),
    id: z.string(),
    deviceId: z.string(),
    clientTimestamp: z.number()
  }),
  z.object({
    type: z.literal("sync_pong"),
    id: z.string(),
    deviceId: z.string(),
    serverTimestamp: z.number()
  }),
  z.object({
    type: z.literal("heartbeat"),
    deviceId: z.string(),
    timestamp: z.number()
  }),
  z.object({
    type: z.literal("webrtc-signal"),
    roomCode: z.string(),
    deviceId: z.string(),
    targetPeer: z.string().optional(),
    offer: z.any().optional(),
    answer: z.any().optional(),
    candidate: z.any().optional()
  })
]);

export type WSMessage = z.infer<typeof wsMessageSchema>;

// Room validation schemas
export const createRoomSchema = z.object({
  roomName: z.string().min(1).max(50),
  deviceName: z.string().min(1).max(30),
  deviceType: z.enum(["mobile", "desktop", "tablet", "tv"])
});

export const joinRoomSchema = z.object({
  roomCode: z.string().length(6),
  deviceName: z.string().min(1).max(30),
  deviceType: z.enum(["mobile", "desktop", "tablet", "tv"])
});

export type CreateRoomRequest = z.infer<typeof createRoomSchema>;
export type JoinRoomRequest = z.infer<typeof joinRoomSchema>;
