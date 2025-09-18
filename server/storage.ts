import { type Room, type Device } from "@shared/schema";
import { randomUUID } from "crypto";

// Room and device management storage interface
export interface IStorage {
  // Room operations
  createRoom(name: string, hostDevice: Device): Promise<Room>;
  getRoom(roomCode: string): Promise<Room | undefined>;
  getRooms(): Promise<Room[]>;
  deleteRoom(roomCode: string): Promise<boolean>;
  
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
  private readonly ROOM_TIMEOUT = 30 * 60 * 1000; // 30 minutes

  constructor() {
    this.rooms = new Map();
    
    // Clean up inactive rooms every 5 minutes
    setInterval(() => this.cleanupInactiveRooms(), 5 * 60 * 1000);
  }

  private generateRoomCode(): string {
    // Generate a 6-character room code
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  async createRoom(name: string, hostDevice: Device): Promise<Room> {
    let roomCode: string;
    
    // Ensure unique room code
    do {
      roomCode = this.generateRoomCode();
    } while (this.rooms.has(roomCode));
    
    const room: Room = {
      code: roomCode,
      name,
      createdAt: Date.now(),
      devices: [hostDevice],
      isActive: true,
      hostDeviceId: hostDevice.id
    };
    
    this.rooms.set(roomCode, room);
    return room;
  }

  async getRoom(roomCode: string): Promise<Room | undefined> {
    return this.rooms.get(roomCode);
  }

  async getRooms(): Promise<Room[]> {
    return Array.from(this.rooms.values());
  }

  async deleteRoom(roomCode: string): Promise<boolean> {
    return this.rooms.delete(roomCode);
  }

  async addDeviceToRoom(roomCode: string, device: Device): Promise<boolean> {
    const room = this.rooms.get(roomCode);
    if (!room) return false;
    
    // Check if device already exists, update if so
    const existingIndex = room.devices.findIndex(d => d.id === device.id);
    if (existingIndex >= 0) {
      room.devices[existingIndex] = device;
    } else {
      room.devices.push(device);
    }
    
    return true;
  }

  async removeDeviceFromRoom(roomCode: string, deviceId: string): Promise<boolean> {
    const room = this.rooms.get(roomCode);
    if (!room) return false;
    
    room.devices = room.devices.filter(d => d.id !== deviceId);
    
    // If no devices left, mark room as inactive
    if (room.devices.length === 0) {
      room.isActive = false;
    }
    
    return true;
  }

  async updateDevice(roomCode: string, deviceId: string, updates: Partial<Device>): Promise<boolean> {
    const room = this.rooms.get(roomCode);
    if (!room) return false;
    
    const deviceIndex = room.devices.findIndex(d => d.id === deviceId);
    if (deviceIndex === -1) return false;
    
    room.devices[deviceIndex] = { ...room.devices[deviceIndex], ...updates };
    return true;
  }

  async getDevicesInRoom(roomCode: string): Promise<Device[]> {
    const room = this.rooms.get(roomCode);
    return room?.devices || [];
  }

  async updateRoomActivity(roomCode: string): Promise<void> {
    const room = this.rooms.get(roomCode);
    if (room) {
      room.isActive = true;
    }
  }

  async cleanupInactiveRooms(): Promise<void> {
    const now = Date.now();
    
    for (const [roomCode, room] of Array.from(this.rooms.entries())) {
      // Remove rooms that have been inactive for too long
      const timeSinceCreated = now - room.createdAt;
      const hasActiveDevices = room.devices.some((d: Device) => 
        d.isConnected && (now - d.lastSeen) < 60000 // Device seen in last minute
      );
      
      if (!room.isActive || timeSinceCreated > this.ROOM_TIMEOUT || !hasActiveDevices) {
        this.rooms.delete(roomCode);
        console.log(`Cleaned up inactive room: ${roomCode}`);
      }
    }
  }
}

export const storage = new MemStorage();
