import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import type { AudioSource } from "@shared/schema";
import {
  Play,
  Pause,
  Square,
  Volume2,
  Mic,
  Radio,
  MonitorSpeaker,
  AlertCircle,
  Music,
  Waves,
  VolumeX,
} from "lucide-react";

interface AudioControlsProps {
  isPlaying: boolean;
  isPaused: boolean;
  isCapturing: boolean;
  masterVolume: number;
  syncLatency: number;
  connectedDevices: number;
  currentSource: AudioSource | null;
  audioOutputSuspended: boolean;
  receivingRemoteAudio: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onVolumeChange: (volume: number) => void;
  onStartSystemCapture: () => void;
  onStartMicCapture: () => void;
  onStartFileCapture: (file: File) => void;
  onStartTestTone: () => void;
  onStopCapture: () => void;
  onEnableAudioOutput: () => void;
}

export default function AudioControls({
  isPlaying,
  isPaused,
  isCapturing,
  masterVolume,
  syncLatency,
  connectedDevices,
  currentSource,
  audioOutputSuspended,
  receivingRemoteAudio,
  onPlay,
  onPause,
  onStop,
  onVolumeChange,
  onStartSystemCapture,
  onStartMicCapture,
  onStartFileCapture,
  onStartTestTone,
  onStopCapture,
  onEnableAudioOutput,
}: AudioControlsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const getSyncStatus = () => {
    if (syncLatency <= 15) return { status: "excellent", color: "default" };
    if (syncLatency <= 45) return { status: "good", color: "secondary" };
    return { status: "high", color: "destructive" };
  };

  const syncStatus = getSyncStatus();

  return (
    <div className="space-y-6">
      {/* Browser Autoplay / Audio Output Unlock Banner for Receiving Devices */}
      {audioOutputSuspended && (
        <Card className="border-amber-500/60 bg-amber-500/10">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <VolumeX className="h-5 w-5 text-amber-500 shrink-0" />
              <div>
                <div className="text-sm font-medium">Audio Output Paused by Browser</div>
                <div className="text-xs text-muted-foreground">
                  Tap enable so this device can play incoming synced audio.
                </div>
              </div>
            </div>
            <Button size="sm" onClick={onEnableAudioOutput} data-testid="button-enable-audio">
              Enable Audio
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Audio Source Selection */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center space-x-2">
                <Radio className="h-5 w-5 text-primary" />
                <span>Audio Broadcast Source</span>
              </CardTitle>
              <CardDescription>
                Choose what audio this device streams to the room
              </CardDescription>
            </div>
            {isCapturing && (
              <Badge className="animate-pulse">Broadcasting</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!currentSource && !receivingRemoteAudio && (
            <div className="flex items-center space-x-2 p-3 bg-muted/30 rounded-lg">
              <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0" />
              <span className="text-xs text-muted-foreground">
                Pick a source below to stream from this device, or wait for another device to broadcast.
              </span>
            </div>
          )}

          {receivingRemoteAudio && !isCapturing && (
            <div className="flex items-center space-x-2 p-3 bg-primary/10 border border-primary/30 rounded-lg">
              <Volume2 className="h-4 w-4 text-primary shrink-0" />
              <span className="text-xs font-medium">
                Receiving live audio stream from room host
                {currentSource ? ` (${currentSource.name})` : ""}
              </span>
            </div>
          )}

          {isCapturing ? (
            <Button
              onClick={onStopCapture}
              variant="destructive"
              className="w-full"
              data-testid="button-stop-capture"
            >
              <Square className="h-4 w-4 mr-2" />
              Stop Broadcasting ({currentSource?.name || "Audio"})
            </Button>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                onClick={onStartSystemCapture}
                variant="default"
                className="justify-start"
                data-testid="button-capture-audio"
              >
                <MonitorSpeaker className="h-4 w-4 mr-2 shrink-0" />
                System / Tab Audio
              </Button>

              <Button
                onClick={onStartMicCapture}
                variant="outline"
                className="justify-start"
                data-testid="button-capture-mic"
              >
                <Mic className="h-4 w-4 mr-2 shrink-0" />
                Microphone
              </Button>

              <Button
                onClick={() => fileInputRef.current?.click()}
                variant="outline"
                className="justify-start"
                data-testid="button-capture-file"
              >
                <Music className="h-4 w-4 mr-2 shrink-0" />
                Audio File (MP3/WAV)
              </Button>

              <Button
                onClick={onStartTestTone}
                variant="outline"
                className="justify-start"
                data-testid="button-capture-tone"
              >
                <Waves className="h-4 w-4 mr-2 shrink-0" />
                Sync Test Beat
              </Button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onStartFileCapture(file);
                e.target.value = "";
              }
            }}
          />
        </CardContent>
      </Card>

      {/* Playback Controls */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle>Playback & Output</CardTitle>
            <div className="flex items-center space-x-2">
              <Badge variant={syncStatus.color as any}>
                Sync: {Math.round(syncLatency)}ms ({syncStatus.status})
              </Badge>
              <Badge variant="secondary">
                {connectedDevices} device{connectedDevices !== 1 ? "s" : ""}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Transport Controls */}
          <div className="flex items-center justify-center space-x-3">
            <Button
              size="icon"
              variant="default"
              className="h-12 w-12"
              onClick={isPlaying ? onPause : onPlay}
              disabled={!currentSource && !isCapturing}
              data-testid="button-play-pause"
            >
              {isPlaying ? (
                <Pause className="h-6 w-6" />
              ) : (
                <Play className="h-6 w-6 ml-0.5" />
              )}
            </Button>

            <Button
              size="icon"
              variant="outline"
              className="h-10 w-10"
              onClick={onStop}
              disabled={!isPlaying && !isPaused && !isCapturing}
              data-testid="button-stop"
            >
              <Square className="h-4 w-4" />
            </Button>
          </div>

          {/* Master Volume */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium flex items-center space-x-2">
                <Volume2 className="h-4 w-4" />
                <span>Master Output Volume</span>
              </label>
              <span className="text-sm font-mono">{masterVolume}%</span>
            </div>
            <Slider
              value={[masterVolume]}
              onValueChange={([value]) => onVolumeChange(value)}
              max={100}
              step={5}
              data-testid="slider-master-volume"
            />
          </div>

          {/* Current Status */}
          {currentSource && (
            <div className="p-3 bg-muted/30 rounded-lg space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Active Stream
              </div>
              <div className="text-sm font-medium">
                {currentSource.name}{" "}
                <span className="text-muted-foreground font-normal">
                  ({currentSource.type})
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
