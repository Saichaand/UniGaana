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
  Monitor,
  Sun,
  Moon,
  Volume2,
  Wifi,
  WifiOff 
} from "lucide-react";

interface RoomHeaderProps {
  roomCode: string;
  roomName: string;
  connectedDevices: number;
  isConnected: boolean;
  syncLatency: number;
  onLeaveRoom: () => void;
  onToggleTheme: () => void;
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
  isDarkMode
}: RoomHeaderProps) {
  const [copied, setCopied] = useState(false);

  const copyRoomCode = async () => {
    await navigator.clipboard.writeText(roomCode);
    setCopied(true);
    console.log(`Copied room code: ${roomCode}`);
    setTimeout(() => setCopied(false), 2000);
  };

  const getConnectionStatus = () => {
    if (!isConnected) return { status: "Disconnected", color: "destructive" };
    if (syncLatency <= 15) return { status: "Excellent", color: "default" };
    if (syncLatency <= 30) return { status: "Good", color: "secondary" };
    return { status: "Poor", color: "destructive" };
  };

  const connectionStatus = getConnectionStatus();

  return (
    <Card className="border-b rounded-none">
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          {/* Left side - Room info */}
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2">
              <Volume2 className="h-6 w-6 text-primary" />
              <div>
                <h1 className="font-mono font-bold text-xl">SyncCast</h1>
                <p className="text-sm text-muted-foreground">{roomName}</p>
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
                <Copy className="h-3 w-3 mr-2" />
                {copied ? "Copied!" : roomCode}
              </Button>
            </div>
          </div>

          {/* Right side - Status and controls */}
          <div className="flex items-center space-x-3">
            {/* Connection Status */}
            <div className="hidden sm:flex items-center space-x-2">
              <Badge 
                variant={connectionStatus.color as any}
                className="flex items-center space-x-1"
              >
                {isConnected ? (
                  <Wifi className="h-3 w-3" />
                ) : (
                  <WifiOff className="h-3 w-3" />
                )}
                <span>{connectionStatus.status}</span>
              </Badge>

              <Badge variant="secondary" className="flex items-center space-x-1">
                <Users className="h-3 w-3" />
                <span>{connectedDevices}</span>
              </Badge>

              {isConnected && (
                <Badge variant="outline" className="font-mono text-xs">
                  {syncLatency}ms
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
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={copyRoomCode} className="md:hidden">
                  <Copy className="h-4 w-4 mr-2" />
                  Copy Room Code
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

                <DropdownMenuItem onClick={() => console.log("Room settings")}>
                  <Monitor className="h-4 w-4 mr-2" />
                  Room Settings
                </DropdownMenuItem>

                <DropdownMenuItem 
                  onClick={onLeaveRoom}
                  className="text-destructive focus:text-destructive"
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
              {isConnected ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span>{connectionStatus.status}</span>
            </Badge>

            <Badge variant="secondary" className="flex items-center space-x-1 text-xs">
              <Users className="h-3 w-3" />
              <span>{connectedDevices} device{connectedDevices !== 1 ? 's' : ''}</span>
            </Badge>
          </div>

          {isConnected && (
            <Badge variant="outline" className="font-mono text-xs">
              {syncLatency}ms latency
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}