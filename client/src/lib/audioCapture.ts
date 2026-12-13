export interface AudioCaptureClient {
  startSystemCapture: () => Promise<MediaStream>;
  startMicrophoneCapture: () => Promise<MediaStream>;
  startFileCapture: (file: File) => Promise<MediaStream>;
  startTestToneCapture: () => Promise<MediaStream>;
  stopCapture: (notifyEnded?: boolean) => void;
  getAudioContext: () => AudioContext | null;
  getAnalyserNode: () => AnalyserNode | null;
  isCapturing: () => boolean;
  onAudioData: (callback: (audioData: Uint8Array) => void) => void;
}

class SystemAudioCapture implements AudioCaptureClient {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private sourceNode: AudioNode | null = null;
  private streamDestNode: MediaStreamAudioDestinationNode | null = null;
  private monitorGainNode: GainNode | null = null;
  private monitorVolume = 0.75;
  private monitorMuted = false;
  private audioDataCallbacks: ((audioData: Uint8Array) => void)[] = [];
  private animationFrame: number | null = null;

  // Buffer-based audio file playback state
  private fileAudioBuffer: AudioBuffer | null = null;
  private fileBufferSource: AudioBufferSourceNode | null = null;
  private fileOffset = 0;
  private fileStartedAt = 0;
  private fileIsPlaying = false;

  // Test tone state
  private toneTimer: ReturnType<typeof setInterval> | null = null;
  private tonePaused = false;

  private onEndedCallback: (() => void) | null = null;
  private onStateChangeCallback: ((suspended: boolean) => void) | null = null;
  private pcmProcessorNode: ScriptProcessorNode | null = null;
  private pcmMuteGainNode: GainNode | null = null;
  private pcmRelayEnabled = false;
  private pcmChunkCallback: ((data: string, sampleRate: number) => void) | null = null;

  onCaptureEnded(callback: (() => void) | null) {
    this.onEndedCallback = callback;
  }

  onAudioStateChange(callback: ((suspended: boolean) => void) | null) {
    this.onStateChangeCallback = callback;
  }

  onPcmChunk(callback: ((data: string, sampleRate: number) => void) | null) {
    this.pcmChunkCallback = callback;
  }

  setPcmRelayEnabled(enabled: boolean) {
    this.pcmRelayEnabled = enabled;
    if (enabled) {
      this.attachPcmProcessor();
    } else {
      this.detachPcmProcessor();
    }
  }

  private attachPcmProcessor() {
    if (this.pcmProcessorNode || !this.audioContext || !this.analyserNode) return;

    const ctx = this.audioContext;
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const muteGain = ctx.createGain();
    muteGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      if (!this.pcmRelayEnabled || !this.pcmChunkCallback) return;
      const input = event.inputBuffer.getChannelData(0);

      // Downsample ~2x if context >= 44100Hz to keep WebSocket payload lightweight
      const stride = ctx.sampleRate >= 44100 ? 2 : 1;
      const outLen = Math.floor(input.length / stride);
      const pcm16 = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const s = Math.max(-1, Math.min(1, input[i * stride]));
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }

