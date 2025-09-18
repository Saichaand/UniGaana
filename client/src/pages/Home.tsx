import { useState, useEffect } from "react";
import { ThemeProvider } from "@/components/ThemeProvider";
import RoomJoin from "@/components/RoomJoin";
import RoomHeader from "@/components/RoomHeader";
import AudioControls from "@/components/AudioControls";
import DeviceGrid from "@/components/DeviceGrid";
import type { Device } from "@/components/DeviceGrid";
import { webSocketClient } from "@/lib/websocket";
import { useToast } from "@/hooks/use-toast";

interface AudioSource {
  name: string;
  type: "system" | "application" | "microphone";
  isActive: boolean;
}

export default function Home() {
  const { toast } = useToast();
  
  // Room state
  const [currentRoom, setCurrentRoom] = useState<{ code: string; name: string } | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  // Audio state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [masterVolume, setMasterVolume] = useState(75);
  const [currentSource, setCurrentSource] = useState<AudioSource | null>(null);
  const [syncLatency, setSyncLatency] = useState(12);

  // Devices state  
  const [devices, setDevices] = useState<Device[]>([
    //todo: remove mock functionality
    {
      id: "device1",
      name: "MacBook Pro",
      type: "desktop",
      position: { x: 25, y: 40 },
      volume: 80,
      isMuted: false,
      isConnected: true,
      latency: 12
    },
    {
      id: "device2", 
      name: "iPhone 15",
      type: "mobile",
      position: { x: 75, y: 60 },
      volume: 65,
      isMuted: false,
      isConnected: true,
      latency: 18
    },
    {
      id: "device3",
      name: "iPad Air",
      type: "tablet", 
      position: { x: 50, y: 25 },
      volume: 0,
      isMuted: true,
      isConnected: false,
      latency: 25
    }
  ]);

  // Mock available sources //todo: remove mock functionality
  const availableSources: AudioSource[] = [
    { name: "Spotify", type: "application", isActive: true },
    { name: "Chrome Browser", type: "application", isActive: false },
    { name: "YouTube Music", type: "application", isActive: false },
    { name: "System Microphone", type: "microphone", isActive: false },
  ];

  // WebSocket connection setup
  useEffect(() => {
    const connectWebSocket = async () => {
      try {
        await webSocketClient.connect();
        setWsConnected(true);
      } catch (error) {
        console.error('Failed to connect to WebSocket:', error);
        toast({
          title: "Connection Error",
          description: "Failed to connect to server. Please try again.",
          variant: "destructive",
        });
      }
    };

    // WebSocket event handlers
    webSocketClient.onConnect(() => {
      setWsConnected(true);
      toast({
        title: "Connected",
        description: "Successfully connected to SyncCast server.",
      });
    });

    webSocketClient.onDisconnect(() => {
      setWsConnected(false);
      setIsConnected(false);
      toast({
        title: "Disconnected",
        description: "Lost connection to server. Attempting to reconnect...",
        variant: "destructive",
      });
    });

    webSocketClient.onMessage((message) => {
      handleWebSocketMessage(message);
    });

    connectWebSocket();

    return () => {
      webSocketClient.disconnect();
    };
  }, []);

  const handleWebSocketMessage = (message: any) => {
    switch (message.type) {
      case 'room_created':
        setCurrentRoom({
          code: message.room.code,
          name: message.room.name
        });
        setIsConnected(true);
        setDevices(message.room.devices || []);
        toast({
          title: "Room Created",
          description: `Room ${message.room.code} created successfully.`,
        });
        break;
      
      case 'room_updated':
        if (message.room.devices) {
          setDevices(message.room.devices);
        }
        break;
      
      case 'device_moved':
        setDevices(prev => prev.map(device => 
          device.id === message.deviceId 
            ? { ...device, position: message.position }
            : device
        ));
        break;
      
      case 'device_volume_changed':
        setDevices(prev => prev.map(device => 
          device.id === message.deviceId 
            ? { ...device, volume: message.volume }
            : device
        ));
        break;
      
      case 'device_mute_changed':
        setDevices(prev => prev.map(device => 
          device.id === message.deviceId 
            ? { ...device, isMuted: message.isMuted }
            : device
        ));
        break;
      
      case 'error':
        toast({
          title: "Error",
          description: message.message,
          variant: "destructive",
        });
        break;
      
      default:
        console.log('Unhandled WebSocket message:', message);
    }
  };

  // Room handlers
  const handleCreateRoom = (roomName: string) => {
    if (!wsConnected) {
      toast({
        title: "Not Connected",
        description: "Please wait for connection to server.",
        variant: "destructive",
      });
      return;
    }

    const deviceName = `${navigator.platform} Device`;
    const deviceType = /Mobile|Android|iPhone|iPad/.test(navigator.userAgent) 
      ? "mobile" 
      : "desktop";

    webSocketClient.send({
      type: 'create_room',
      roomName,
      device: {
        name: deviceName,
        type: deviceType as any
      }
    });
    
    console.log(`Creating room: ${roomName}`);
  };

  const handleJoinRoom = (roomCode: string) => {
    if (!wsConnected) {
      toast({
        title: "Not Connected",
        description: "Please wait for connection to server.",
        variant: "destructive",
      });
      return;
    }

    const deviceName = `${navigator.platform} Device`;
    const deviceType = /Mobile|Android|iPhone|iPad/.test(navigator.userAgent) 
      ? "mobile" 
      : "desktop";

    webSocketClient.send({
      type: 'join_room',
      roomCode,
      device: {
        name: deviceName,
        type: deviceType as any
      }
    });
    
    console.log(`Joining room: ${roomCode}`);
  };

  const handleLeaveRoom = () => {
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: 'leave_room',
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || ''
      });
    }
    
    setCurrentRoom(null);
    setIsConnected(false);
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentSource(null);
    console.log("Left room");
  };

  // Audio handlers
  const handlePlay = () => {
    if (currentSource) {
      setIsPlaying(true);
      setIsPaused(false);
      console.log("Starting playback");
    }
  };

  const handlePause = () => {
    setIsPlaying(false);
    setIsPaused(true);
    console.log("Pausing playback");
  };

  const handleStop = () => {
    setIsPlaying(false);
    setIsPaused(false);
    console.log("Stopping playback");
  };

  const handleSourceSelect = (source: AudioSource) => {
    setCurrentSource(source);
    console.log(`Selected audio source: ${source.name}`);
  };

  const handleStartCapture = () => {
    // In real app, this would initiate screen sharing for system audio capture
    console.log("Starting system audio capture - would request screen share permission");
    
    // Simulate adding a system audio source
    const systemSource: AudioSource = {
      name: "System Audio",
      type: "system",
      isActive: true
    };
    setCurrentSource(systemSource);
  };

  // Device handlers
  const handleDeviceMove = (deviceId: string, position: { x: number; y: number }) => {
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: 'device_move',
        roomCode: currentRoom.code,
        deviceId,
        position
      });
    }
    
    // Update local state optimistically
    setDevices(prev => prev.map(device => 
      device.id === deviceId ? { ...device, position } : device
    ));
    console.log(`Moved device ${deviceId} to position:`, position);
  };

  const handleVolumeChange = (deviceId: string, volume: number) => {
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: 'volume_change',
        roomCode: currentRoom.code,
        deviceId,
        volume
      });
    }
    
    // Update local state optimistically
    setDevices(prev => prev.map(device => 
      device.id === deviceId ? { ...device, volume } : device
    ));
  };

  const handleMuteToggle = (deviceId: string) => {
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: 'mute_toggle',
        roomCode: currentRoom.code,
        deviceId
      });
    }
    
    // Update local state optimistically
    setDevices(prev => prev.map(device => 
      device.id === deviceId ? { ...device, isMuted: !device.isMuted } : device
    ));
  };

  // If not in a room, show join/create interface
  if (!currentRoom) {
    return (
      <ThemeProvider defaultTheme="dark">
        <RoomJoin
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          isConnected={wsConnected}
        />
      </ThemeProvider>
    );
  }

  // Main room interface
  return (
    <ThemeProvider defaultTheme="dark">
      <div className="min-h-screen bg-background">
        <RoomHeader
          roomCode={currentRoom.code}
          roomName={currentRoom.name}
          connectedDevices={devices.filter(d => d.isConnected).length}
          isConnected={isConnected}
          syncLatency={syncLatency}
          onLeaveRoom={handleLeaveRoom}
          onToggleTheme={() => {
            // Theme toggle handled by ThemeProvider context
            console.log("Toggle theme");
          }}
          isDarkMode={true}
        />

        <div className="container mx-auto p-6 space-y-8">
          {/* Two-column layout on larger screens */}
          <div className="grid gap-8 lg:grid-cols-2">
            {/* Left column - Audio controls */}
            <div>
              <AudioControls
                isPlaying={isPlaying}
                isPaused={isPaused}
                masterVolume={masterVolume}
                syncLatency={syncLatency}
                connectedDevices={devices.filter(d => d.isConnected).length}
                currentSource={currentSource}
                availableSources={availableSources}
                onPlay={handlePlay}
                onPause={handlePause}
                onStop={handleStop}
                onVolumeChange={setMasterVolume}
                onSourceSelect={handleSourceSelect}
                onStartCapture={handleStartCapture}
              />
            </div>

            {/* Right column - Device grid */}
            <div>
              <DeviceGrid
                devices={devices}
                onDeviceMove={handleDeviceMove}
                onVolumeChange={handleVolumeChange}
                onMuteToggle={handleMuteToggle}
              />
            </div>
          </div>

          {/* Footer info */}
          <div className="text-center text-sm text-muted-foreground border-t pt-6">
            <p>
              SyncCast enables multi-device audio synchronization across any application. 
              Share your screen audio to sync music, videos, games, and more.
            </p>
          </div>
        </div>
      </div>
    </ThemeProvider>
  );
}