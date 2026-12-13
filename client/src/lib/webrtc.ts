// WebRTC Audio Streaming and P2P Communication
// Handles real-time audio streaming between devices using native <audio> playback and sync data channels

export type PeerConnectionStatus =
  | "new"
  | "connecting"
  | "connected"
  | "disconnected"
  | "failed"
  | "closed";

interface PeerConnection {
  id: string;
  deviceId: string;
  connection: RTCPeerConnection;
  dataChannel: RTCDataChannel | null;
  audioSender: RTCRtpSender | null;
  audioElement: HTMLAudioElement | null;
  remoteStream: MediaStream | null;
  peerVolume: number; // 0..100
  peerMuted: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  lastSyncTime: number;
}

export class WebRTCStreamingClient {
  private peers: Map<string, PeerConnection> = new Map();
  private localStream: MediaStream | null = null;
  private isHostDevice = false;
  private roomCode = "";
  private deviceId = "";
  private websocket: WebSocket | null = null;

  private masterVolume = 75;
  private localMuted = false;
  private isPlaying = false;
  private playbackBlocked = false;

  // WebSocket PCM relay fallback (used when WebRTC P2P is blocked by firewall/NAT)
  private relayAudioContext: AudioContext | null = null;
  private relayGainNode: GainNode | null = null;
  private relayNextPlayTime = 0;