      const bytes = new Uint8Array(pcm16.buffer);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      this.pcmChunkCallback(btoa(binary), Math.round(ctx.sampleRate / stride));
    };

    this.analyserNode.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(ctx.destination);

    this.pcmProcessorNode = processor;
    this.pcmMuteGainNode = muteGain;
  }

  private detachPcmProcessor() {
    if (this.pcmProcessorNode) {
      try {
        this.pcmProcessorNode.disconnect();
      } catch {}
      this.pcmProcessorNode.onaudioprocess = null;
      this.pcmProcessorNode = null;
    }
    if (this.pcmMuteGainNode) {
      try {
        this.pcmMuteGainNode.disconnect();
      } catch {}
      this.pcmMuteGainNode = null;
    }
  }

  isSuspended(): boolean {
    return this.audioContext ? this.audioContext.state === "suspended" : false;
  }

  async resumeCaptureOutput(): Promise<boolean> {
    let ok = true;
    if (this.audioContext && this.audioContext.state === "suspended") {
      try {
        await this.audioContext.resume();
      } catch {
        ok = false;
      }
    }
    this.emitStateChange();
    return ok && !this.isSuspended();
  }

  setMonitorVolume(volumePercent: number, muted: boolean) {
    this.monitorVolume = Math.max(0, Math.min(1, volumePercent / 100));
    this.monitorMuted = muted;
    if (this.monitorGainNode && this.audioContext) {
      const gain = this.monitorMuted ? 0 : this.monitorVolume;
      this.monitorGainNode.gain.setValueAtTime(gain, this.audioContext.currentTime);
    }
  }

  private emitStateChange() {
    this.onStateChangeCallback?.(this.isSuspended());
  }

  private createAudioContext(): AudioContext {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: "interactive" });
    ctx.onstatechange = () => {
      this.emitStateChange();
    };
    return ctx;
  }

  async startSystemCapture(): Promise<MediaStream> {
    this.stopCapture(false);

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { max: 1280 },
          height: { max: 720 },
        } as MediaTrackConstraints,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints,
      });

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error(
          'No audio track found in screen share. Please check "Share system audio" or "Share tab audio" in the browser prompt.',
        );
      }

      stream.getVideoTracks().forEach((track) => {
        track.enabled = false;
      });

      await this.initializeStreamProcessing(stream);
      return stream;
    } catch (error: any) {
      if (error.name === "NotAllowedError") {
        throw new Error(
          'Screen sharing permission denied. Please allow sharing and enable "Share audio".',
        );
      } else if (error.name === "NotFoundError") {
        throw new Error("No suitable screen or audio source found.");
      } else if (error.name === "NotSupportedError") {
        throw new Error(
          "System audio capture is not supported on this browser/device. Try Microphone, Audio File, or Sync Test Beat.",
        );
      }
      throw error;
    }
  }

  async startMicrophoneCapture(): Promise<MediaStream> {
    this.stopCapture(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        } as MediaTrackConstraints,
        video: false,
      });

      await this.initializeStreamProcessing(stream);
      return stream;
    } catch (error: any) {
      if (error.name === "NotAllowedError") {
        throw new Error("Microphone permission denied. Please allow microphone access.");
      } else if (error.name === "NotFoundError") {
        throw new Error("No microphone found on this device.");
      }
      throw error;
    }
  }

  private startBufferSourceAt(offset: number) {
    if (
      !this.audioContext ||
      !this.fileAudioBuffer ||
      !this.analyserNode ||
      !this.streamDestNode ||
      !this.monitorGainNode
    ) {
      return;
    }

    if (this.fileBufferSource) {
      try {
        this.fileBufferSource.stop();
        this.fileBufferSource.disconnect();
      } catch {}
      this.fileBufferSource = null;
    }

    const source = this.audioContext.createBufferSource();
    source.buffer = this.fileAudioBuffer;
    source.loop = true;

    source.connect(this.analyserNode);
    source.connect(this.streamDestNode);
    source.connect(this.monitorGainNode);

    const safeOffset =
      this.fileAudioBuffer.duration > 0 ? offset % this.fileAudioBuffer.duration : 0;
    source.start(0, safeOffset);

    this.fileBufferSource = source;
    this.fileOffset = safeOffset;
    this.fileStartedAt = this.audioContext.currentTime;
    this.fileIsPlaying = true;
  }

  async startFileCapture(file: File): Promise<MediaStream> {
    this.stopCapture(false);

    const ctx = this.createAudioContext();
    this.audioContext = ctx;

    // Resume immediately before any async decode to preserve user-gesture unlock
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    const dest = ctx.createMediaStreamDestination();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.3;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = this.monitorMuted ? 0 : this.monitorVolume;
    monitorGain.connect(ctx.destination);

    this.fileAudioBuffer = audioBuffer;
    this.analyserNode = analyser;
    this.streamDestNode = dest;
    this.monitorGainNode = monitorGain;
    this.mediaStream = dest.stream;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {}
    }

    this.startBufferSourceAt(0);
    this.emitStateChange();
    this.startAudioAnalysis();
    if (this.pcmRelayEnabled) this.attachPcmProcessor();
    return dest.stream;
  }

  async startTestToneCapture(): Promise<MediaStream> {
    this.stopCapture(false);

    const ctx = this.createAudioContext();
    this.audioContext = ctx;
    this.tonePaused = false;

    const dest = ctx.createMediaStreamDestination();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.3;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.35;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = this.monitorMuted ? 0 : this.monitorVolume;

    masterGain.connect(analyser);
    masterGain.connect(dest);
    masterGain.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    this.sourceNode = masterGain;
    this.analyserNode = analyser;
    this.streamDestNode = dest;
    this.monitorGainNode = monitorGain;
    this.mediaStream = dest.stream;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {}
    }

    const notes = [261.63, 329.63, 392.0, 523.25];
    let step = 0;

    const triggerNote = () => {
      if (this.tonePaused || !this.audioContext || this.audioContext.state === "closed") {
        return;
      }
      const now = this.audioContext.currentTime;
      const osc = this.audioContext.createOscillator();
      const env = this.audioContext.createGain();

      osc.type = step % 4 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(notes[step % notes.length], now);

      env.gain.setValueAtTime(0.001, now);
      env.gain.exponentialRampToValueAtTime(0.8, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(env);
      env.connect(masterGain);

      osc.start(now);
      osc.stop(now + 0.38);
      step += 1;
    };

    triggerNote();
    this.toneTimer = setInterval(triggerNote, 500);

    this.emitStateChange();
    this.startAudioAnalysis();
    if (this.pcmRelayEnabled) this.attachPcmProcessor();
    return dest.stream;
  }

  setLocalMonitorPlayback(playing: boolean) {
    this.tonePaused = !playing;

    if (this.fileAudioBuffer && this.audioContext) {
      if (playing && !this.fileIsPlaying) {
        this.startBufferSourceAt(this.fileOffset);
      } else if (!playing && this.fileIsPlaying && this.fileBufferSource) {
        const elapsed = this.audioContext.currentTime - this.fileStartedAt;
        this.fileOffset =
          this.fileAudioBuffer.duration > 0
            ? (this.fileOffset + elapsed) % this.fileAudioBuffer.duration
            : 0;
        try {
          this.fileBufferSource.stop();
          this.fileBufferSource.disconnect();
        } catch {}
        this.fileBufferSource = null;
        this.fileIsPlaying = false;
      }
    }

    if (this.monitorGainNode && this.audioContext) {
      const gain = playing && !this.monitorMuted ? this.monitorVolume : 0;
      this.monitorGainNode.gain.setValueAtTime(gain, this.audioContext.currentTime);
    }

    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((track) => {
        track.enabled = playing;
      });
    }

    this.emitStateChange();
  }

  private async initializeStreamProcessing(stream: MediaStream): Promise<void> {
    this.mediaStream = stream;

    const ctx = this.createAudioContext();
    this.audioContext = ctx;

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {}
    }

    const source = ctx.createMediaStreamSource(stream);
    this.sourceNode = source;

    this.analyserNode = ctx.createAnalyser();
    this.analyserNode.fftSize = 2048;
    this.analyserNode.smoothingTimeConstant = 0.3;

    source.connect(this.analyserNode);
    this.emitStateChange();
    this.startAudioAnalysis();
    if (this.pcmRelayEnabled) this.attachPcmProcessor();

    stream.getAudioTracks().forEach((track) => {
      track.addEventListener("ended", () => {
        this.stopCapture(true);
      });
    });
  }

  private startAudioAnalysis(): void {
    if (!this.analyserNode) return;

    const bufferLength = this.analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const analyze = () => {
      if (!this.analyserNode) return;

      this.analyserNode.getByteFrequencyData(dataArray);

      this.audioDataCallbacks.forEach((callback) => {
        try {
          callback(dataArray);
        } catch (error) {
          console.error("Error in audio data callback:", error);
        }
      });

      this.animationFrame = requestAnimationFrame(analyze);
    };

    analyze();
  }

  stopCapture(notifyEnded = false): void {
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }

    this.detachPcmProcessor();

    if (this.toneTimer) {
      clearInterval(this.toneTimer);
      this.toneTimer = null;
    }
    this.tonePaused = false;

    if (this.fileBufferSource) {
      try {
        this.fileBufferSource.stop();
        this.fileBufferSource.disconnect();
      } catch {}
      this.fileBufferSource = null;
    }
    this.fileAudioBuffer = null;
    this.fileOffset = 0;
    this.fileStartedAt = 0;
    this.fileIsPlaying = false;

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }

    if (this.streamDestNode) {
      try {
        this.streamDestNode.disconnect();
      } catch {}
      this.streamDestNode = null;
    }

    if (this.monitorGainNode) {
      try {
        this.monitorGainNode.disconnect();
      } catch {}
      this.monitorGainNode = null;
    }

    if (this.analyserNode) {
      try {
        this.analyserNode.disconnect();
      } catch {}
      this.analyserNode = null;
    }

    if (this.audioContext && this.audioContext.state !== "closed") {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }

    this.audioDataCallbacks = [];
    this.emitStateChange();

    if (notifyEnded) {
      this.onEndedCallback?.();
    }
  }

  getAudioContext(): AudioContext | null {
    return this.audioContext;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  isCapturing(): boolean {
    return (
      this.mediaStream !== null &&
      this.mediaStream.getAudioTracks().some((track) => track.readyState === "live")
    );
  }

  onAudioData(callback: (audioData: Uint8Array) => void): void {
    this.audioDataCallbacks.push(callback);
  }

  getAudioLevel(): number {
    if (!this.analyserNode) return 0;

    const bufferLength = this.analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    this.analyserNode.getByteFrequencyData(dataArray);

    let sum = 0;
    for (let i = 0; i < bufferLength; i++) {
      sum += dataArray[i] * dataArray[i];
    }

    const rms = Math.sqrt(sum / bufferLength);
    return Math.round((rms / 255) * 100);
  }

  static async getAudioInputDevices(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((device) => device.kind === "audioinput");
    } catch {
      return [];
    }
  }

  static isBrowserSupported(): boolean {
    return !!(window.AudioContext || (window as any).webkitAudioContext);
  }

  static getBrowserCapabilities(): {
    supportsScreenShare: boolean;
    supportsSystemAudio: boolean;
    supportsMicrophone: boolean;
    supportsWebAudio: boolean;
    browser: string;
  } {
    const userAgent = navigator.userAgent;
    let browser = "unknown";

    if (userAgent.includes("Edg")) browser = "edge";
    else if (userAgent.includes("Chrome")) browser = "chrome";
    else if (userAgent.includes("Firefox")) browser = "firefox";
    else if (userAgent.includes("Safari")) browser = "safari";

    const supportsScreenShare = !!(
      navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function"
    );
    const supportsMicrophone = !!(
      navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function"
    );

    return {
      supportsScreenShare,
      supportsSystemAudio:
        supportsScreenShare && (browser === "chrome" || browser === "edge" || browser === "firefox"),
      supportsMicrophone,
      supportsWebAudio: !!(window.AudioContext || (window as any).webkitAudioContext),
      browser,
    };
  }
}

export const audioCapture = new SystemAudioCapture();
