export interface AudioCaptureClient {
  startSystemCapture: () => Promise<MediaStream>;
  startMicrophoneCapture: () => Promise<MediaStream>;
  stopCapture: () => void;
  getAudioContext: () => AudioContext | null;
  getAnalyserNode: () => AnalyserNode | null;
  isCapturing: () => boolean;
  onAudioData: (callback: (audioData: Uint8Array) => void) => void;
}

class SystemAudioCapture implements AudioCaptureClient {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private audioDataCallbacks: ((audioData: Uint8Array) => void)[] = [];
  private animationFrame: number | null = null;

  async startSystemCapture(): Promise<MediaStream> {
    try {
      // Request screen sharing with audio
      // This will capture system audio from the shared screen/application
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { max: 1920 },
          height: { max: 1080 }
        } as MediaTrackConstraints,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 48000
        } as MediaTrackConstraints
      });

      // Check if we got audio tracks
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        throw new Error('No audio track available in screen share. Please ensure "Share audio" is checked when selecting what to share.');
      }

      console.log('System audio capture started:', {
        audioTracks: audioTracks.length,
        videoTracks: stream.getVideoTracks().length
      });

      await this.initializeAudioProcessing(stream);
      return stream;

    } catch (error: any) {
      console.error('Failed to start system audio capture:', error);
      
      if (error.name === 'NotAllowedError') {
        throw new Error('Screen sharing permission denied. Please allow screen sharing and ensure "Share audio" is selected.');
      } else if (error.name === 'NotFoundError') {
        throw new Error('No suitable screen or audio source found.');
      } else if (error.name === 'NotSupportedError') {
        throw new Error('Screen sharing with audio is not supported in this browser. Please use Chrome, Edge, or Firefox.');
      }
      
      throw error;
    }
  }

  async startMicrophoneCapture(): Promise<MediaStream> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 48000
        } as MediaTrackConstraints,
        video: false
      });

      console.log('Microphone capture started');
      await this.initializeAudioProcessing(stream);
      return stream;

    } catch (error: any) {
      console.error('Failed to start microphone capture:', error);
      
      if (error.name === 'NotAllowedError') {
        throw new Error('Microphone permission denied. Please allow microphone access.');
      } else if (error.name === 'NotFoundError') {
        throw new Error('No microphone found.');
      }
      
      throw error;
    }
  }

  private async initializeAudioProcessing(stream: MediaStream): Promise<void> {
    this.mediaStream = stream;
    
    // Create audio context for processing
    this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: 48000,
      latencyHint: 'interactive'
    });

    // Create source node from media stream
    this.sourceNode = this.audioContext.createMediaStreamSource(stream);
    
    // Create analyser for real-time audio analysis
    this.analyserNode = this.audioContext.createAnalyser();
    this.analyserNode.fftSize = 2048;
    this.analyserNode.smoothingTimeConstant = 0.3;
    
    // Connect nodes
    this.sourceNode.connect(this.analyserNode);
    
    // Start audio analysis loop
    this.startAudioAnalysis();

    // Handle stream end
    stream.getTracks().forEach(track => {
      track.addEventListener('ended', () => {
        console.log('Audio track ended');
        this.stopCapture();
      });
    });

    console.log('Audio processing initialized:', {
      sampleRate: this.audioContext.sampleRate,
      state: this.audioContext.state
    });
  }

  private startAudioAnalysis(): void {
    if (!this.analyserNode) return;

    const bufferLength = this.analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const analyze = () => {
      if (!this.analyserNode) return;
      
      this.analyserNode.getByteFrequencyData(dataArray);
      
      // Call all registered callbacks with audio data
      this.audioDataCallbacks.forEach(callback => {
        try {
          callback(dataArray);
        } catch (error) {
          console.error('Error in audio data callback:', error);
        }
      });

      this.animationFrame = requestAnimationFrame(analyze);
    };

    analyze();
  }

  stopCapture(): void {
    // Stop animation frame
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }

    // Stop all tracks
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => {
        track.stop();
        console.log(`Stopped ${track.kind} track`);
      });
      this.mediaStream = null;
    }

    // Clean up audio context
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.analyserNode) {
      this.analyserNode.disconnect();
      this.analyserNode = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close().catch(console.error);
      this.audioContext = null;
    }

    // Clear callbacks
    this.audioDataCallbacks = [];
    
    console.log('Audio capture stopped');
  }

  getAudioContext(): AudioContext | null {
    return this.audioContext;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  isCapturing(): boolean {
    return this.mediaStream !== null && 
           this.mediaStream.getTracks().some(track => track.readyState === 'live');
  }

  onAudioData(callback: (audioData: Uint8Array) => void): void {
    this.audioDataCallbacks.push(callback);
  }

  // Utility method to get audio level (0-100)
  getAudioLevel(): number {
    if (!this.analyserNode) return 0;

    const bufferLength = this.analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    this.analyserNode.getByteFrequencyData(dataArray);

    // Calculate RMS (Root Mean Square) for audio level
    let sum = 0;
    for (let i = 0; i < bufferLength; i++) {
      sum += dataArray[i] * dataArray[i];
    }
    
    const rms = Math.sqrt(sum / bufferLength);
    return Math.round((rms / 255) * 100);
  }

  // Get available audio input devices
  static async getAudioInputDevices(): Promise<MediaDeviceInfo[]> {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter(device => device.kind === 'audioinput');
    } catch (error) {
      console.error('Failed to enumerate audio devices:', error);
      return [];
    }
  }

  // Check if browser supports system audio capture
  static isBrowserSupported(): boolean {
    const hasMediaDevices = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
    const hasAudioContext = !!(window.AudioContext || (window as any).webkitAudioContext);
    return hasMediaDevices && hasAudioContext;
  }

  // Get browser capabilities
  static getBrowserCapabilities(): {
    supportsScreenShare: boolean;
    supportsSystemAudio: boolean;
    supportsWebAudio: boolean;
    browser: string;
  } {
    const userAgent = navigator.userAgent;
    let browser = 'unknown';
    
    if (userAgent.includes('Chrome')) browser = 'chrome';
    else if (userAgent.includes('Firefox')) browser = 'firefox';
    else if (userAgent.includes('Safari')) browser = 'safari';
    else if (userAgent.includes('Edge')) browser = 'edge';

    return {
      supportsScreenShare: !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia),
      supportsSystemAudio: browser === 'chrome' || browser === 'edge' || browser === 'firefox',
      supportsWebAudio: !!(window.AudioContext || (window as any).webkitAudioContext),
      browser
    };
  }
}

// Singleton instance
export const audioCapture = new SystemAudioCapture();