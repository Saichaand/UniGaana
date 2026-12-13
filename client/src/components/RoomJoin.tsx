import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import type { DeviceType } from "@shared/schema";
import {
  Volume2,
  Users,
  Wifi,
  WifiOff,
  Laptop,
  Smartphone,
  Tablet,
  Monitor,
  RefreshCw,
  Radio,
  ArrowRight,
  Plus,
} from "lucide-react";

interface ActiveRoomSummary {
  code: string;
  name: string;
  deviceCount: number;
  connectedDevices: number;
  isStreaming: boolean;
  sourceName: string | null;
}

interface RoomJoinProps {
  onCreateRoom: (roomName: string, device: { name: string; type: DeviceType }) => void;
  onJoinRoom: (roomCode: string, device: { name: string; type: DeviceType }) => void;
  onRetryConnection?: () => void;
  isConnected: boolean;
  initialRoomCode?: string;
}

function detectDefaultDevice(): { name: string; type: DeviceType } {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua)) {
    return { name: /iPad/i.test(ua) ? "iPad" : "Tablet", type: "tablet" };
  }
  if (/iPhone/i.test(ua)) {
    return { name: "iPhone", type: "mobile" };
  }
  if (/Android/i.test(ua)) {
    return { name: "Android Device", type: "mobile" };
  }
  if (/SmartTV|TV|Web0S|Tizen/i.test(ua)) {
    return { name: "Smart TV", type: "tv" };
  }
  if (/Mac/i.test(ua)) {
    return { name: "MacBook / Mac", type: "desktop" };
  }
  if (/Windows/i.test(ua)) {
    return { name: "Windows PC", type: "desktop" };
  }
  if (/Linux/i.test(ua)) {
    return { name: "Linux Desktop", type: "desktop" };
  }
  return { name: "My Device", type: "desktop" };
}

const deviceTypeOptions: { value: DeviceType; label: string; icon: typeof Laptop }[] = [
  { value: "desktop", label: "Desktop", icon: Laptop },
  { value: "mobile", label: "Mobile", icon: Smartphone },
  { value: "tablet", label: "Tablet", icon: Tablet },
  { value: "tv", label: "TV", icon: Monitor },
];

