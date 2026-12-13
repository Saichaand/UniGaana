import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Copy,
  Users,
  Settings,
  LogOut,
  QrCode,
  Sun,
  Moon,
  Volume2,
  Wifi,
  WifiOff,
  Check,
} from "lucide-react";

interface RoomHeaderProps {
  roomCode: string;
  roomName: string;
  connectedDevices: number;
  isConnected: boolean;
  syncLatency: number;
  onLeaveRoom: () => void;
  onToggleTheme: () => void;
  onOpenConnectModal: () => void;
  isDarkMode: boolean;
}

export default function RoomHeader({
  roomCode,
  roomName,
  connectedDevices,
  isConnected,
  syncLatency,
  onLeaveRoom,
  onToggleTheme,
  onOpenConnectModal,
  isDarkMode,
}: RoomHeaderProps) {
  const [copied, setCopied] = useState(false);

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const getConnectionStatus = () => {
    if (!isConnected) return { status: "Disconnected", color: "destructive" };
    if (syncLatency <= 15) return { status: "Excellent", color: "default" };
    if (syncLatency <= 45) return { status: "Good", color: "secondary" };
    return { status: "High Latency", color: "destructive" };
  };

  const connectionStatus = getConnectionStatus();

  return (
    <Card className="border-b rounded-none sticky top-0 z-30 bg-card/95 backdrop-blur">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-3">
          {/* Left side - Room info */}
          <div className="flex items-center space-x-3 min-w-0">
            <div className="flex items-center space-x-2 min-w-0">
              <Volume2 className="h-6 w-6 text-primary shrink-0" />
              <div className="min-w-0">
                <h1 className="font-mono font-bold text-xl leading-tight">SyncCast</h1>
                <p className="text-xs text-muted-foreground truncate">{roomName}</p>
              </div>
            </div>

            <div className="hidden md:flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={copyRoomCode}
                className="font-mono"
                data-testid="button-copy-room-code"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 mr-1.5 text-primary" />
                ) : (
                  <Copy className="h-3.5 w-3.5 mr-1.5" />
                )}
                {copied ? "Copied!" : roomCode}
              </Button>
            </div>
          </div>

          {/* Right side - Status and controls */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            <Button
              size="sm"
              onClick={onOpenConnectModal}
              data-testid="button-invite-devices"
            >
              <QrCode className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Connect Devices</span>
            </Button>

            {/* Connection Status */}
            <div className="hidden sm:flex items-center space-x-2">
              <Badge
                variant={connectionStatus.color as any}
                className="flex items-center space-x-1"
              >
                {isConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                <span>{connectionStatus.status}</span>
              </Badge>

              <Badge variant="secondary" className="flex items-center space-x-1">
                <Users className="h-3 w-3" />
                <span>{connectedDevices}</span>
              </Badge>

              {isConnected && (
                <Badge variant="outline" className="font-mono text-xs">
                  {Math.round(syncLatency)}ms
                </Badge>
              )}
            </div>

            {/* Settings Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" data-testid="button-settings">
                  <Settings className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={copyRoomCode} className="md:hidden">
                  <Copy className="h-4 w-4 mr-2" />
                  Copy Room Code ({roomCode})
                </DropdownMenuItem>

                <DropdownMenuItem onClick={onOpenConnectModal}>
                  <QrCode className="h-4 w-4 mr-2" />
                  Connect / Invite Devices
                </DropdownMenuItem>

                <DropdownMenuItem onClick={onToggleTheme}>
                  {isDarkMode ? (
                    <>
                      <Sun className="h-4 w-4 mr-2" />
                      Light Mode
                    </>
                  ) : (
                    <>
                      <Moon className="h-4 w-4 mr-2" />
                      Dark Mode
                    </>
                  )}
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={onLeaveRoom}
                  className="text-destructive focus:text-destructive"
                  data-testid="menu-leave-room"
                >
                  <LogOut className="h-4 w-4 mr-2" />
                  Leave Room
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Mobile status row */}
        <div className="flex sm:hidden items-center justify-between mt-3 pt-3 border-t">
          <div className="flex items-center space-x-2">
            <Badge
              variant={connectionStatus.color as any}
              className="flex items-center space-x-1 text-xs"
            >
              {isConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              <span>{connectionStatus.status}</span>
            </Badge>

            <Badge variant="secondary" className="flex items-center space-x-1 text-xs">
              <Users className="h-3 w-3" />
              <span>
                {connectedDevices} device{connectedDevices !== 1 ? "s" : ""}
              </span>
            </Badge>
          </div>

          {isConnected && (
            <Badge variant="outline" className="font-mono text-xs">
              {Math.round(syncLatency)}ms
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
