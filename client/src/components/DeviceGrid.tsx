import { useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import type { PeerConnectionStatus } from "@/lib/webrtc";
import {
  Smartphone,
  Laptop,
  Tablet,
  Monitor,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Crown,
  QrCode,
  Pencil,
  Check,
  X,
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
  currentDeviceId: string | null;
  hostDeviceId: string | null;
  peerStates: Record<string, PeerConnectionStatus>;
  onDeviceMove: (deviceId: string, position: { x: number; y: number }) => void;
  onVolumeChange: (deviceId: string, volume: number) => void;
  onMuteToggle: (deviceId: string) => void;
  onRenameCurrentDevice?: (name: string) => void;
  onOpenConnectModal?: () => void;
}

const deviceIcons = {
  mobile: Smartphone,
  desktop: Laptop,
  tablet: Tablet,
  tv: Monitor,
};

function getPeerStatusBadge(
  deviceId: string,
  currentDeviceId: string | null,
  peerStates: Record<string, PeerConnectionStatus>,
) {
  if (deviceId === currentDeviceId) {
    return { label: "This Device", variant: "default" as const };
  }
  const state = peerStates[deviceId];
  switch (state) {
    case "connected":
      return { label: "P2P Live", variant: "default" as const };
    case "connecting":
    case "new":
      return { label: "Linking...", variant: "secondary" as const };
    case "disconnected":
    case "failed":
      return { label: "Reconnecting", variant: "destructive" as const };
    default:
      return { label: "Signaling", variant: "outline" as const };
  }
}

export default function DeviceGrid({
  devices,
  currentDeviceId,
  hostDeviceId,
  peerStates,
  onDeviceMove,
  onVolumeChange,
  onMuteToggle,
  onRenameCurrentDevice,
  onOpenConnectModal,
}: DeviceGridProps) {
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [draggedDevice, setDraggedDevice] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");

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
      x: Math.round(Math.max(8, Math.min(92, x))),
      y: Math.round(Math.max(10, Math.min(90, y))),
    });

    setDraggedDevice(null);
  };

  return (
    <div className="space-y-6">
      {/* Spatial Audio Grid */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold">Spatial Device Layout</h3>
              <p className="text-sm text-muted-foreground">
                Drag devices to arrange them around the listening center
              </p>
            </div>
            {devices.length <= 1 && onOpenConnectModal && (
              <Button
                size="sm"
                variant="outline"
                onClick={onOpenConnectModal}
                data-testid="button-add-device-grid"
              >
                <QrCode className="h-4 w-4 mr-1.5" />
                Add Device
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div
            className="relative bg-muted/30 rounded-xl aspect-video border-2 border-dashed border-muted overflow-hidden"
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            data-testid="spatial-grid"
          >
            {/* Connection lines from listening center to each device */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              {devices.map((device) => (
                <line
                  key={`line-${device.id}`}
                  x1="50%"
                  y1="50%"
                  x2={`${device.position.x}%`}
                  y2={`${device.position.y}%`}
                  stroke="currentColor"
                  strokeDasharray="4 4"
                  className={
                    device.id === currentDeviceId || peerStates[device.id] === "connected"
                      ? "text-primary/40"
                      : "text-muted-foreground/20"
                  }
                  strokeWidth="1.5"
                />
              ))}
            </svg>

            {/* Center point indicator */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
              <div className="w-3.5 h-3.5 bg-primary rounded-full opacity-70 ring-4 ring-primary/20" />
              <div className="text-[11px] text-muted-foreground mt-1 whitespace-nowrap">
                Listening Center
              </div>
            </div>

            {/* Device nodes */}
            {devices.map((device) => {
              const Icon = deviceIcons[device.type] || Laptop;
              const isSelf = device.id === currentDeviceId;
              const isHost = device.id === hostDeviceId;
              return (
                <div
                  key={device.id}
                  className={`absolute cursor-move transform -translate-x-1/2 -translate-y-1/2 transition-all duration-150 ${
                    draggedDevice === device.id ? "scale-110 z-20" : "z-10"
                  }`}
                  style={{
                    left: `${device.position.x}%`,
                    top: `${device.position.y}%`,
                  }}
                  draggable
                  onDragStart={(e) => handleDragStart(device.id, e)}
                  onClick={() =>
                    setSelectedDevice(selectedDevice === device.id ? null : device.id)
                  }
                  data-testid={`device-${device.id}`}
                >
                  <div
                    className={`relative p-3 rounded-xl border-2 bg-card shadow-sm transition-colors ${
                      selectedDevice === device.id || isSelf
                        ? "border-primary bg-primary/10"
                        : "border-border"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {isHost && (
                      <span
                        title="Host device"
                        className="absolute -top-2 -right-2 bg-primary text-primary-foreground rounded-full p-0.5 shadow"
                      >
                        <Crown className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  {/* Device label */}
                  <div className="absolute top-full left-1/2 transform -translate-x-1/2 mt-1">
                    <Badge
                      variant={isSelf ? "default" : "secondary"}
                      className="text-[11px] whitespace-nowrap"
                    >
                      {device.name}
                      {isSelf ? " (You)" : ""}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Connected Devices Roster & Controls */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Connected Devices ({devices.length})
          </h3>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {devices.map((device) => {
            const Icon = deviceIcons[device.type] || Laptop;
            const isSelf = device.id === currentDeviceId;
            const isHost = device.id === hostDeviceId;
            const p2pBadge = getPeerStatusBadge(device.id, currentDeviceId, peerStates);

            return (
              <Card
                key={device.id}
                className={isSelf ? "border-primary/50" : undefined}
                data-testid={`device-card-${device.id}`}
              >
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center space-x-2 min-w-0">
                      <Icon className="h-4 w-4 shrink-0 text-primary" />
                      {isSelf && isEditingName ? (
                        <div className="flex items-center gap-1">
                          <Input
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            className="h-7 text-xs w-36"
                            maxLength={40}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && draftName.trim()) {
                                onRenameCurrentDevice?.(draftName.trim());
                                setIsEditingName(false);
                              } else if (e.key === "Escape") {
                                setIsEditingName(false);
                              }
                            }}
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            onClick={() => {
                              if (draftName.trim()) {
                                onRenameCurrentDevice?.(draftName.trim());
                              }
                              setIsEditingName(false);
                            }}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            onClick={() => setIsEditingName(false)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-medium truncate">{device.name}</span>
                          {isSelf && onRenameCurrentDevice && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-6 w-6 shrink-0"
                              title="Rename this device"
                              onClick={() => {
                                setDraftName(device.name);
                                setIsEditingName(true);
                              }}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isHost && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1">
                          <Crown className="h-2.5 w-2.5 text-primary" />
                          Host
                        </Badge>
                      )}
                      <Badge variant={p2pBadge.variant} className="text-[10px] px-1.5 py-0">
                        {p2pBadge.label}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      {device.isConnected ? (
                        <Wifi className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <WifiOff className="h-3.5 w-3.5 text-destructive" />
                      )}
                      {device.type.toUpperCase()}
                    </span>
                    <span className="font-mono">{device.latency}ms</span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs text-muted-foreground">Device Volume</label>
                      <span className="text-xs font-mono">
                        {device.isMuted ? "MUTED" : `${device.volume}%`}
                      </span>
                    </div>

                    <div className="flex items-center space-x-2">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => onMuteToggle(device.id)}
                        data-testid={`button-mute-${device.id}`}
                      >
                        {device.isMuted ? (
                          <VolumeX className="h-4 w-4 text-destructive" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </Button>

                      <Slider
                        value={[device.isMuted ? 0 : device.volume]}
                        onValueChange={([value]) => onVolumeChange(device.id, value)}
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
    </div>
  );
}