  private rtcConfig: RTCConfiguration = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ],
    iceCandidatePoolSize: 10,
  };

  onPeersChanged?: (stats: ReturnType<WebRTCStreamingClient["getConnectionStats"]>) => void;
  onAudioOutputStateChanged?: (state: { suspended: boolean; receivingAudio: boolean }) => void;
  onRemotePlaybackControl?: (action: string, timestamp: number) => void;

  async initialize(
    websocket: WebSocket,
    deviceId: string,
    roomCode: string,
    isHost = false,
  ) {
    if (this.peers.size > 0 || this.roomCode !== "") {
      this.cleanup();
    }

    this.websocket = websocket;
    this.deviceId = deviceId;
    this.roomCode = roomCode;
    this.isHostDevice = isHost;
    this.playbackBlocked = false;
    this.emitAudioOutputState();
  }

  setHostRole(isHost: boolean) {
    this.isHostDevice = isHost;
    this.emitPeersChanged();
  }

  async resumeAudioOutput(): Promise<boolean> {
    let allOk = true;
    for (const peer of Array.from(this.peers.values())) {
      if (peer.audioElement) {
        try {
          this.applyPeerAudioSettings(peer);
          await peer.audioElement.play();
        } catch {
          allOk = false;
        }
      }
    }
    if (this.relayAudioContext && this.relayAudioContext.state === "suspended") {
      try {
        await this.relayAudioContext.resume();
      } catch {
        allOk = false;
      }
    }
    this.playbackBlocked = !allOk;
    this.emitAudioOutputState();
    return allOk;
  }

  isAudioOutputSuspended(): boolean {
    const relaySuspended =
      this.relayAudioContext !== null && this.relayAudioContext.state === "suspended";
    return this.playbackBlocked || relaySuspended;
  }

  private getAudioTransceiver(connection: RTCPeerConnection): RTCRtpTransceiver | undefined {
    const transceivers = connection.getTransceivers();
    return (
      transceivers.find(
        (t) =>
          t.mid !== null &&
          (t.receiver.track?.kind === "audio" || t.sender.track?.kind === "audio"),
      ) ||
      transceivers.find(
        (t) => t.receiver.track?.kind === "audio" || t.sender.track?.kind === "audio",
      )
    );
  }

  async setLocalStream(stream: MediaStream | null) {
    this.localStream = stream;
    const audioTrack =
      stream && stream.getAudioTracks().length > 0 ? stream.getAudioTracks()[0] : null;

    for (const [peerId, peer] of Array.from(this.peers.entries())) {
      try {
        const transceiver = this.getAudioTransceiver(peer.connection);
        if (transceiver) {
          peer.audioSender = transceiver.sender;
          if (transceiver.direction !== "sendrecv") {
            transceiver.direction = "sendrecv";
          }
          await peer.audioSender.replaceTrack(audioTrack);

          // If currentDirection isn't sending yet, renegotiate so the peer receives the stream
          if (
            audioTrack &&
            transceiver.currentDirection !== "sendrecv" &&
            transceiver.currentDirection !== "sendonly"
          ) {
            await this.createOffer(peerId);
          }
        } else if (audioTrack && stream) {
          peer.audioSender = peer.connection.addTrack(audioTrack, stream);
          await this.createOffer(peerId);
        }
      } catch (error) {
        console.error(`Failed to update track for peer ${peerId}:`, error);
      }
    }

    this.emitPeersChanged();
  }

  async createPeerConnection(peerId: string, deviceId: string): Promise<PeerConnection> {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const connection = new RTCPeerConnection(this.rtcConfig);

    const peer: PeerConnection = {
      id: peerId,
      deviceId,
      connection,
      dataChannel: null,
      audioSender: null,
      audioElement: null,
      remoteStream: null,
      peerVolume: 100,
      peerMuted: false,
      pendingCandidates: [],
      makingOffer: false,
      ignoreOffer: false,
      lastSyncTime: performance.now(),
    };

    const isInitialOfferer = this.deviceId < peerId;

    if (isInitialOfferer) {
      peer.dataChannel = connection.createDataChannel("sync", {
        ordered: true,
        maxRetransmits: 3,
      });
      this.attachDataChannelHandlers(peerId, peer.dataChannel);

      // Only the offerer creates the initial sendrecv transceiver so the answerer binds to it cleanly
      if (this.localStream && this.localStream.getAudioTracks().length > 0) {
        const audioTrack = this.localStream.getAudioTracks()[0];
        peer.audioSender = connection.addTrack(audioTrack, this.localStream);
      } else {
        const transceiver = connection.addTransceiver("audio", { direction: "sendrecv" });
        peer.audioSender = transceiver.sender;
      }
    }

    connection.ondatachannel = (event) => {
      peer.dataChannel = event.channel;
      this.attachDataChannelHandlers(peerId, event.channel);
    };

    connection.onicecandidate = (event) => {
      if (event.candidate && this.websocket) {
        this.sendSignalingMessage({
          candidate: event.candidate,
          targetPeer: peerId,
        });
      }
    };

    connection.ontrack = (event) => {
      const remoteStream = event.streams[0] || new MediaStream([event.track]);
      this.handleRemoteStream(peerId, remoteStream);
    };

    connection.onconnectionstatechange = () => {
      this.emitPeersChanged();
      if (connection.connectionState === "failed" || connection.connectionState === "closed") {
        this.handlePeerDisconnection(peerId);
      }
    };

    connection.oniceconnectionstatechange = () => {
      this.emitPeersChanged();
    };

    this.peers.set(peerId, peer);
    this.emitPeersChanged();
    return peer;
  }

  private attachDataChannelHandlers(peerId: string, channel: RTCDataChannel) {
    channel.onmessage = (event) => {
      try {
        this.handleDataChannelMessage(peerId, JSON.parse(event.data));
      } catch (error) {
        console.error("Failed to parse data channel message:", error);
      }
    };
  }

  private async handleRemoteStream(peerId: string, stream: MediaStream) {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    peer.remoteStream = stream;

    if (peer.audioElement) {
      peer.audioElement.pause();
      peer.audioElement.srcObject = null;
      peer.audioElement.remove();
    }

    const audioEl = document.createElement("audio");
    audioEl.srcObject = stream;
    audioEl.autoplay = true;
    audioEl.setAttribute("playsinline", "true");
    audioEl.style.display = "none";
    document.body.appendChild(audioEl);

    peer.audioElement = audioEl;
    this.applyPeerAudioSettings(peer);

    try {
      await audioEl.play();
      this.playbackBlocked = false;
    } catch (err: any) {
      if (err?.name === "NotAllowedError") {
        this.playbackBlocked = true;
      }
    }

    this.emitAudioOutputState();
    this.emitPeersChanged();
  }

  private applyPeerAudioSettings(peer: PeerConnection) {
    if (!peer.audioElement) return;
    const effective = (this.masterVolume / 100) * (peer.peerVolume / 100);
    peer.audioElement.volume = Math.max(0, Math.min(1, effective));
    peer.audioElement.muted = this.localMuted || peer.peerMuted;
  }

  async createOffer(peerId: string): Promise<void> {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    try {
      peer.makingOffer = true;

      // Ensure an audio transceiver exists before creating offer
      if (!this.getAudioTransceiver(peer.connection)) {
        if (this.localStream && this.localStream.getAudioTracks().length > 0) {
          peer.audioSender = peer.connection.addTrack(
            this.localStream.getAudioTracks()[0],
            this.localStream,
          );
        } else {
          const transceiver = peer.connection.addTransceiver("audio", {
            direction: "sendrecv",
          });
          peer.audioSender = transceiver.sender;
        }
      }

      const offer = await peer.connection.createOffer();

      if (peer.connection.signalingState !== "stable") return;
      await peer.connection.setLocalDescription(offer);

      this.sendSignalingMessage({
        offer: peer.connection.localDescription,
        targetPeer: peerId,
      });
    } catch (error) {
      console.error(`Failed to create offer for peer ${peerId}:`, error);
    } finally {
      peer.makingOffer = false;
    }
  }

  async handleOffer(peerId: string, offer: RTCSessionDescriptionInit) {
    let peer = this.peers.get(peerId);
    if (!peer) {
      peer = await this.createPeerConnection(peerId, peerId);
    }

    const polite = this.deviceId > peerId;

    try {
      const offerCollision =
        peer.makingOffer || peer.connection.signalingState !== "stable";

      peer.ignoreOffer = !polite && offerCollision;
      if (peer.ignoreOffer) {
        return;
      }

      await peer.connection.setRemoteDescription(offer);
      await this.flushPendingCandidates(peer);

      // Bind our sender to the negotiated audio transceiver and ensure sendrecv
      const transceiver = this.getAudioTransceiver(peer.connection);
      if (transceiver) {
        transceiver.direction = "sendrecv";
        peer.audioSender = transceiver.sender;
        const audioTrack =
          this.localStream && this.localStream.getAudioTracks().length > 0
            ? this.localStream.getAudioTracks()[0]
            : null;
        if (audioTrack) {
          await transceiver.sender.replaceTrack(audioTrack);
        }
      }

      const answer = await peer.connection.createAnswer();
      await peer.connection.setLocalDescription(answer);

      this.sendSignalingMessage({
        answer: peer.connection.localDescription,
        targetPeer: peerId,
      });
    } catch (error) {
      console.error(`Failed to handle offer from peer ${peerId}:`, error);
    }
  }

  async handleAnswer(peerId: string, answer: RTCSessionDescriptionInit) {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    try {
      if (peer.connection.signalingState === "have-local-offer") {
        await peer.connection.setRemoteDescription(answer);
        await this.flushPendingCandidates(peer);
      }
    } catch (error) {
      console.error(`Failed to handle answer from peer ${peerId}:`, error);
    }
  }

  async handleIceCandidate(peerId: string, candidate: RTCIceCandidateInit) {
    let peer = this.peers.get(peerId);
    if (!peer) {
      peer = await this.createPeerConnection(peerId, peerId);
    }

    try {
      if (!peer.connection.remoteDescription) {
        peer.pendingCandidates.push(candidate);
        return;
      }
      await peer.connection.addIceCandidate(candidate);
    } catch (error) {
      if (!peer.ignoreOffer) {
        console.error(`Failed to add ICE candidate from peer ${peerId}:`, error);
      }
    }
  }

  private async flushPendingCandidates(peer: PeerConnection) {
    while (peer.pendingCandidates.length > 0) {
      const candidate = peer.pendingCandidates.shift()!;
      try {
        await peer.connection.addIceCandidate(candidate);
      } catch (err) {
        console.warn("Error adding buffered ICE candidate:", err);
      }
    }
  }

  async handleNewPeer(peerId: string, deviceId: string) {
    if (!peerId || peerId === this.deviceId || this.peers.has(peerId)) {
      return;
    }

    await this.createPeerConnection(peerId, deviceId);

    if (this.deviceId < deviceId) {
      await this.createOffer(peerId);
    }
  }

  removePeer(peerId: string) {
    this.handlePeerDisconnection(peerId);
  }

  private handlePeerDisconnection(peerId: string) {
    const peer = this.peers.get(peerId);
    if (!peer) return;

    try {
      peer.connection.close();
    } catch {}

    if (peer.audioElement) {
      peer.audioElement.pause();
      peer.audioElement.srcObject = null;
      peer.audioElement.remove();
    }

    this.peers.delete(peerId);
    this.emitAudioOutputState();
    this.emitPeersChanged();
  }

  private sendSignalingMessage(payload: {
    targetPeer?: string;
    offer?: RTCSessionDescriptionInit | null;
    answer?: RTCSessionDescriptionInit | null;
    candidate?: RTCIceCandidate | RTCIceCandidateInit | null;
  }) {
    if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
      this.websocket.send(
        JSON.stringify({
          type: "webrtc-signal",
          roomCode: this.roomCode,
          deviceId: this.deviceId,
          ...payload,
        }),
      );
    }
  }

  private handleDataChannelMessage(peerId: string, message: any) {
    switch (message.type) {
      case "sync-timestamp": {
        const peer = this.peers.get(peerId);
        if (peer) {
          peer.lastSyncTime = message.timestamp;
        }
        break;
      }
      case "playback-control":
        this.onRemotePlaybackControl?.(message.action, message.timestamp);
        break;
    }
  }

  startSynchronizedPlayback(startTime?: number) {
    const playbackTime = startTime || performance.now() + 100;
    this.isPlaying = true;

    if (this.isHostDevice) {
      this.broadcastToAllPeers({
        type: "playback-control",
        action: "start",
        timestamp: playbackTime,
      });
    }

    this.resumeAudioOutput().catch(() => {});
  }

  pauseSynchronizedPlayback() {
    this.isPlaying = false;
    if (this.isHostDevice) {
      this.broadcastToAllPeers({
        type: "playback-control",
        action: "pause",
        timestamp: performance.now(),
      });
    }
  }

  stopSynchronizedPlayback() {
    this.isPlaying = false;
    if (this.isHostDevice) {
      this.broadcastToAllPeers({
        type: "playback-control",
        action: "stop",
        timestamp: performance.now(),
      });
    }
  }

  private broadcastToAllPeers(message: any) {
    for (const peer of Array.from(this.peers.values())) {
      if (peer.dataChannel && peer.dataChannel.readyState === "open") {
        peer.dataChannel.send(JSON.stringify(message));
      }
    }
  }

  setMasterVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(100, volume));
    for (const peer of Array.from(this.peers.values())) {
      this.applyPeerAudioSettings(peer);
    }
    this.applyRelayGain();
  }

  setLocalMuted(muted: boolean) {
    this.localMuted = muted;
    for (const peer of Array.from(this.peers.values())) {
      this.applyPeerAudioSettings(peer);
    }
    this.applyRelayGain();
  }

  private applyRelayGain() {
    if (this.relayGainNode && this.relayAudioContext) {
      const gain = this.localMuted ? 0 : this.masterVolume / 100;
      this.relayGainNode.gain.setValueAtTime(gain, this.relayAudioContext.currentTime);
    }
  }

  isPeerReceivingLiveWebRTC(peerId: string): boolean {
    const peer = this.peers.get(peerId);
    if (!peer || peer.connection.connectionState !== "connected") return false;
    return (
      peer.remoteStream?.getAudioTracks().some((t) => t.readyState === "live" && !t.muted) ??
      false
    );
  }

  hasAnyUnconnectedPeer(): boolean {
    for (const peer of Array.from(this.peers.values())) {
      if (peer.connection.connectionState !== "connected") return true;
    }
    return false;
  }

  playRelayPcmChunk(fromPeerId: string, base64Data: string, sampleRate: number) {
    if (this.isPeerReceivingLiveWebRTC(fromPeerId)) {
      return;
    }

    if (!this.relayAudioContext || this.relayAudioContext.state === "closed") {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.relayAudioContext = new AudioCtx({ latencyHint: "interactive" });
      this.relayGainNode = this.relayAudioContext.createGain();
      this.relayGainNode.connect(this.relayAudioContext.destination);
      this.applyRelayGain();
      this.relayNextPlayTime = 0;

      this.relayAudioContext.onstatechange = () => {
        this.emitAudioOutputState();
      };
    }

    const ctx = this.relayAudioContext;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
      this.emitAudioOutputState();
    }

    const binStr = atob(base64Data);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const pcm16 = new Int16Array(bytes.buffer);
    if (pcm16.length === 0) return;

    const buffer = ctx.createBuffer(1, pcm16.length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i++) {
      channel[i] = pcm16[i] / 0x8000;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.relayGainNode!);

    const now = ctx.currentTime;
    if (this.relayNextPlayTime < now || this.relayNextPlayTime > now + 0.5) {
      this.relayNextPlayTime = now + 0.06;
    }
    source.start(this.relayNextPlayTime);
    this.relayNextPlayTime += buffer.duration;
  }

  setPeerVolume(peerId: string, volume: number) {
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.peerVolume = Math.max(0, Math.min(100, volume));
      this.applyPeerAudioSettings(peer);
    }
  }

  setPeerMuted(peerId: string, muted: boolean) {
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.peerMuted = muted;
      this.applyPeerAudioSettings(peer);
    }
  }

  getPeerStates(): Record<string, PeerConnectionStatus> {
    const states: Record<string, PeerConnectionStatus> = {};
    for (const [peerId, peer] of Array.from(this.peers.entries())) {
      states[peerId] = peer.connection.connectionState as PeerConnectionStatus;
    }
    return states;
  }

  getConnectionStats(): {
    totalPeers: number;
    connectedPeers: number;
    hostDevice: boolean;
    isPlaying: boolean;
    audioContextState: string;
    peerStates: Record<string, PeerConnectionStatus>;
  } {
    const peerStates = this.getPeerStates();
    const connectedPeers = Array.from(this.peers.values()).filter(
      (p) => p.connection.connectionState === "connected",
    ).length;

    return {
      totalPeers: this.peers.size,
      connectedPeers,
      hostDevice: this.isHostDevice,
      isPlaying: this.isPlaying,
      audioContextState: this.playbackBlocked ? "suspended" : "running",
      peerStates,
    };
  }

  private emitPeersChanged() {
    this.onPeersChanged?.(this.getConnectionStats());
  }

  private emitAudioOutputState() {
    const receivingAudio =
      this.relayAudioContext !== null ||
      Array.from(this.peers.values()).some((p) => p.remoteStream !== null);
    this.onAudioOutputStateChanged?.({
      suspended: this.isAudioOutputSuspended(),
      receivingAudio,
    });
  }

  cleanup() {
    for (const peer of Array.from(this.peers.values())) {
      try {
        peer.connection.close();
      } catch {}
      if (peer.audioElement) {
        peer.audioElement.pause();
        peer.audioElement.srcObject = null;
        peer.audioElement.remove();
      }
    }

    if (this.relayAudioContext && this.relayAudioContext.state !== "closed") {
      this.relayAudioContext.close().catch(() => {});
    }
    this.relayAudioContext = null;
    this.relayGainNode = null;
    this.relayNextPlayTime = 0;

    this.peers.clear();
    this.localStream = null;
    this.websocket = null;
    this.roomCode = "";
    this.isPlaying = false;
    this.playbackBlocked = false;
    this.emitAudioOutputState();
    this.emitPeersChanged();
  }
}

export const webRTCClient = new WebRTCStreamingClient();
