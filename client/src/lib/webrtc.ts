// WebRTC Audio Streaming and P2P Communication
// Handles real-time audio streaming between devices with buffering and sync

interface PeerConnection {
  id: string;
  deviceId: string;
  connection: RTCPeerConnection;
  dataChannel: RTCDataChannel | null;
  audioSender: RTCRtpSender | null;
  isHost: boolean;
  lastSyncTime: number;
}

interface AudioStreamConfig {
  sampleRate: number;
  bufferSize: number;
  channels: number;
  bitrate: number;
}

interface SyncBuffer {
  timestamp: number;
  audioData: Float32Array[];
  sampleRate: number;
  duration: number;
}

export class WebRTCStreamingClient {
  private peers: Map<string, PeerConnection> = new Map();
  private localStream: MediaStream | null = null;
  private isHostDevice: boolean = false;
  private roomCode: string = '';
  private deviceId: string = '';
  private websocket: WebSocket | null = null;
  
  // Audio buffering and sync
  private audioBuffers: Map<string, SyncBuffer[]> = new Map();
  private audioContext: AudioContext | null = null;
  private masterGainNode: GainNode | null = null;
  private isPlaying: boolean = false;
  private playbackStartTime: number = 0;
  
  // Configuration
  private config: AudioStreamConfig = {
    sampleRate: 48000,
    bufferSize: 4096,
    channels: 2,
    bitrate: 128000
  };
  
