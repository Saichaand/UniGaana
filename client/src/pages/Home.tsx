import { useState, useEffect } from "react";
import { ThemeProvider } from "@/components/ThemeProvider";
import RoomJoin from "@/components/RoomJoin";
import RoomHeader from "@/components/RoomHeader";
import AudioControls from "@/components/AudioControls";
import DeviceGrid from "@/components/DeviceGrid";
import AudioVisualizer from "@/components/AudioVisualizer";
import SyncStatus from "@/components/SyncStatus";
import StreamingStatus from "@/components/StreamingStatus";
import type { Device } from "@/components/DeviceGrid";
import { webSocketClient } from "@/lib/websocket";
import { audioCapture } from "@/lib/audioCapture";
import { timeSyncClient } from "@/lib/timeSync";
import { webRTCClient } from "@/lib/webrtc";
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
  const [isCapturing, setIsCapturing] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [levelIntervalRef, setLevelIntervalRef] = useState<NodeJS.Timeout | null>(null);
  const [syncStatus, setSyncStatus] = useState<{
    isActive: boolean;
    clockOffset: number;
    networkLatency: number;
    accuracy: 'high' | 'medium' | 'low' | 'unknown';
  }>({
    isActive: false,
    clockOffset: 0,
    networkLatency: 0,
    accuracy: 'unknown'
  });
  
  // WebRTC streaming state
  const [streamingStatus, setStreamingStatus] = useState({
    totalPeers: 0,
    connectedPeers: 0,
    hostDevice: false,
    isStreaming: false
  });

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
      // Handle time sync messages
      if (message.type === 'time_response' || message.type === 'sync_pong') {
        timeSyncClient.handleSyncMessage(message);
        return;
      }
      
      // Handle WebRTC signaling messages
      if (message.type === 'webrtc-signal') {
        handleWebRTCSignal(message);
        return;
      }
      
      handleWebSocketMessage(message);
    });

    // Set up time sync callbacks
    timeSyncClient.onSyncUpdate = (status) => {
      setSyncStatus(status);
      console.log(`Time sync status: offset=${status.clockOffset.toFixed(2)}ms, latency=${status.networkLatency.toFixed(2)}ms, accuracy=${status.accuracy}`);
    };

    connectWebSocket();

    return () => {
      webSocketClient.disconnect();
      timeSyncClient.stop();
      webRTCClient.cleanup();
      
      // Cleanup audio capture
      if (isCapturing) {
        audioCapture.stopCapture();
      }
      
      // Clear audio level interval
      if (levelIntervalRef) {
        clearInterval(levelIntervalRef);
      }
    };
  }, []);

  // Handle WebRTC signaling messages
  const handleWebRTCSignal = async (message: any) => {
    const { fromPeer, signalType, offer, answer, candidate } = message;
    
    try {
      switch (signalType) {
        case 'offer':
          if (offer) {
            await webRTCClient.handleOffer(fromPeer, offer);
          }
          break;
        case 'answer':
          if (answer) {
            await webRTCClient.handleAnswer(fromPeer, answer);
          }
          break;
        case 'ice-candidate':
          if (candidate) {
            await webRTCClient.handleIceCandidate(fromPeer, candidate);
          }
          break;
        default:
          console.warn('Unknown WebRTC signal type:', signalType);
      }
      
      // Update streaming status
      const stats = webRTCClient.getConnectionStats();
      setStreamingStatus(stats);
      
    } catch (error) {
      console.error('Error handling WebRTC signal:', error);
      toast({
        title: "Connection Error",
        description: "Failed to establish peer connection.",
        variant: "destructive",
      });
    }
  };

  const handleWebSocketMessage = (message: any) => {
    switch (message.type) {
      case 'room_created':
        setCurrentRoom({
          code: message.room.code,
          name: message.room.name
        });
        setIsConnected(true);
        setDevices(message.room.devices || []);
        
        // Initialize time sync and WebRTC when creating room
        const ws = webSocketClient.getWebSocket();
        const deviceId = webSocketClient.getDeviceId();
        if (ws && deviceId) {
          timeSyncClient.initialize(ws, deviceId);
          
          // Initialize WebRTC as host device
          webRTCClient.initialize(ws, deviceId, message.room.code, true);
          setStreamingStatus(prev => ({ ...prev, hostDevice: true }));
        }
        
        toast({
          title: "Room Created",
          description: `Room ${message.room.code} created successfully.`,
        });
        break;
      
      case 'room_updated':
        if (message.room.devices) {
          setDevices(message.room.devices);
        }
        
        // Initialize time sync and WebRTC when joining existing room
        if (!syncStatus.isActive) {
          const ws = webSocketClient.getWebSocket();
          const deviceId = webSocketClient.getDeviceId();
          if (ws && deviceId && currentRoom) {
            timeSyncClient.initialize(ws, deviceId);
            
            // Initialize WebRTC as non-host device
            webRTCClient.initialize(ws, deviceId, currentRoom.code, false);
            setStreamingStatus(prev => ({ ...prev, hostDevice: false }));
            
            // Handle peer connections for all devices in room
            message.room.devices.forEach((device: any) => {
              if (device.id !== deviceId) {
                webRTCClient.handleNewPeer(device.id, device.id);
              }
            });
          }
        }
        
        // Always handle peer lifecycle changes
        const ws = webSocketClient.getWebSocket();
        const deviceId = webSocketClient.getDeviceId();
        if (ws && deviceId && message.room.devices) {
          // Check for new peers
          message.room.devices.forEach((device: any) => {
            if (device.id !== deviceId && !devices.find(d => d.id === device.id)) {
              webRTCClient.handleNewPeer(device.id, device.id);
            }
          });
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
      
      case 'audio_stream_started':
        toast({
          title: "Audio Stream Started",
          description: `Audio streaming started by ${message.hostDeviceId}`,
        });
        break;
      
      case 'audio_stream_stopped':
        toast({
          title: "Audio Stream Stopped", 
          description: `Audio streaming stopped by ${message.hostDeviceId}`,
        });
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

  const handleStartCapture = async () => {
    try {
      if (isCapturing) {
        // Stop capture
        audioCapture.stopCapture();
        setIsCapturing(false);
        setCurrentSource(null);
        setAnalyserNode(null);
        setAudioLevel(0);
        
        // Clear audio level interval
        if (levelIntervalRef) {
          clearInterval(levelIntervalRef);
          setLevelIntervalRef(null);
        }
        
        // Stop WebRTC streaming
        setStreamingStatus(prev => ({ ...prev, isStreaming: false }));
        
        // Notify WebSocket
        if (currentRoom && wsConnected) {
          webSocketClient.send({
            type: 'audio_stop',
            roomCode: currentRoom.code,
            deviceId: webSocketClient.getDeviceId() || ''
          });
        }
        
        toast({
          title: "Audio Capture Stopped",
          description: "System audio capture has been stopped.",
        });
        
        console.log("System audio capture stopped");
        return;
      }

      // Check browser support
      const capabilities = (audioCapture.constructor as any).getBrowserCapabilities();
      if (!capabilities.supportsSystemAudio) {
        toast({
          title: "Browser Not Supported",
          description: `${capabilities.browser} doesn't support system audio capture. Please use Chrome, Edge, or Firefox.`,
          variant: "destructive",
        });
        return;
      }

      // Start system audio capture
      const stream = await audioCapture.startSystemCapture();
      setIsCapturing(true);
      
      // Get analyser node for visualization
      const analyser = audioCapture.getAnalyserNode();
      setAnalyserNode(analyser);
      
      // Set up audio level monitoring
      const levelInterval = setInterval(() => {
        if (audioCapture.isCapturing()) {
          const level = audioCapture.getAudioLevel();
          setAudioLevel(level);
        } else {
          clearInterval(levelInterval);
          setLevelIntervalRef(null);
        }
      }, 100);
      setLevelIntervalRef(levelInterval);

      // Set current audio source
      const systemSource: AudioSource = {
        name: "System Audio",
        type: "system", 
        isActive: true
      };
      setCurrentSource(systemSource);

      // Set local stream for WebRTC streaming
      await webRTCClient.setLocalStream(stream);
      console.log('Local audio stream set for WebRTC');
      
      // Update streaming status
      const stats = webRTCClient.getConnectionStats();
      setStreamingStatus({ ...stats, isStreaming: true });

      // Notify WebSocket
      if (currentRoom && wsConnected) {
        webSocketClient.send({
          type: 'audio_start',
          roomCode: currentRoom.code,
          deviceId: webSocketClient.getDeviceId() || '',
          source: {
            name: systemSource.name,
            type: systemSource.type
          }
        });
      }

      toast({
        title: "Audio Capture Started",
        description: "System audio is now being captured and can be synchronized.",
      });

      console.log("System audio capture started successfully");

    } catch (error: any) {
      console.error("Failed to start system audio capture:", error);
      setIsCapturing(false);
      
      toast({
        title: "Audio Capture Failed",
        description: error.message || "Failed to start system audio capture.",
        variant: "destructive",
      });
    }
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
            <div className="space-y-6">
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
              
              {/* Audio Visualizer */}
              {(isCapturing || currentSource) && (
                <AudioVisualizer
                  analyserNode={analyserNode}
                  isActive={isCapturing}
                  audioLevel={audioLevel}
                />
              )}
              
              {/* Time Sync Status */}
              <SyncStatus
                isActive={syncStatus.isActive}
                clockOffset={syncStatus.clockOffset}
                networkLatency={syncStatus.networkLatency}
                accuracy={syncStatus.accuracy}
              />
              
              {/* Streaming Status */}
              {currentRoom && (
                <StreamingStatus
                  totalPeers={streamingStatus.totalPeers}
                  connectedPeers={streamingStatus.connectedPeers}
                  hostDevice={streamingStatus.hostDevice}
                  isStreaming={streamingStatus.isStreaming}
                />
              )}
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