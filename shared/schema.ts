import { z } from "zod";

export type DeviceType = "mobile" | "desktop" | "tablet" | "tv";
export type AudioSourceType = "system" | "application" | "microphone" | "file" | "tone";

export interface AudioSource {
  name: string;
  type: AudioSourceType;
  isActive: boolean;
}

export interface RoomPlaybackState {
  isStreaming: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  masterVolume: number;
  hostDeviceId: string;
  source: AudioSource | null;
  updatedAt: number;
}

export interface Device {
  id: string;
  name: string;
  type: DeviceType;
  position: { x: number; y: number };
  volume: number;
  isMuted: boolean;
  isConnected: boolean;
  latency: number;
  lastSeen: number;
}

export interface Room {
  code: string;
  name: string;
  createdAt: number;
  lastActivity: number;
  devices: Device[];
  isActive: boolean;
  hostDeviceId: string;
  playbackState: RoomPlaybackState;
}

const deviceTypeSchema = z.enum(["mobile", "desktop", "tablet", "tv"]);
const audioSourceTypeSchema = z.enum(["system", "application", "microphone", "file", "tone"]);

// WebSocket Message Types
export const wsMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join_room"),
    roomCode: z.string().trim().min(1),
    device: z.object({
      name: z.string().trim().min(1).max(40),
      type: deviceTypeSchema,
    }),
  }),
  z.object({
    type: z.literal("create_room"),
    roomName: z.string().trim().min(1).max(50),
    device: z.object({
      name: z.string().trim().min(1).max(40),
      type: deviceTypeSchema,
    }),
  }),
  z.object({
    type: z.literal("leave_room"),
    roomCode: z.string(),
    deviceId: z.string(),
  }),
  z.object({
    type: z.literal("device_move"),
    roomCode: z.string(),
    deviceId: z.string(),
    position: z.object({
      x: z.number(),
      y: z.number(),
    }),
  }),
  z.object({
    type: z.literal("device_update"),
    roomCode: z.string(),
    deviceId: z.string(),
    name: z.string().trim().min(1).max(40).optional(),
    deviceType: deviceTypeSchema.optional(),
  }),
  z.object({
    type: z.literal("volume_change"),
    roomCode: z.string(),
    deviceId: z.string(),
    volume: z.number().min(0).max(100),
  }),
  z.object({
    type: z.literal("mute_toggle"),
    roomCode: z.string(),
    deviceId: z.string(),
  }),
  z.object({
    type: z.literal("latency_report"),
    roomCode: z.string(),
    deviceId: z.string(),
    latency: z.number().min(0),
  }),
  z.object({
    type: z.literal("audio_start"),
    roomCode: z.string(),
    deviceId: z.string(),
    source: z.object({
      name: z.string(),
      type: audioSourceTypeSchema,
    }),
  }),
  z.object({
    type: z.literal("audio_stop"),
    roomCode: z.string(),
    deviceId: z.string(),
  }),
  z.object({
    type: z.literal("audio_chunk"),
    roomCode: z.string(),
    deviceId: z.string(),
    sampleRate: z.number(),
    data: z.string(),
  }),
  z.object({
    type: z.literal("playback_control"),
    roomCode: z.string(),
    deviceId: z.string(),
    action: z.enum(["play", "pause", "stop", "volume"]),
    masterVolume: z.number().min(0).max(100).optional(),
  }),
  z.object({
    type: z.literal("sync_time"),
    roomCode: z.string(),
    timestamp: z.number(),
  }),
  z.object({
    type: z.literal("time_request"),
    id: z.string(),
    deviceId: z.string(),
    clientTimestamp: z.number(),
  }),
  z.object({
    type: z.literal("time_response"),
    id: z.string(),
    deviceId: z.string(),
    clientTimestamp: z.number(),
    serverTimestamp: z.number(),
  }),
  z.object({
    type: z.literal("sync_ping"),
    id: z.string(),
    deviceId: z.string(),
    clientTimestamp: z.number(),
  }),
  z.object({
    type: z.literal("sync_pong"),
    id: z.string(),
    deviceId: z.string(),
    serverTimestamp: z.number(),
  }),
  z.object({
    type: z.literal("heartbeat"),
    deviceId: z.string(),
    timestamp: z.number(),
  }),
  z.object({
    type: z.literal("webrtc-signal"),
    roomCode: z.string(),
    deviceId: z.string(),
    targetPeer: z.string().optional(),
    signalType: z.enum(["offer", "answer", "ice-candidate"]).optional(),
    offer: z.any().optional(),
    answer: z.any().optional(),
    candidate: z.any().optional(),
  }),
]);

export type WSMessage = z.infer<typeof wsMessageSchema>;

// Room validation schemas
export const createRoomSchema = z.object({
  roomName: z.string().trim().min(1).max(50),
  deviceName: z.string().trim().min(1).max(40),
  deviceType: deviceTypeSchema,
});

export const joinRoomSchema = z.object({
  roomCode: z.string().trim().length(6),
  deviceName: z.string().trim().min(1).max(40),
  deviceType: deviceTypeSchema,
});

export const validateRoomCodeSchema = z.object({
  roomCode: z.string().trim().length(6),
});

export type CreateRoomRequest = z.infer<typeof createRoomSchema>;
export type JoinRoomRequest = z.infer<typeof joinRoomSchema>;
