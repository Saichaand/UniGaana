import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { 
  Smartphone, 
  Laptop, 
  Tablet, 
  Monitor, 
  Volume2, 
  VolumeX,
  Wifi,
  WifiOff
} from "lucide-react";

export interface Device {
  id: string;
  name: string;
  type: "mobile" | "desktop" | "tablet" | "tv";
  position: { x: number; y: number };
  volume: number;
  isMuted: boolean;
  isConnected: boolean;
  latency: number;
}

interface DeviceGridProps {
  devices: Device[];
  onDeviceMove: (deviceId: string, position: { x: number; y: number }) => void;
  onVolumeChange: (deviceId: string, volume: number) => void;
  onMuteToggle: (deviceId: string) => void;
}

const deviceIcons = {
  mobile: Smartphone,
  desktop: Laptop,
  tablet: Tablet,
  tv: Monitor,
};

export default function DeviceGrid({ 
  devices, 
  onDeviceMove, 
  onVolumeChange, 
  onMuteToggle 
}: DeviceGridProps) {
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [draggedDevice, setDraggedDevice] = useState<string | null>(null);

  const handleDragStart = (deviceId: string, e: React.DragEvent) => {
    setDraggedDevice(deviceId);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedDevice) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;

    onDeviceMove(draggedDevice, { 
      x: Math.max(5, Math.min(95, x)), 
      y: Math.max(5, Math.min(95, y)) 
    });
    
    setDraggedDevice(null);
    console.log(`Moved device ${draggedDevice} to position:`, { x, y });
  };

  return (
    <div className="space-y-6">
      {/* Spatial Audio Grid */}
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold">Spatial Audio Layout</h3>
          <p className="text-sm text-muted-foreground">
            Drag devices to position them in your virtual space
          </p>
        </CardHeader>
        <CardContent>
          <div 
            className="relative bg-muted/30 rounded-xl aspect-video border-2 border-dashed border-muted overflow-hidden"
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            data-testid="spatial-grid"
          >
            {/* Grid lines */}
            <div className="absolute inset-0 bg-grid-pattern opacity-10" />
            
            {/* Center point indicator */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
              <div className="w-3 h-3 bg-primary rounded-full opacity-50" />
              <div className="text-xs text-muted-foreground mt-1 whitespace-nowrap">
                Listening Center
              </div>
            </div>

            {/* Device positions */}
            {devices.map((device) => {
              const Icon = deviceIcons[device.type];
              return (
                <div
                  key={device.id}
                  className={`absolute cursor-move transform -translate-x-1/2 -translate-y-1/2 transition-all duration-200 ${
                    draggedDevice === device.id ? "scale-110 z-20" : "z-10"
                  }`}
                  style={{
                    left: `${device.position.x}%`,
                    top: `${device.position.y}%`,
                  }}
                  draggable
                  onDragStart={(e) => handleDragStart(device.id, e)}
                  onClick={() => setSelectedDevice(
                    selectedDevice === device.id ? null : device.id
                  )}
                  data-testid={`device-${device.id}`}
                >
                  <div className={`p-3 rounded-xl border-2 bg-card hover-elevate transition-colors ${
                    selectedDevice === device.id 
                      ? "border-primary bg-primary/10" 
                      : "border-card-border"
                  }`}>
                    <Icon className="h-6 w-6" />
                  </div>
                  
                  {/* Device label */}
                  <div className="absolute top-full left-1/2 transform -translate-x-1/2 mt-1">
                    <Badge 
                      variant={device.isConnected ? "default" : "secondary"}
                      className="text-xs whitespace-nowrap"
                    >
                      {device.name}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Device Controls */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {devices.map((device) => {
          const Icon = deviceIcons[device.type];
          return (
            <Card key={device.id} className="hover-elevate">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Icon className="h-4 w-4" />
                    <span className="font-medium">{device.name}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    {device.isConnected ? (
                      <Wifi className="h-4 w-4 text-primary" />
                    ) : (
                      <WifiOff className="h-4 w-4 text-muted-foreground" />
                    )}
                    <Badge 
                      variant={device.isConnected ? "default" : "secondary"}
                      className="text-xs"
                    >
                      {device.latency}ms
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm text-muted-foreground">Volume</label>
                    <span className="text-sm font-mono">
                      {device.isMuted ? "MUTED" : `${device.volume}%`}
                    </span>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        onMuteToggle(device.id);
                        console.log(`Toggle mute for ${device.name}`);
                      }}
                      data-testid={`button-mute-${device.id}`}
                    >
                      {device.isMuted ? (
                        <VolumeX className="h-4 w-4" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </Button>
                    
                    <Slider
                      value={[device.isMuted ? 0 : device.volume]}
                      onValueChange={([value]) => {
                        onVolumeChange(device.id, value);
                        console.log(`Volume changed for ${device.name}: ${value}%`);
                      }}
                      max={100}
                      step={5}
                      className="flex-1"
                      disabled={device.isMuted}
                      data-testid={`slider-volume-${device.id}`}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}