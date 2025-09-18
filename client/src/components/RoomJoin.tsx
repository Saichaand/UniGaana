import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Mic, MicOff, Volume2, Users } from "lucide-react";

interface RoomJoinProps {
  onCreateRoom: (roomName: string) => void;
  onJoinRoom: (roomCode: string) => void;
  isConnected: boolean;
}

export default function RoomJoin({ onCreateRoom, onJoinRoom, isConnected }: RoomJoinProps) {
  const [roomCode, setRoomCode] = useState("");
  const [roomName, setRoomName] = useState("");
  const [activeTab, setActiveTab] = useState<"join" | "create">("join");

  const handleJoinRoom = () => {
    if (roomCode.trim()) {
      onJoinRoom(roomCode.trim().toUpperCase());
      console.log(`Joining room: ${roomCode}`);
    }
  };

  const handleCreateRoom = () => {
    if (roomName.trim()) {
      onCreateRoom(roomName.trim());
      console.log(`Creating room: ${roomName}`);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/20 to-background flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Logo/Header */}
        <div className="text-center space-y-2">
          <div className="flex items-center justify-center space-x-2">
            <Volume2 className="h-8 w-8 text-primary" />
            <h1 className="text-3xl font-mono font-bold tracking-tight">SyncCast</h1>
          </div>
          <p className="text-muted-foreground">Multi-device audio synchronization</p>
        </div>

        {/* Status Badge */}
        <div className="flex justify-center">
          <Badge variant={isConnected ? "default" : "secondary"} className="px-3 py-1">
            {isConnected ? (
              <>
                <Mic className="h-3 w-3 mr-1" />
                Connected
              </>
            ) : (
              <>
                <MicOff className="h-3 w-3 mr-1" />
                Disconnected
              </>
            )}
          </Badge>
        </div>

        {/* Main Card */}
        <Card>
          <CardHeader className="space-y-4">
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
                Create Room
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {activeTab === "join" ? (
              <>
                <div className="space-y-2">
                  <CardTitle className="text-lg">Join Existing Room</CardTitle>
                  <CardDescription>
                    Enter the room code to join a synchronized audio session
                  </CardDescription>
                </div>
                <div className="space-y-3">
                  <Input
                    placeholder="Enter room code (e.g., ABC123)"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    className="text-center font-mono text-lg tracking-widest"
                    maxLength={6}
                    data-testid="input-room-code"
                  />
                  <Button 
                    onClick={handleJoinRoom} 
                    className="w-full"
                    disabled={roomCode.length < 3}
                    data-testid="button-join-room"
                  >
                    Join Room
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <CardTitle className="text-lg">Create New Room</CardTitle>
                  <CardDescription>
                    Start a new synchronized audio session
                  </CardDescription>
                </div>
                <div className="space-y-3">
                  <Input
                    placeholder="Enter room name"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    data-testid="input-room-name"
                  />
                  <Button 
                    onClick={handleCreateRoom} 
                    className="w-full"
                    disabled={roomName.length < 1}
                    data-testid="button-create-room"
                  >
                    Create Room
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Help Text */}
        <div className="text-center text-sm text-muted-foreground space-y-1">
          <p>Sync audio from any app across multiple devices</p>
          <p>Works with Spotify, YouTube, games, and more</p>
        </div>
      </div>
    </div>
  );
}