export default function RoomJoin({
  onCreateRoom,
  onJoinRoom,
  onRetryConnection,
  isConnected,
  initialRoomCode = "",
}: RoomJoinProps) {
  const detected = detectDefaultDevice();

  const [deviceName, setDeviceName] = useState<string>(() => {
    return localStorage.getItem("synccast-device-name") || detected.name;
  });
  const [deviceType, setDeviceType] = useState<DeviceType>(() => {
    const saved = localStorage.getItem("synccast-device-type") as DeviceType | null;
    return saved || detected.type;
  });

  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase().slice(0, 6));
  const [roomName, setRoomName] = useState("Living Room Sync");
  const [activeTab, setActiveTab] = useState<"join" | "create">(
    initialRoomCode ? "join" : "join",
  );
  const [activeRooms, setActiveRooms] = useState<ActiveRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(initialRoomCode.toUpperCase().slice(0, 6));
      setActiveTab("join");
    }
  }, [initialRoomCode]);

  const fetchActiveRooms = async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch("/api/rooms");
      if (res.ok) {
        const data = await res.json();
        setActiveRooms(data.rooms || []);
      }
    } catch {
      // Ignore transient fetch errors
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    fetchActiveRooms();
    const interval = setInterval(fetchActiveRooms, 5000);
    return () => clearInterval(interval);
  }, []);

  const persistDeviceIdentity = (name: string, type: DeviceType) => {
    localStorage.setItem("synccast-device-name", name);
    localStorage.setItem("synccast-device-type", type);
  };

  const getCleanDevice = () => {
    const cleanName = deviceName.trim() || detected.name;
    persistDeviceIdentity(cleanName, deviceType);
    return { name: cleanName, type: deviceType };
  };

  const handleJoinRoom = (codeOverride?: string) => {
    const targetCode = (codeOverride ?? roomCode).trim().toUpperCase();
    if (targetCode.length === 6) {
      onJoinRoom(targetCode, getCleanDevice());
    }
  };

  const handleCreateRoom = () => {
    if (roomName.trim()) {
      onCreateRoom(roomName.trim(), getCleanDevice());
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/15 via-background to-background flex items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-6">
        {/* Logo/Header */}
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center space-x-2">
            <Volume2 className="h-8 w-8 text-primary" />
            <h1 className="text-3xl font-mono font-bold tracking-tight">SyncCast</h1>
          </div>
          <p className="text-muted-foreground">
            Multi-device real-time audio synchronization
          </p>
        </div>

        {/* Status Badge */}
        <div className="flex items-center justify-center gap-2">
          <Badge variant={isConnected ? "default" : "destructive"} className="px-3 py-1">
            {isConnected ? (
              <>
                <Wifi className="h-3 w-3 mr-1.5" />
                Server Connected
              </>
            ) : (
              <>
                <WifiOff className="h-3 w-3 mr-1.5" />
                Connecting to Server...
              </>
            )}
          </Badge>
          {!isConnected && onRetryConnection && (
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onRetryConnection}>
              <RefreshCw className="h-3 w-3 mr-1" />
              Retry
            </Button>
          )}
        </div>

        {/* Main Card */}
        <Card>
          <CardHeader className="space-y-4">
            {/* Device Identity Section */}
            <div className="space-y-3 p-3.5 rounded-lg bg-muted/40 border">
              <div className="flex items-center justify-between">
                <Label htmlFor="device-name-input" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  This Device
                </Label>
                <span className="text-xs text-muted-foreground">Visible to other peers</span>
              </div>
              <Input
                id="device-name-input"
                placeholder="Device name (e.g., Living Room Laptop)"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                maxLength={40}
                data-testid="input-device-name"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {deviceTypeOptions.map(({ value, label, icon: Icon }) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={deviceType === value ? "default" : "outline"}
                    className="h-8 text-xs px-2"
                    onClick={() => setDeviceType(value)}
                    data-testid={`button-device-type-${value}`}
                  >
                    <Icon className="h-3.5 w-3.5 mr-1 shrink-0" />
                    <span className="truncate">{label}</span>
                  </Button>
                ))}
              </div>
            </div>

            {/* Tab Selector */}
            <div className="flex space-x-1 bg-muted p-1 rounded-lg">
              <Button
                variant={activeTab === "join" ? "default" : "ghost"}
                size="sm"
                className="flex-1"
                onClick={() => setActiveTab("join")}
                data-testid="tab-join"
              >
                <Users className="h-4 w-4 mr-2" />
                Join Room
              </Button>
              <Button
                variant={activeTab === "create" ? "default" : "ghost"}
                size="sm"
                className="flex-1"
                onClick={() => setActiveTab("create")}
                data-testid="tab-create"
              >
                <Plus className="h-4 w-4 mr-2" />
                Create Room
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {activeTab === "join" ? (
              <>
                <div className="space-y-1">
                  <CardTitle className="text-lg">Join Existing Room</CardTitle>
                  <CardDescription>
                    Enter the 6-character code from the host device
                  </CardDescription>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleJoinRoom();
                  }}
                  className="space-y-3"
                >
                  <Input
                    placeholder="ABC123"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    className="text-center font-mono text-xl tracking-[0.3em] uppercase"
                    maxLength={6}
                    data-testid="input-room-code"
                  />
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={!isConnected || roomCode.trim().length !== 6}
                    data-testid="button-join-room"
                  >
                    Join Room
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                </form>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <CardTitle className="text-lg">Create New Room</CardTitle>
                  <CardDescription>
                    Start a synchronized audio session and invite other devices
                  </CardDescription>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateRoom();
                  }}
                  className="space-y-3"
                >
                  <Input
                    placeholder="Enter room name (e.g., Party Speakers)"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={50}
                    data-testid="input-room-name"
                  />
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={!isConnected || roomName.trim().length < 1}
                    data-testid="button-create-room"
                  >
                    Create Room & Get Invite Code
                  </Button>
                </form>
              </>
            )}
          </CardContent>
        </Card>

        {/* Active Rooms Discovery */}
        <Card>
          <CardHeader className="py-3 px-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Active Rooms on Server
                </CardTitle>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={fetchActiveRooms}
                disabled={loadingRooms}
                title="Refresh rooms"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-0 px-4 pb-4">
            {activeRooms.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-3">
                No active rooms yet. Create one above to start connecting devices.
              </p>
            ) : (
              <div className="space-y-2">
                {activeRooms.map((room) => (
                  <div
                    key={room.code}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors"
                    data-testid={`active-room-${room.code}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm truncate">{room.name}</span>
                        <Badge variant="outline" className="font-mono text-xs">
                          {room.code}
                        </Badge>
                        {room.isStreaming && (
                          <Badge className="text-[10px] px-1.5 py-0">Live</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {room.connectedDevices} device{room.connectedDevices !== 1 ? "s" : ""} connected
                        {room.sourceName ? ` · ${room.sourceName}` : ""}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!isConnected}
                      onClick={() => handleJoinRoom(room.code)}
                      data-testid={`button-quick-join-${room.code}`}
                    >
                      Join
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