  // WebRTC configuration
  private rtcConfig: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ],
    iceCandidatePoolSize: 10
  };

  constructor() {
    this.bindMethods();
  }

  private bindMethods() {
    this.handleOffer = this.handleOffer.bind(this);
    this.handleAnswer = this.handleAnswer.bind(this);
    this.handleIceCandidate = this.handleIceCandidate.bind(this);
    this.handleNewPeer = this.handleNewPeer.bind(this);
  }

  // Initialize WebRTC client
  async initialize(websocket: WebSocket, deviceId: string, roomCode: string, isHost: boolean = false) {
    this.websocket = websocket;
    this.deviceId = deviceId;
    this.roomCode = roomCode;
    this.isHostDevice = isHost;
    
    // Initialize audio context
    try {
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.masterGainNode = this.audioContext.createGain();
      this.masterGainNode.connect(this.audioContext.destination);
      
      console.log('WebRTC streaming client initialized');
      console.log(`Audio context sample rate: ${this.audioContext.sampleRate}Hz`);
      
    } catch (error) {
      console.error('Failed to initialize audio context:', error);
      throw error;
    }
  }

  // Set local audio stream (from system capture or microphone)
  async setLocalStream(stream: MediaStream) {
    this.localStream = stream;
    
    // Add audio tracks to all existing peer connections
    for (const [peerId, peer] of Array.from(this.peers.entries())) {
      if (stream.getAudioTracks().length > 0) {
        const audioTrack = stream.getAudioTracks()[0];
        
        if (peer.audioSender) {
          // Replace existing track
          await peer.audioSender.replaceTrack(audioTrack);
        } else {
          // Add new track
          peer.audioSender = peer.connection.addTrack(audioTrack, stream);
        }
      }
    }
    
    console.log('Local audio stream set for WebRTC streaming');
  }

  // Create peer connection for a new device
  async createPeerConnection(peerId: string, deviceId: string): Promise<PeerConnection> {
    const connection = new RTCPeerConnection(this.rtcConfig);
    
    const peer: PeerConnection = {
      id: peerId,
      deviceId,
      connection,
      dataChannel: null,
      audioSender: null,
      isHost: this.deviceId === deviceId,
      lastSyncTime: performance.now()
    };

    // Create data channel for sync messages
    if (this.isHostDevice) {
      peer.dataChannel = connection.createDataChannel('sync', {
        ordered: true,
        maxRetransmits: 3
      });
      
      peer.dataChannel.onopen = () => {
        console.log(`Data channel opened with peer ${peerId}`);
      };
      
      peer.dataChannel.onmessage = (event) => {
        this.handleDataChannelMessage(peerId, JSON.parse(event.data));
      };
    }

    // Handle incoming data channel
    connection.ondatachannel = (event) => {
      const dataChannel = event.channel;
      peer.dataChannel = dataChannel;
      
      dataChannel.onmessage = (event) => {
        this.handleDataChannelMessage(peerId, JSON.parse(event.data));
      };
    };

    // Handle ICE candidates
    connection.onicecandidate = (event) => {
      if (event.candidate && this.websocket) {
        this.sendSignalingMessage({
          type: 'ice-candidate',
          candidate: event.candidate,
          targetPeer: peerId,
          roomCode: this.roomCode,
          deviceId: this.deviceId
        });
      }
    };

    // Handle remote stream
    connection.ontrack = (event) => {
      console.log(`Received remote audio track from peer ${peerId}`);
      this.handleRemoteStream(peerId, event.streams[0]);
    };

    // Connection state monitoring
    connection.onconnectionstatechange = () => {
      console.log(`Peer ${peerId} connection state: ${connection.connectionState}`);
      
      if (connection.connectionState === 'failed' || connection.connectionState === 'disconnected') {
        this.handlePeerDisconnection(peerId);
      }
    };

    // Add local stream if available
    if (this.localStream && this.localStream.getAudioTracks().length > 0) {
      const audioTrack = this.localStream.getAudioTracks()[0];
      peer.audioSender = connection.addTrack(audioTrack, this.localStream);
    }

    this.peers.set(peerId, peer);
    return peer;
  }

  // Handle remote audio stream
  private async handleRemoteStream(peerId: string, stream: MediaStream) {
    if (!this.audioContext || !this.masterGainNode) {
      console.error('Audio context not initialized');
      return;
    }

    try {
      // Create audio source from remote stream
      const audioSource = this.audioContext.createMediaStreamSource(stream);
      
      // Create gain node for this peer
      const peerGainNode = this.audioContext.createGain();
      peerGainNode.gain.value = 1.0; // Full volume initially
      
      // Connect: source -> peer gain -> master gain -> destination
      audioSource.connect(peerGainNode);
      peerGainNode.connect(this.masterGainNode);
      
      console.log(`Connected remote audio stream from peer ${peerId}`);
      
      // Store reference for volume control
      const peer = this.peers.get(peerId);
      if (peer) {
        (peer as any).gainNode = peerGainNode;
      }
      
    } catch (error) {
      console.error(`Failed to handle remote stream from peer ${peerId}:`, error);
    }
  }

  // Create offer for peer connection
  async createOffer(peerId: string): Promise<void> {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    try {
      const offer = await peer.connection.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false
      });
      
      await peer.connection.setLocalDescription(offer);
      
      // Send offer through WebSocket signaling
      this.sendSignalingMessage({
        type: 'offer',
        offer,
        targetPeer: peerId,
        roomCode: this.roomCode,
        deviceId: this.deviceId
      });
      
      console.log(`Created and sent offer to peer ${peerId}`);
      
    } catch (error) {
      console.error(`Failed to create offer for peer ${peerId}:`, error);
    }
  }

  // Handle incoming offer
  async handleOffer(peerId: string, offer: RTCSessionDescriptionInit) {
    let peer = this.peers.get(peerId);
    
    if (!peer) {
      // Create new peer connection for incoming offer
      peer = await this.createPeerConnection(peerId, peerId);
    }

    try {
      await peer.connection.setRemoteDescription(offer);
      
      const answer = await peer.connection.createAnswer();
      await peer.connection.setLocalDescription(answer);
      
      // Send answer back
      this.sendSignalingMessage({
        type: 'answer',
        answer,
        targetPeer: peerId,
        roomCode: this.roomCode,
        deviceId: this.deviceId
      });
      
      console.log(`Handled offer and sent answer to peer ${peerId}`);
      
    } catch (error) {
      console.error(`Failed to handle offer from peer ${peerId}:`, error);
    }
  }

  // Handle incoming answer
  async handleAnswer(peerId: string, answer: RTCSessionDescriptionInit) {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    try {
      await peer.connection.setRemoteDescription(answer);
      console.log(`Handled answer from peer ${peerId}`);
      
    } catch (error) {
      console.error(`Failed to handle answer from peer ${peerId}:`, error);
    }
  }

  // Handle ICE candidate
  async handleIceCandidate(peerId: string, candidate: RTCIceCandidateInit) {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    try {
      await peer.connection.addIceCandidate(candidate);
      console.log(`Added ICE candidate from peer ${peerId}`);
      
    } catch (error) {
      console.error(`Failed to add ICE candidate from peer ${peerId}:`, error);
    }
  }

  // Handle new peer joining
  async handleNewPeer(peerId: string, deviceId: string) {
    if (this.peers.has(peerId)) {
      return; // Already connected
    }

    console.log(`Handling new peer: ${peerId} (device: ${deviceId})`);
    
    const peer = await this.createPeerConnection(peerId, deviceId);
    
    // Deterministic offerer selection: device with smaller ID creates offer
    const shouldOffer = this.deviceId < deviceId;
    
    if (shouldOffer) {
      console.log(`Creating offer for peer ${peerId} (deterministic selection)`);
      await this.createOffer(peerId);
    } else {
      console.log(`Waiting for offer from peer ${peerId} (deterministic selection)`);
    }
  }

  // Handle peer disconnection
  private handlePeerDisconnection(peerId: string) {
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.connection.close();
      
      // Disconnect audio if it exists
      if ((peer as any).gainNode) {
        (peer as any).gainNode.disconnect();
      }
      
      this.peers.delete(peerId);
      this.audioBuffers.delete(peerId);
      
      console.log(`Peer ${peerId} disconnected`);
    }
  }

  // Send signaling message through WebSocket
  private sendSignalingMessage(message: any) {
    if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
      this.websocket.send(JSON.stringify({
        type: 'webrtc-signal',
        roomCode: this.roomCode,
        deviceId: this.deviceId,
        ...message
      }));
    }
  }

  // Handle data channel messages
  private handleDataChannelMessage(peerId: string, message: any) {
    switch (message.type) {
      case 'sync-timestamp':
        this.handleSyncTimestamp(peerId, message.timestamp, message.playbackTime);
        break;
      case 'playback-control':
        this.handlePlaybackControl(message.action, message.timestamp);
        break;
      default:
        console.log(`Unknown data channel message from ${peerId}:`, message);
    }
  }

  // Handle sync timestamp from peer
  private handleSyncTimestamp(peerId: string, timestamp: number, playbackTime: number) {
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.lastSyncTime = timestamp;
      
      // Calculate latency and adjust playback if needed
      const now = performance.now();
      const latency = now - timestamp;
      
      console.log(`Sync from peer ${peerId}: latency=${latency.toFixed(2)}ms`);
    }
  }

  // Handle playback control messages
  private handlePlaybackControl(action: string, timestamp: number) {
    switch (action) {
      case 'start':
        this.startSynchronizedPlayback(timestamp);
        break;
      case 'pause':
        this.pauseSynchronizedPlayback();
        break;
      case 'stop':
        this.stopSynchronizedPlayback();
        break;
    }
  }

  // Start synchronized playback across all peers
  startSynchronizedPlayback(startTime?: number) {
    if (!this.audioContext) return;
    
    const playbackTime = startTime || (performance.now() + 100); // 100ms delay for sync
    this.playbackStartTime = playbackTime;
    this.isPlaying = true;
    
    // Send sync signal to all peers
    if (this.isHostDevice) {
      this.broadcastToAllPeers({
        type: 'playback-control',
        action: 'start',
        timestamp: playbackTime
      });
    }
    
    console.log(`Starting synchronized playback at ${playbackTime}`);
    
    // Schedule actual playback start
    const delay = Math.max(0, playbackTime - performance.now());
    setTimeout(() => {
      if (this.audioContext && this.audioContext.state === 'suspended') {
        this.audioContext.resume();
      }
    }, delay);
  }

  // Pause synchronized playback
  pauseSynchronizedPlayback() {
    this.isPlaying = false;
    
    if (this.isHostDevice) {
      this.broadcastToAllPeers({
        type: 'playback-control',
        action: 'pause',
        timestamp: performance.now()
      });
    }
    
    console.log('Pausing synchronized playback');
  }

  // Stop synchronized playback
  stopSynchronizedPlayback() {
    this.isPlaying = false;
    this.playbackStartTime = 0;
    
    if (this.isHostDevice) {
      this.broadcastToAllPeers({
        type: 'playback-control',
        action: 'stop',
        timestamp: performance.now()
      });
    }
    
    console.log('Stopping synchronized playback');
  }

  // Broadcast message to all connected peers
  private broadcastToAllPeers(message: any) {
    for (const [peerId, peer] of Array.from(this.peers.entries())) {
      if (peer.dataChannel && peer.dataChannel.readyState === 'open') {
        peer.dataChannel.send(JSON.stringify(message));
      }
    }
  }

  // Set master volume for all streams
  setMasterVolume(volume: number) {
    if (this.masterGainNode) {
      this.masterGainNode.gain.value = Math.max(0, Math.min(1, volume / 100));
    }
  }

  // Set volume for specific peer
  setPeerVolume(peerId: string, volume: number) {
    const peer = this.peers.get(peerId);
    if (peer && (peer as any).gainNode) {
      (peer as any).gainNode.gain.value = Math.max(0, Math.min(1, volume / 100));
    }
  }

  // Get connection statistics
  getConnectionStats(): {
    totalPeers: number;
    connectedPeers: number;
    hostDevice: boolean;
    isPlaying: boolean;
    audioContextState: string;
  } {
    const connectedPeers = Array.from(this.peers.values())
      .filter(p => p.connection.connectionState === 'connected').length;
    
    return {
      totalPeers: this.peers.size,
      connectedPeers,
      hostDevice: this.isHostDevice,
      isPlaying: this.isPlaying,
      audioContextState: this.audioContext?.state || 'closed'
    };
  }

  // Clean up all connections
  cleanup() {
    // Close all peer connections
    for (const [peerId, peer] of Array.from(this.peers.entries())) {
      peer.connection.close();
      if ((peer as any).gainNode) {
        (peer as any).gainNode.disconnect();
      }
    }
    
    this.peers.clear();
    this.audioBuffers.clear();
    
    // Close audio context
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
    }
    
    this.localStream = null;
    this.websocket = null;
    this.isPlaying = false;
    
    console.log('WebRTC streaming client cleaned up');
  }
}

// Singleton instance
export const webRTCClient = new WebRTCStreamingClient();