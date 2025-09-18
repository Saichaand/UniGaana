import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Radio, Users, Headphones } from "lucide-react";

interface StreamingStatusProps {
  totalPeers: number;
  connectedPeers: number;
  hostDevice: boolean;
  isStreaming: boolean;
}

export default function StreamingStatus({ 
  totalPeers, 
  connectedPeers, 
  hostDevice, 
  isStreaming 
}: StreamingStatusProps) {
  const getConnectionQuality = () => {
    if (totalPeers === 0) return { color: 'bg-gray-500', text: 'No Peers' };
    const ratio = connectedPeers / totalPeers;
    if (ratio >= 0.8) return { color: 'bg-green-500', text: 'Excellent' };
    if (ratio >= 0.6) return { color: 'bg-yellow-500', text: 'Good' };
    return { color: 'bg-red-500', text: 'Poor' };
  };

  const quality = getConnectionQuality();

  return (
    <Card className="bg-card/30 border-border/40">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">Streaming</span>
          </div>
          {isStreaming ? (
            <Headphones className="h-4 w-4 text-green-500" data-testid="icon-streaming-active" />
          ) : (
            <Headphones className="h-4 w-4 text-gray-400" data-testid="icon-streaming-inactive" />
          )}
        </div>
        
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Connection</span>
            <Badge 
              className={`${quality.color} text-white text-xs px-2 py-1`}
              data-testid={`badge-connection-${quality.text.toLowerCase()}`}
            >
              {quality.text}
            </Badge>
          </div>
          
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Connected Peers</span>
            <span 
              className="text-xs font-mono flex items-center gap-1"
              data-testid="text-connected-peers"
            >
              <Users className="h-3 w-3" />
              {connectedPeers}/{totalPeers}
            </span>
          </div>
          
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Role</span>
            <Badge 
              variant={hostDevice ? "default" : "secondary"}
              className="text-xs px-2 py-1"
              data-testid={`badge-role-${hostDevice ? 'host' : 'peer'}`}
            >
              {hostDevice ? "Host" : "Peer"}
            </Badge>
          </div>
          
          {isStreaming && (
            <div className="text-center py-2 border-t border-border/20 mt-3">
              <div className="flex items-center justify-center gap-2">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                <span className="text-xs text-green-600 dark:text-green-400 font-medium">
                  Audio Streaming
                </span>
              </div>
            </div>
          )}
          
          {!isStreaming && totalPeers > 0 && (
            <div className="text-center py-2">
              <span className="text-xs text-muted-foreground">
                Start audio capture to begin streaming
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}