import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { 
  Play, 
  Pause, 
  Square, 
  SkipBack, 
  SkipForward,
  Volume2,
  Mic,
  MicOff,
  Radio,
  MonitorSpeaker,
  AlertCircle
} from "lucide-react";

interface AudioSource {
  name: string;
  type: "system" | "application" | "microphone";
  isActive: boolean;
}

interface AudioControlsProps {
  isPlaying: boolean;
  isPaused: boolean;
  masterVolume: number;
  syncLatency: number;
  connectedDevices: number;
  currentSource: AudioSource | null;
  availableSources: AudioSource[];
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onVolumeChange: (volume: number) => void;
  onSourceSelect: (source: AudioSource) => void;
  onStartCapture: () => void;
}

export default function AudioControls({
  isPlaying,
  isPaused,
  masterVolume,
  syncLatency,
  connectedDevices,
  currentSource,
  availableSources,
  onPlay,
  onPause,
  onStop,
  onVolumeChange,
  onSourceSelect,
  onStartCapture
}: AudioControlsProps) {
  const [isCapturing, setIsCapturing] = useState(false);

  const handleCaptureToggle = async () => {
    if (!isCapturing) {
      setIsCapturing(true);
      onStartCapture();
      console.log("Starting system audio capture");
    } else {
      setIsCapturing(false);
      console.log("Stopping system audio capture");
    }
  };

  const getSyncStatus = () => {
    if (syncLatency <= 15) return { status: "excellent", color: "default" };
    if (syncLatency <= 30) return { status: "good", color: "secondary" };
    return { status: "poor", color: "destructive" };
  };

  const syncStatus = getSyncStatus();

  return (
    <div className="space-y-6">
      {/* Audio Source Selection */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Radio className="h-5 w-5" />
            <span>Audio Source</span>
          </CardTitle>
          <CardDescription>
            Choose what audio to sync across devices
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!currentSource && (
            <div className="flex items-center space-x-2 p-4 bg-muted/30 rounded-lg">
              <AlertCircle className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Select an audio source to begin streaming
              </span>
            </div>
          )}

          <Button
            onClick={onStartCapture}
            variant={currentSource?.type === "system" ? "destructive" : "default"}
            className="w-full"
            data-testid="button-capture-audio"
          >
            <MonitorSpeaker className="h-4 w-4 mr-2" />
            {currentSource?.type === "system" ? "Stop System Audio" : "Capture System Audio"}
          </Button>

          {availableSources.length > 0 && (
            <div className="space-y-2">
              <label className="text-sm font-medium">Available Sources:</label>
              <div className="grid gap-2">
                {availableSources.map((source, index) => (
                  <Button
                    key={index}
                    variant={currentSource?.name === source.name ? "default" : "outline"}
                    onClick={() => {
                      onSourceSelect(source);
                      console.log(`Selected audio source: ${source.name}`);
                    }}
                    className="justify-start"
                    data-testid={`button-source-${index}`}
                  >
                    {source.type === "microphone" ? (
                      <Mic className="h-4 w-4 mr-2" />
                    ) : (
                      <Radio className="h-4 w-4 mr-2" />
                    )}
                    {source.name}
                    {source.isActive && (
                      <Badge variant="default" className="ml-auto text-xs">
                        Active
                      </Badge>
                    )}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Playback Controls */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Playback Controls</CardTitle>
            <div className="flex items-center space-x-2">
              <Badge variant={syncStatus.color as any}>
                Sync: {syncLatency}ms ({syncStatus.status})
              </Badge>
              <Badge variant="secondary">
                {connectedDevices} device{connectedDevices !== 1 ? 's' : ''}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Transport Controls */}
          <div className="flex items-center justify-center space-x-2">
            <Button
              size="icon"
              variant="outline"
              onClick={() => console.log("Previous track")}
              data-testid="button-previous"
            >
              <SkipBack className="h-4 w-4" />
            </Button>
            
            <Button
              size="icon"
              variant="default"
              className="h-12 w-12"
              onClick={isPlaying ? onPause : onPlay}
              disabled={!currentSource}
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
              onClick={onStop}
              disabled={!isPlaying && !isPaused}
              data-testid="button-stop"
            >
              <Square className="h-4 w-4" />
            </Button>

            <Button
              size="icon"
              variant="outline"
              onClick={() => console.log("Next track")}
              data-testid="button-next"
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </div>

          {/* Master Volume */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium flex items-center space-x-2">
                <Volume2 className="h-4 w-4" />
                <span>Master Volume</span>
              </label>
              <span className="text-sm font-mono">{masterVolume}%</span>
            </div>
            <Slider
              value={[masterVolume]}
              onValueChange={([value]) => {
                onVolumeChange(value);
                console.log(`Master volume: ${value}%`);
              }}
              max={100}
              step={5}
              data-testid="slider-master-volume"
            />
          </div>

          {/* Current Status */}
          {currentSource && (
            <div className="p-3 bg-muted/30 rounded-lg space-y-1">
              <div className="text-sm font-medium">Now Streaming:</div>
              <div className="text-sm text-muted-foreground">
                {currentSource.name} ({currentSource.type})
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}