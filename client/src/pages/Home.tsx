import { useState, useEffect, useRef, useCallback } from "react";
import { useTheme } from "@/components/ThemeProvider";
import RoomJoin from "@/components/RoomJoin";
import RoomHeader from "@/components/RoomHeader";
import AudioControls from "@/components/AudioControls";
import DeviceGrid, { type Device } from "@/components/DeviceGrid";
import AudioVisualizer from "@/components/AudioVisualizer";
import SyncStatus from "@/components/SyncStatus";
import StreamingStatus from "@/components/StreamingStatus";
import ConnectDevicesPanel from "@/components/ConnectDevicesPanel";
import type { AudioSource, DeviceType } from "@shared/schema";
import { webSocketClient } from "@/lib/websocket";
import { audioCapture } from "@/lib/audioCapture";
import { timeSyncClient } from "@/lib/timeSync";
import { webRTCClient, type PeerConnectionStatus } from "@/lib/webrtc";
import { useToast } from "@/hooks/use-toast";

export default function Home() {
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();

  const [initialRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get("room") || "").trim().toUpperCase().slice(0, 6);
  });

  // Room state
  const [currentRoom, setCurrentRoom] = useState<{ code: string; name: string } | null>(null);
  const [hostDeviceId, setHostDeviceId] = useState<string | null>(null);
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  // Audio state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [masterVolume, setMasterVolume] = useState(75);
  const [currentSource, setCurrentSource] = useState<AudioSource | null>(null);
  const [syncLatency, setSyncLatency] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [captureSuspended, setCaptureSuspended] = useState(false);
  const [remoteAudioSuspended, setRemoteAudioSuspended] = useState(false);
  const [receivingRemoteAudio, setReceivingRemoteAudio] = useState(false);
  const audioOutputSuspended = captureSuspended || remoteAudioSuspended;

  const [syncStatus, setSyncStatus] = useState<{
    isActive: boolean;
    clockOffset: number;
    networkLatency: number;
    accuracy: "high" | "medium" | "low" | "unknown";
  }>({
    isActive: false,
    clockOffset: 0,
    networkLatency: 0,
    accuracy: "unknown",
  });

  const [streamingStatus, setStreamingStatus] = useState<{
    totalPeers: number;
    connectedPeers: number;
    hostDevice: boolean;
    isStreaming: boolean;
    peerStates: Record<string, PeerConnectionStatus>;
  }>({
    totalPeers: 0,
    connectedPeers: 0,
    hostDevice: false,
    isStreaming: false,
    peerStates: {},
  });

  const [devices, setDevices] = useState<Device[]>([]);

  // Refs to avoid stale closures inside WebSocket/WebRTC callbacks
  const currentRoomRef = useRef(currentRoom);
  currentRoomRef.current = currentRoom;

  const isCapturingRef = useRef(isCapturing);
  isCapturingRef.current = isCapturing;

  const levelIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearLevelMonitor = useCallback(() => {
    if (levelIntervalRef.current) {
      clearInterval(levelIntervalRef.current);
      levelIntervalRef.current = null;
    }
  }, []);

  const syncPeersWithRoom = useCallback(
    async (roomDevices: Device[], myDeviceId: string | null) => {
      if (!myDeviceId) return;

      const activeIds = new Set(roomDevices.map((d) => d.id));
      const existingStates = webRTCClient.getPeerStates();

      // Remove peers no longer in room
      for (const peerId of Object.keys(existingStates)) {
        if (!activeIds.has(peerId)) {
          webRTCClient.removePeer(peerId);
        }
      }

      // Connect to all other connected peers in room
      for (const dev of roomDevices) {
        if (dev.id !== myDeviceId && dev.isConnected) {
          await webRTCClient.handleNewPeer(dev.id, dev.id);
        }
      }
    },
    [],
  );

  const enterRoom = useCallback(
    async (roomPayload: any, isCreator: boolean) => {
      const ws = webSocketClient.getWebSocket();
      const myDeviceId = webSocketClient.getDeviceId();

      setCurrentRoom({ code: roomPayload.code, name: roomPayload.name });
      setHostDeviceId(roomPayload.hostDeviceId || null);
      setCurrentDeviceId(myDeviceId);
      setIsConnected(true);
      setDevices(roomPayload.devices || []);

      if (roomPayload.playbackState) {
        setCurrentSource(roomPayload.playbackState.source || null);
        setIsPlaying(Boolean(roomPayload.playbackState.isPlaying));
        setIsPaused(Boolean(roomPayload.playbackState.isPaused));
        if (typeof roomPayload.playbackState.masterVolume === "number") {
          setMasterVolume(roomPayload.playbackState.masterVolume);
          webRTCClient.setMasterVolume(roomPayload.playbackState.masterVolume);
        }
        setStreamingStatus((prev) => ({
          ...prev,
          isStreaming: Boolean(roomPayload.playbackState.isStreaming),
        }));
      }

      if (ws && myDeviceId) {
        timeSyncClient.initialize(ws, myDeviceId);
        await webRTCClient.initialize(
          ws,
          myDeviceId,
          roomPayload.code,
          isCreator || roomPayload.hostDeviceId === myDeviceId,
        );
        await syncPeersWithRoom(roomPayload.devices || [], myDeviceId);
      }
    },
    [syncPeersWithRoom],
  );

  const stopLocalCaptureInternal = useCallback(
    (notifyServer = true) => {
      audioCapture.stopCapture(false);
      clearLevelMonitor();
      setIsCapturing(false);
      setAnalyserNode(null);
      setAudioLevel(0);
      setCurrentSource(null);
      setIsPlaying(false);
      setIsPaused(false);
      webRTCClient.setLocalStream(null);
      setStreamingStatus((prev) => ({ ...prev, isStreaming: false }));

      if (notifyServer && currentRoomRef.current && webSocketClient.isConnected()) {
        webSocketClient.send({
          type: "audio_stop",
          roomCode: currentRoomRef.current.code,
          deviceId: webSocketClient.getDeviceId() || "",
        });
      }
    },
    [clearLevelMonitor],
  );

  useEffect(() => {
    audioCapture.onCaptureEnded(() => {
      stopLocalCaptureInternal(true);
      toast({
        title: "Audio Capture Stopped",
        description: "The audio capture stream ended.",
      });
    });

    audioCapture.onAudioStateChange((suspended) => {
      setCaptureSuspended(suspended);
    });

    audioCapture.onPcmChunk((data, sampleRate) => {
      const room = currentRoomRef.current;
      const myId = webSocketClient.getDeviceId();
      if (room && myId && webSocketClient.isConnected()) {
        webSocketClient.send({
          type: "audio_chunk",
          roomCode: room.code,
          deviceId: myId,
          sampleRate,
          data,
        });
      }
    });

    webRTCClient.onPeersChanged = (stats) => {
      audioCapture.setPcmRelayEnabled(
        isCapturingRef.current && webRTCClient.hasAnyUnconnectedPeer(),
      );
      setStreamingStatus((prev) => ({
        ...prev,
        totalPeers: stats.totalPeers,
        connectedPeers: stats.connectedPeers,
        hostDevice: stats.hostDevice,
        peerStates: stats.peerStates,
      }));
    };

    webRTCClient.onAudioOutputStateChanged = ({ suspended, receivingAudio }) => {
      setRemoteAudioSuspended(suspended);
      setReceivingRemoteAudio(receivingAudio);
    };

    webRTCClient.onRemotePlaybackControl = (action) => {
      if (action === "start") {
        setIsPlaying(true);
        setIsPaused(false);
      } else if (action === "pause") {
        setIsPlaying(false);
        setIsPaused(true);
      } else if (action === "stop") {
        setIsPlaying(false);
        setIsPaused(false);
      }
    };

    timeSyncClient.onSyncUpdate = (status) => {
      setSyncStatus(status);
      const rounded = Math.round(status.networkLatency);
      setSyncLatency(rounded);

      const room = currentRoomRef.current;
      const myDeviceId = webSocketClient.getDeviceId();
      if (room && myDeviceId && webSocketClient.isConnected()) {
        webSocketClient.send({
          type: "latency_report",
          roomCode: room.code,
          deviceId: myDeviceId,
          latency: rounded,
        });
        setDevices((prev) =>
          prev.map((d) => (d.id === myDeviceId ? { ...d, latency: rounded } : d)),
        );
      }
    };

    const unsubConnect = webSocketClient.onConnect(() => {
      setWsConnected(true);
      setCurrentDeviceId(webSocketClient.getDeviceId());
    });

    const unsubDisconnect = webSocketClient.onDisconnect(() => {
      setWsConnected(false);
      setIsConnected(false);
    });

    const unsubMessage = webSocketClient.onMessage(async (message) => {
      if (message.type === "connection_established") {
        setCurrentDeviceId(message.deviceId);
        return;
      }

      if (message.type === "time_response" || message.type === "sync_pong") {
        timeSyncClient.handleSyncMessage(message);
        return;
      }

      if (message.type === "audio_chunk") {
        if (message.fromPeer && message.data && message.sampleRate) {
          webRTCClient.playRelayPcmChunk(
            message.fromPeer,
            message.data,
            message.sampleRate,
          );
        }
        return;
      }

      if (message.type === "webrtc-signal") {
        try {
          switch (message.signalType) {
            case "offer":
              if (message.offer) {
                await webRTCClient.handleOffer(message.fromPeer, message.offer);
              }
              break;
            case "answer":
              if (message.answer) {
                await webRTCClient.handleAnswer(message.fromPeer, message.answer);
              }
              break;
            case "ice-candidate":
              if (message.candidate) {
                await webRTCClient.handleIceCandidate(message.fromPeer, message.candidate);
              }
              break;
          }
        } catch (error) {
          console.error("Error handling WebRTC signal:", error);
        }
        return;
      }

      switch (message.type) {
        case "room_created":
          await enterRoom(message.room, true);
          toast({
            title: "Room Created",
            description: `Share code ${message.room.code} or the QR code to connect other devices.`,
          });
          break;

        case "room_joined":
          await enterRoom(message.room, false);
          toast({
            title: "Joined Room",
            description: `Connected to ${message.room.name} (${message.room.code}).`,
          });
          break;

        case "room_updated": {
          const room = message.room;
          if (!room) break;

          if (!currentRoomRef.current) {
            await enterRoom(room, false);
            break;
          }

          setDevices(room.devices || []);
          if (room.hostDeviceId) {
            setHostDeviceId(room.hostDeviceId);
            webRTCClient.setHostRole(room.hostDeviceId === webSocketClient.getDeviceId());
          }
          await syncPeersWithRoom(room.devices || [], webSocketClient.getDeviceId());
          break;
        }

        case "device_left":
        case "device_disconnected":
          webRTCClient.removePeer(message.deviceId);
          if (message.room) {
            setDevices(message.room.devices || []);
            if (message.room.hostDeviceId) {
              setHostDeviceId(message.room.hostDeviceId);
              webRTCClient.setHostRole(
                message.room.hostDeviceId === webSocketClient.getDeviceId(),
              );
            }
          } else {
            setDevices((prev) => prev.filter((d) => d.id !== message.deviceId));
          }
          break;

        case "device_moved":
          setDevices((prev) =>
            prev.map((d) =>
              d.id === message.deviceId ? { ...d, position: message.position } : d,
            ),
          );
          break;

        case "device_volume_changed":
          setDevices((prev) =>
            prev.map((d) =>
              d.id === message.deviceId ? { ...d, volume: message.volume } : d,
            ),
          );
          if (message.deviceId === webSocketClient.getDeviceId()) {
            webRTCClient.setMasterVolume(message.volume);
          } else {
            webRTCClient.setPeerVolume(message.deviceId, message.volume);
          }
          break;

        case "device_mute_changed":
          setDevices((prev) =>
            prev.map((d) =>
              d.id === message.deviceId ? { ...d, isMuted: message.isMuted } : d,
            ),
          );
          if (message.deviceId === webSocketClient.getDeviceId()) {
            webRTCClient.setLocalMuted(message.isMuted);
          }
          break;

        case "device_latency_updated":
          setDevices((prev) =>
            prev.map((d) =>
              d.id === message.deviceId ? { ...d, latency: message.latency } : d,
            ),
          );
          break;

        case "audio_stream_started":
          setCurrentSource({
            name: message.source.name,
            type: message.source.type,
            isActive: true,
          });
          setIsPlaying(true);
          setIsPaused(false);
          setStreamingStatus((prev) => ({ ...prev, isStreaming: true }));
          if (message.hostDeviceId !== webSocketClient.getDeviceId()) {
            toast({
              title: "Audio Stream Started",
              description: `Receiving "${message.source.name}" from host.`,
            });
          }
          break;

        case "audio_stream_stopped":
          if (!isCapturingRef.current) {
            setCurrentSource(null);
            setIsPlaying(false);
            setIsPaused(false);
          }
          setStreamingStatus((prev) => ({ ...prev, isStreaming: false }));
          break;

        case "playback_control":
          if (message.action === "play") {
            setIsPlaying(true);
            setIsPaused(false);
            webRTCClient.resumeAudioOutput();
          } else if (message.action === "pause") {
            setIsPlaying(false);
            setIsPaused(true);
          } else if (message.action === "stop") {
            setIsPlaying(false);
            setIsPaused(false);
          } else if (
            message.action === "volume" &&
            typeof message.masterVolume === "number"
          ) {
            setMasterVolume(message.masterVolume);
            webRTCClient.setMasterVolume(message.masterVolume);
          }
          break;

        case "error":
          toast({
            title: "Server Error",
            description: message.message,
            variant: "destructive",
          });
          break;
      }
    });

    webSocketClient.connect().catch(() => {
      toast({
        title: "Connection Error",
        description: "Unable to reach SyncCast server. Retrying automatically...",
        variant: "destructive",
      });
    });

    return () => {
      unsubConnect();
      unsubDisconnect();
      unsubMessage();
      clearLevelMonitor();
      audioCapture.onCaptureEnded(null);
      audioCapture.onAudioStateChange(null);
      audioCapture.onPcmChunk(null);
      audioCapture.setPcmRelayEnabled(false);
      audioCapture.stopCapture(false);
      timeSyncClient.stop();
      webRTCClient.cleanup();
      webSocketClient.disconnect();
    };
  }, [clearLevelMonitor, enterRoom, stopLocalCaptureInternal, syncPeersWithRoom, toast]);

  // Room handlers
  const handleCreateRoom = (
    roomName: string,
    device: { name: string; type: DeviceType },
  ) => {
    if (!wsConnected) {
      toast({
        title: "Not Connected",
        description: "Waiting for connection to SyncCast server.",
        variant: "destructive",
      });
      return;
    }

    webSocketClient.send({
      type: "create_room",
      roomName,
      device,
    });
  };

  const handleJoinRoom = (
    roomCode: string,
    device: { name: string; type: DeviceType },
  ) => {
    if (!wsConnected) {
      toast({
        title: "Not Connected",
        description: "Waiting for connection to SyncCast server.",
        variant: "destructive",
      });
      return;
    }

    webSocketClient.send({
      type: "join_room",
      roomCode: roomCode.trim().toUpperCase(),
      device,
    });
  };

  const handleLeaveRoom = () => {
    stopLocalCaptureInternal(false);
    timeSyncClient.stop();
    webRTCClient.cleanup();

    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "leave_room",
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || "",
      });
    }

    setCurrentRoom(null);
    setHostDeviceId(null);
    setDevices([]);
    setIsConnected(false);
    setReceivingRemoteAudio(false);
    setCaptureSuspended(false);
    setRemoteAudioSuspended(false);
    setSyncStatus({
      isActive: false,
      clockOffset: 0,
      networkLatency: 0,
      accuracy: "unknown",
    });

    // Clear ?room=... from URL when leaving
    if (window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  };

  const startCaptureWithStream = async (
    stream: MediaStream,
    sourceName: string,
    sourceType: AudioSource["type"],
  ) => {
    setIsCapturing(true);
    setIsPlaying(true);
    setIsPaused(false);

    const analyser = audioCapture.getAnalyserNode();
    setAnalyserNode(analyser);

    clearLevelMonitor();
    levelIntervalRef.current = setInterval(() => {
      if (audioCapture.isCapturing()) {
        setAudioLevel(audioCapture.getAudioLevel());
      } else {
        clearLevelMonitor();
      }
    }, 100);

    const source: AudioSource = {
      name: sourceName,
      type: sourceType,
      isActive: true,
    };
    setCurrentSource(source);

    const selfDevice = devices.find((d) => d.id === currentDeviceId);
    audioCapture.setMonitorVolume(masterVolume, selfDevice?.isMuted ?? false);
    audioCapture.setPcmRelayEnabled(webRTCClient.hasAnyUnconnectedPeer());

    await webRTCClient.setLocalStream(stream);
    setStreamingStatus((prev) => ({ ...prev, isStreaming: true }));

    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "audio_start",
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || "",
        source: { name: source.name, type: source.type },
      });
    }

    toast({
      title: "Broadcasting Audio",
      description: `Streaming "${sourceName}" to all connected devices in the room.`,
    });
  };

  const handleStartSystemCapture = async () => {
    try {
      const capabilities = (audioCapture.constructor as any).getBrowserCapabilities();
      if (!capabilities.supportsSystemAudio) {
        toast({
          title: "System Audio Unavailable",
          description:
            "This browser doesn't support system audio capture. Try Microphone, Audio File, or Sync Test Beat.",
          variant: "destructive",
        });
        return;
      }

      const stream = await audioCapture.startSystemCapture();
      await startCaptureWithStream(stream, "System / Tab Audio", "system");
    } catch (error: any) {
      setIsCapturing(false);
      toast({
        title: "Audio Capture Failed",
        description: error.message || "Failed to capture system audio.",
        variant: "destructive",
      });
    }
  };

  const handleStartMicCapture = async () => {
    try {
      const stream = await audioCapture.startMicrophoneCapture();
      await startCaptureWithStream(stream, "Microphone Input", "microphone");
    } catch (error: any) {
      setIsCapturing(false);
      toast({
        title: "Microphone Capture Failed",
        description: error.message || "Failed to access microphone.",
        variant: "destructive",
      });
    }
  };

  const handleStartFileCapture = async (file: File) => {
    try {
      const stream = await audioCapture.startFileCapture(file);
      await startCaptureWithStream(stream, file.name, "file");
    } catch (error: any) {
      setIsCapturing(false);
      toast({
        title: "File Playback Failed",
        description: error.message || "Could not decode selected audio file.",
        variant: "destructive",
      });
    }
  };

  const handleStartTestTone = async () => {
    try {
      const stream = await audioCapture.startTestToneCapture();
      await startCaptureWithStream(stream, "Sync Test Beat", "tone");
    } catch (error: any) {
      setIsCapturing(false);
      toast({
        title: "Test Beat Failed",
        description: error.message || "Could not start test beat.",
        variant: "destructive",
      });
    }
  };

  const handlePlay = async () => {
    setIsPlaying(true);
    setIsPaused(false);
    await audioCapture.resumeCaptureOutput();
    audioCapture.setLocalMonitorPlayback(true);
    webRTCClient.startSynchronizedPlayback();
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "playback_control",
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || "",
        action: "play",
      });
    }
  };

  const handlePause = () => {
    setIsPlaying(false);
    setIsPaused(true);
    audioCapture.setLocalMonitorPlayback(false);
    webRTCClient.pauseSynchronizedPlayback();
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "playback_control",
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || "",
        action: "pause",
      });
    }
  };

  const handleStop = () => {
    if (isCapturing) {
      stopLocalCaptureInternal(true);
    } else {
      setIsPlaying(false);
      setIsPaused(false);
      webRTCClient.stopSynchronizedPlayback();
    }
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "playback_control",
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || "",
        action: "stop",
      });
    }
  };

  const handleMasterVolumeChange = (volume: number) => {
    setMasterVolume(volume);
    const selfDevice = devices.find((d) => d.id === currentDeviceId);
    audioCapture.setMonitorVolume(volume, selfDevice?.isMuted ?? false);
    webRTCClient.setMasterVolume(volume);

    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "playback_control",
        roomCode: currentRoom.code,
        deviceId: webSocketClient.getDeviceId() || "",
        action: "volume",
        masterVolume: volume,
      });
    }
  };

  // Device handlers
  const handleDeviceMove = (deviceId: string, position: { x: number; y: number }) => {
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "device_move",
        roomCode: currentRoom.code,
        deviceId,
        position,
      });
    }
    setDevices((prev) =>
      prev.map((d) => (d.id === deviceId ? { ...d, position } : d)),
    );
  };

  const handleVolumeChange = (deviceId: string, volume: number) => {
    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "volume_change",
        roomCode: currentRoom.code,
        deviceId,
        volume,
      });
    }

    if (deviceId === currentDeviceId) {
      const selfDevice = devices.find((d) => d.id === currentDeviceId);
      audioCapture.setMonitorVolume(volume, selfDevice?.isMuted ?? false);
      webRTCClient.setMasterVolume(volume);
    } else {
      webRTCClient.setPeerVolume(deviceId, volume);
    }

    setDevices((prev) =>
      prev.map((d) => (d.id === deviceId ? { ...d, volume } : d)),
    );
  };

  const handleMuteToggle = (deviceId: string) => {
    const target = devices.find((d) => d.id === deviceId);
    const nextMuted = target ? !target.isMuted : true;

    if (currentRoom && wsConnected) {
      webSocketClient.send({
        type: "mute_toggle",
        roomCode: currentRoom.code,
        deviceId,
      });
    }

    if (deviceId === currentDeviceId) {
      audioCapture.setMonitorVolume(target?.volume ?? masterVolume, nextMuted);
      webRTCClient.setLocalMuted(nextMuted);
    } else {
      webRTCClient.setPeerMuted(deviceId, nextMuted);
    }

    setDevices((prev) =>
      prev.map((d) => (d.id === deviceId ? { ...d, isMuted: nextMuted } : d)),
    );
  };

  const handleRenameCurrentDevice = (name: string) => {
    if (!currentRoom || !currentDeviceId || !wsConnected) return;
    localStorage.setItem("synccast-device-name", name);
    webSocketClient.send({
      type: "device_update",
      roomCode: currentRoom.code,
      deviceId: currentDeviceId,
      name,
    });
    setDevices((prev) =>
      prev.map((d) => (d.id === currentDeviceId ? { ...d, name } : d)),
    );
  };

  const handleEnableAudioOutput = async () => {
    const captureOk = isCapturing ? await audioCapture.resumeCaptureOutput() : true;
    const remoteOk = await webRTCClient.resumeAudioOutput();
    if (captureOk && remoteOk) {
      toast({
        title: "Audio Enabled",
        description: "This device is ready to play synchronized audio.",
      });
    }
  };

  if (!currentRoom) {
    return (
      <RoomJoin
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onRetryConnection={() => webSocketClient.connect().catch(() => {})}
        isConnected={wsConnected}
        initialRoomCode={initialRoomCode}
      />
    );
  }

  const isDarkMode =
    theme === "dark" ||
    (theme === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const connectedDeviceCount = devices.filter((d) => d.isConnected).length;

  return (
    <div className="min-h-screen bg-background">
      <RoomHeader
        roomCode={currentRoom.code}
        roomName={currentRoom.name}
        connectedDevices={connectedDeviceCount}
        isConnected={isConnected && wsConnected}
        syncLatency={syncLatency}
        onLeaveRoom={handleLeaveRoom}
        onToggleTheme={() => setTheme(isDarkMode ? "light" : "dark")}
        onOpenConnectModal={() => setConnectModalOpen(true)}
        isDarkMode={isDarkMode}
      />

      <div className="container mx-auto p-4 sm:p-6 space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left column - Audio controls & status */}
          <div className="space-y-6">
            <AudioControls
              isPlaying={isPlaying}
              isPaused={isPaused}
              isCapturing={isCapturing}
              masterVolume={masterVolume}
              syncLatency={syncLatency}
              connectedDevices={connectedDeviceCount}
              currentSource={currentSource}
              audioOutputSuspended={audioOutputSuspended}
              receivingRemoteAudio={receivingRemoteAudio}
              onPlay={handlePlay}
              onPause={handlePause}
              onStop={handleStop}
              onVolumeChange={handleMasterVolumeChange}
              onStartSystemCapture={handleStartSystemCapture}
              onStartMicCapture={handleStartMicCapture}
              onStartFileCapture={handleStartFileCapture}
              onStartTestTone={handleStartTestTone}
              onStopCapture={() => stopLocalCaptureInternal(true)}
              onEnableAudioOutput={handleEnableAudioOutput}
            />

            {(isCapturing || currentSource) && (
              <AudioVisualizer
                analyserNode={analyserNode}
                isActive={isCapturing}
                audioLevel={audioLevel}
              />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <SyncStatus
                isActive={syncStatus.isActive}
                clockOffset={syncStatus.clockOffset}
                networkLatency={syncStatus.networkLatency}
                accuracy={syncStatus.accuracy}
              />

              <StreamingStatus
                totalPeers={streamingStatus.totalPeers}
                connectedPeers={streamingStatus.connectedPeers}
                hostDevice={streamingStatus.hostDevice}
                isStreaming={streamingStatus.isStreaming}
              />
            </div>
          </div>

          {/* Right column - Multi-device connection hub & spatial grid */}
          <div className="space-y-6">
            <ConnectDevicesPanel
              roomCode={currentRoom.code}
              roomName={currentRoom.name}
              connectedDevicesCount={connectedDeviceCount}
              modalOpen={connectModalOpen}
              onModalOpenChange={setConnectModalOpen}
            />

            <DeviceGrid
              devices={devices}
              currentDeviceId={currentDeviceId}
              hostDeviceId={hostDeviceId}
              peerStates={streamingStatus.peerStates}
              onDeviceMove={handleDeviceMove}
              onVolumeChange={handleVolumeChange}
              onMuteToggle={handleMuteToggle}
              onRenameCurrentDevice={handleRenameCurrentDevice}
              onOpenConnectModal={() => setConnectModalOpen(true)}
            />
          </div>
        </div>

        <div className="text-center text-xs text-muted-foreground border-t pt-6">
          <p>
            SyncCast synchronizes audio across connected devices over WebRTC with NTP-style clock alignment.
          </p>
        </div>
      </div>
    </div>
  );
}
