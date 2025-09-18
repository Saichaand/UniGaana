import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { SyncCastWebSocketServer } from "./websocket";
import { createRoomSchema, joinRoomSchema } from "@shared/schema";

export async function registerRoutes(app: Express): Promise<Server> {
  // Room management REST endpoints
  app.get('/api/rooms', async (req, res) => {
    try {
      const rooms = await storage.getRooms();
      const activeRooms = rooms.filter(r => r.isActive);
      res.json({ rooms: activeRooms });
    } catch (error) {
      console.error('Error fetching rooms:', error);
      res.status(500).json({ error: 'Failed to fetch rooms' });
    }
  });

  app.get('/api/rooms/:code', async (req, res) => {
    try {
      const room = await storage.getRoom(req.params.code);
      if (!room) {
        return res.status(404).json({ error: 'Room not found' });
      }
      res.json({ room });
    } catch (error) {
      console.error('Error fetching room:', error);
      res.status(500).json({ error: 'Failed to fetch room' });
    }
  });

  // Validation endpoint for room codes
  app.post('/api/rooms/validate', async (req, res) => {
    try {
      const { roomCode } = joinRoomSchema.parse(req.body);
      const room = await storage.getRoom(roomCode);
      
      if (!room || !room.isActive) {
        return res.status(404).json({ 
          valid: false, 
          error: 'Room not found or inactive' 
        });
      }
      
      res.json({ 
        valid: true, 
        room: {
          code: room.code,
          name: room.name,
          deviceCount: room.devices.length
        }
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ 
          valid: false, 
          error: 'Invalid room code format' 
        });
      }
      console.error('Error validating room:', error);
      res.status(500).json({ 
        valid: false, 
        error: 'Failed to validate room' 
      });
    }
  });

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ 
      status: 'healthy', 
      timestamp: new Date().toISOString(),
      service: 'SyncCast API'
    });
  });

  const httpServer = createServer(app);

  // Initialize WebSocket server
  new SyncCastWebSocketServer(httpServer);
  
  console.log('SyncCast WebSocket server initialized on /ws');

  return httpServer;
}
