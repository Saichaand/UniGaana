import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Volume2, VolumeX, Activity } from "lucide-react";

interface AudioVisualizerProps {
  analyserNode: AnalyserNode | null;
  isActive: boolean;
  audioLevel: number;
  className?: string;
}

export default function AudioVisualizer({ 
  analyserNode, 
  isActive, 
  audioLevel,
  className = "" 
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationIdRef = useRef<number | null>(null);
  const [frequencyData, setFrequencyData] = useState<Uint8Array>(new Uint8Array(0));

  useEffect(() => {
    if (!analyserNode || !isActive) {
      // Stop animation
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
        animationIdRef.current = null;
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * window.devicePixelRatio;
    canvas.height = rect.height * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    const bufferLength = analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const draw = () => {
      if (!analyserNode || !isActive) return;

      analyserNode.getByteFrequencyData(dataArray);
      setFrequencyData(new Uint8Array(dataArray));

      // Clear canvas
      ctx.fillStyle = 'hsl(var(--muted))';
      ctx.fillRect(0, 0, rect.width, rect.height);

      // Draw frequency bars
      const barWidth = rect.width / bufferLength * 4; // Show only a portion of the frequency spectrum
      let barHeight;
      let x = 0;

      // Use a subset of frequency data for better visualization
      const displayBins = Math.min(bufferLength, Math.floor(rect.width / 3));
      
      for (let i = 0; i < displayBins; i++) {
        barHeight = (dataArray[i] / 255) * rect.height * 0.8;

        // Color based on frequency (lower = red, higher = blue)
        const hue = (i / displayBins) * 240; // 0 = red, 240 = blue
        const saturation = 70;
        const lightness = 45 + (dataArray[i] / 255) * 20; // Brighter with higher amplitude
        
        ctx.fillStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
        ctx.fillRect(x, rect.height - barHeight, barWidth - 1, barHeight);

        x += barWidth;
      }

      animationIdRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
    };
  }, [analyserNode, isActive]);

  return (
    <Card className={`${className}`}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Activity className="h-4 w-4" />
            <CardTitle className="text-sm">Audio Visualization</CardTitle>
          </div>
          <div className="flex items-center space-x-2">
            <Badge 
              variant={isActive ? "default" : "secondary"}
              className="text-xs"
            >
              {isActive ? "Live" : "Inactive"}
            </Badge>
            <Badge variant="outline" className="text-xs font-mono">
              {audioLevel}%
            </Badge>
          </div>
        </div>
        <CardDescription className="text-xs">
          Real-time frequency spectrum of captured audio
        </CardDescription>
      </CardHeader>
      
      <CardContent className="pt-0">
        {/* Audio Level Bar */}
        <div className="mb-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span className="flex items-center space-x-1">
              {audioLevel > 0 ? (
                <Volume2 className="h-3 w-3" />
              ) : (
                <VolumeX className="h-3 w-3" />
              )}
              <span>Level</span>
            </span>
            <span>{audioLevel}%</span>
          </div>
          
          <div className="w-full bg-muted rounded-full h-2">
            <div 
              className={`h-2 rounded-full transition-all duration-150 ${
                audioLevel > 80 ? 'bg-destructive' : 
                audioLevel > 60 ? 'bg-chart-2' : 
                audioLevel > 20 ? 'bg-primary' : 'bg-muted-foreground'
              }`}
              style={{ width: `${Math.min(audioLevel, 100)}%` }}
            />
          </div>
        </div>

        {/* Frequency Spectrum Visualizer */}
        <div className="relative bg-muted rounded-md overflow-hidden" style={{ height: '120px' }}>
          <canvas
            ref={canvasRef}
            className="w-full h-full"
            style={{ display: 'block' }}
          />
          
          {!isActive && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/50">
              <p className="text-xs text-muted-foreground">No audio signal</p>
            </div>
          )}
        </div>

        {/* Technical Info */}
        {isActive && analyserNode && (
          <div className="mt-3 text-xs text-muted-foreground space-y-1">
            <div className="flex justify-between">
              <span>Sample Rate:</span>
              <span className="font-mono">{analyserNode.context.sampleRate}Hz</span>
            </div>
            <div className="flex justify-between">
              <span>FFT Size:</span>
              <span className="font-mono">{analyserNode.fftSize}</span>
            </div>
            <div className="flex justify-between">
              <span>Frequency Bins:</span>
              <span className="font-mono">{analyserNode.frequencyBinCount}</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}