import type { Express } from "express";
import { createServer, type Server } from "http";
import os from "os";
import { storage } from "./storage";
import { SyncCastWebSocketServer } from "./websocket";
import { validateRoomCodeSchema } from "@shared/schema";

function getLocalIPv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];

  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      if (iface.family === "IPv4" && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }

  return addresses;
}

export async function registerRoutes(app: Express): Promise<Server> {
  // List active rooms so devices can discover & join rooms easily
  app.get("/api/rooms", async (_req, res) => {
    try {
      const rooms = await storage.getRooms();
      const activeRooms = rooms
        .filter((r) => r.isActive && r.devices.some((d) => d.isConnected))
        .map((r) => ({
          code: r.code,
          name: r.name,
          createdAt: r.createdAt,
          hostDeviceId: r.hostDeviceId,
          deviceCount: r.devices.length,
          connectedDevices: r.devices.filter((d) => d.isConnected).length,
          isStreaming: r.playbackState.isStreaming,
          sourceName: r.playbackState.source?.name ?? null,
        }));
      res.json({ rooms: activeRooms });
    } catch (error) {
      console.error("Error fetching rooms:", error);
      res.status(500).json({ error: "Failed to fetch rooms" });
    }
  });

  app.get("/api/rooms/:code", async (req, res) => {
    try {
      const room = await storage.getRoom(req.params.code);
      if (!room) {
        return res.status(404).json({ error: "Room not found" });
      }
      res.json({ room });
    } catch (error) {
      console.error("Error fetching room:", error);
      res.status(500).json({ error: "Failed to fetch room" });
    }
  });

  // Validation endpoint for room codes
  app.post("/api/rooms/validate", async (req, res) => {
    try {
      const { roomCode } = validateRoomCodeSchema.parse(req.body);
      const room = await storage.getRoom(roomCode);

      if (!room || !room.isActive) {
        return res.status(404).json({
          valid: false,
          error: "Room not found or inactive",
        });
      }

      res.json({
        valid: true,
        room: {
          code: room.code,
          name: room.name,
          deviceCount: room.devices.filter((d) => d.isConnected).length,
        },
      });
    } catch (error: any) {
      if (error.name === "ZodError") {
        return res.status(400).json({
          valid: false,
          error: "Room code must be 6 characters",
        });
      }
      console.error("Error validating room:", error);
      res.status(500).json({
        valid: false,
        error: "Failed to validate room",
      });
    }
  });

  // Expose local network addresses for multi-device LAN connection links / QR codes
  app.get("/api/network-info", (req, res) => {
    const port = parseInt(process.env.PORT || "5000", 10);
    const localIps = getLocalIPv4Addresses();
    const requestHost = req.get("host") || `localhost:${port}`;
    const protocol = req.protocol || "http";

    res.json({
      port,
      localIps,
      lanUrls: localIps.map((ip) => `${protocol}://${ip}:${port}`),
      origin: `${protocol}://${requestHost}`,
    });
  });

  // Health check endpoint
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      service: "SyncCast API",
    });
  });

  const httpServer = createServer(app);

  // Initialize WebSocket server
  new SyncCastWebSocketServer(httpServer);

  console.log("SyncCast WebSocket server initialized on /ws");

  return httpServer;
}
