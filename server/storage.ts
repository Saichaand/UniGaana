import { type Room, type Device, type RoomPlaybackState } from "@shared/schema";

// Room and device management storage interface
export interface IStorage {
  // Room operations
  createRoom(name: string, hostDevice: Device): Promise<Room>;
  getRoom(roomCode: string): Promise<Room | undefined>;
  getRooms(): Promise<Room[]>;
  deleteRoom(roomCode: string): Promise<boolean>;
  updateRoom(roomCode: string, updates: Partial<Room>): Promise<Room | undefined>;
  updatePlaybackState(
    roomCode: string,
    updates: Partial<RoomPlaybackState>,
  ): Promise<RoomPlaybackState | undefined>;

  // Device operations
  addDeviceToRoom(roomCode: string, device: Device): Promise<boolean>;
  removeDeviceFromRoom(roomCode: string, deviceId: string): Promise<boolean>;
  updateDevice(roomCode: string, deviceId: string, updates: Partial<Device>): Promise<boolean>;
  getDevicesInRoom(roomCode: string): Promise<Device[]>;

  // Room state operations
  updateRoomActivity(roomCode: string): Promise<void>;
  cleanupInactiveRooms(): Promise<void>;
}

export class MemStorage implements IStorage {
  private rooms: Map<string, Room>;
  private readonly ROOM_TIMEOUT = 30 * 60 * 1000; // 30 minutes of inactivity
  private readonly DISCONNECTED_CLEANUP_GRACE = 5 * 60 * 1000; // 5 minutes when empty/disconnected

  constructor() {
    this.rooms = new Map();

    // Clean up inactive rooms every 5 minutes
    setInterval(() => this.cleanupInactiveRooms(), 5 * 60 * 1000);
  }

  private normalizeCode(roomCode: string): string {
    return roomCode.trim().toUpperCase();
  }

  private generateRoomCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Avoid ambiguous 0/O, 1/I
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  async createRoom(name: string, hostDevice: Device): Promise<Room> {
    let roomCode: string;

    // Ensure unique room code
    do {
      roomCode = this.generateRoomCode();
    } while (this.rooms.has(roomCode));

    const now = Date.now();
    const room: Room = {
      code: roomCode,
      name,
      createdAt: now,
      lastActivity: now,
      devices: [hostDevice],
      isActive: true,
      hostDeviceId: hostDevice.id,
      playbackState: {
        isStreaming: false,
        isPlaying: false,
        isPaused: false,
        masterVolume: 75,
        hostDeviceId: hostDevice.id,
        source: null,
        updatedAt: now,
      },
    };

    this.rooms.set(roomCode, room);
    return room;
  }

  async getRoom(roomCode: string): Promise<Room | undefined> {
    return this.rooms.get(this.normalizeCode(roomCode));
  }

  async getRooms(): Promise<Room[]> {
    return Array.from(this.rooms.values());
  }

  async deleteRoom(roomCode: string): Promise<boolean> {
    return this.rooms.delete(this.normalizeCode(roomCode));
  }

  async updateRoom(roomCode: string, updates: Partial<Room>): Promise<Room | undefined> {
    const code = this.normalizeCode(roomCode);
    const room = this.rooms.get(code);
    if (!room) return undefined;

    const updated: Room = {
      ...room,
      ...updates,
      lastActivity: Date.now(),
    };
    this.rooms.set(code, updated);
    return updated;
  }

  async updatePlaybackState(
    roomCode: string,
    updates: Partial<RoomPlaybackState>,
  ): Promise<RoomPlaybackState | undefined> {
    const code = this.normalizeCode(roomCode);
    const room = this.rooms.get(code);
    if (!room) return undefined;

    const now = Date.now();
    room.playbackState = {
      ...room.playbackState,
      ...updates,
      updatedAt: now,
    };
    room.lastActivity = now;
    return room.playbackState;
  }

  async addDeviceToRoom(roomCode: string, device: Device): Promise<boolean> {
    const room = this.rooms.get(this.normalizeCode(roomCode));
    if (!room) return false;

    const existingIndex = room.devices.findIndex((d) => d.id === device.id);
    if (existingIndex >= 0) {
      room.devices[existingIndex] = device;
    } else {
      room.devices.push(device);
    }

    room.isActive = true;
    room.lastActivity = Date.now();
    return true;
  }

  async removeDeviceFromRoom(roomCode: string, deviceId: string): Promise<boolean> {
    const room = this.rooms.get(this.normalizeCode(roomCode));
    if (!room) return false;

    room.devices = room.devices.filter((d) => d.id !== deviceId);
    room.lastActivity = Date.now();

    if (room.devices.length === 0) {
      room.isActive = false;
    } else if (room.hostDeviceId === deviceId) {
      const nextHost = room.devices.find((d) => d.isConnected) || room.devices[0];
      room.hostDeviceId = nextHost.id;
      room.playbackState.hostDeviceId = nextHost.id;
    }

    return true;
  }

  async updateDevice(
    roomCode: string,
    deviceId: string,
    updates: Partial<Device>,
  ): Promise<boolean> {
    const room = this.rooms.get(this.normalizeCode(roomCode));
    if (!room) return false;

    const deviceIndex = room.devices.findIndex((d) => d.id === deviceId);
    if (deviceIndex === -1) return false;

    room.devices[deviceIndex] = { ...room.devices[deviceIndex], ...updates };
    room.lastActivity = Date.now();
    return true;
  }

  async getDevicesInRoom(roomCode: string): Promise<Device[]> {
    const room = this.rooms.get(this.normalizeCode(roomCode));
    return room?.devices || [];
  }

  async updateRoomActivity(roomCode: string): Promise<void> {
    const room = this.rooms.get(this.normalizeCode(roomCode));
    if (room) {
      room.isActive = true;
      room.lastActivity = Date.now();
    }
  }

  async cleanupInactiveRooms(): Promise<void> {
    const now = Date.now();

    for (const [roomCode, room] of Array.from(this.rooms.entries())) {
      const inactiveDuration = now - room.lastActivity;
      const hasConnectedDevices = room.devices.some(
        (d: Device) => d.isConnected && now - d.lastSeen < 120000,
      );

      if (
        !room.isActive ||
        inactiveDuration > this.ROOM_TIMEOUT ||
        (!hasConnectedDevices && inactiveDuration > this.DISCONNECTED_CLEANUP_GRACE)
      ) {
        this.rooms.delete(roomCode);
        console.log(`Cleaned up inactive room: ${roomCode}`);
      }
    }
  }
}

export const storage = new MemStorage();
