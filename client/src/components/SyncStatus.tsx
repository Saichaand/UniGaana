import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock, Wifi, WifiOff } from "lucide-react";

interface SyncStatusProps {
  isActive: boolean;
  clockOffset: number;
  networkLatency: number;
  accuracy: 'high' | 'medium' | 'low' | 'unknown';
}

export default function SyncStatus({ isActive, clockOffset, networkLatency, accuracy }: SyncStatusProps) {
  const getAccuracyColor = (accuracy: string) => {
    switch (accuracy) {
      case 'high': return 'bg-green-500';
      case 'medium': return 'bg-yellow-500';
      case 'low': return 'bg-orange-500';
      default: return 'bg-gray-500';
    }
  };

  const getAccuracyText = (accuracy: string) => {
    switch (accuracy) {
      case 'high': return 'High Precision';
      case 'medium': return 'Medium Precision';
      case 'low': return 'Low Precision';
      default: return 'Synchronizing...';
    }
  };

  return (
    <Card className="bg-card/30 border-border/40">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">Time Sync</span>
          </div>
          {isActive ? (
            <Wifi className="h-4 w-4 text-green-500" data-testid="icon-sync-connected" />
          ) : (
            <WifiOff className="h-4 w-4 text-red-500" data-testid="icon-sync-disconnected" />
          )}
        </div>
        
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Accuracy</span>
            <Badge 
              className={`${getAccuracyColor(accuracy)} text-white text-xs px-2 py-1`}
              data-testid={`badge-accuracy-${accuracy}`}
            >
              {getAccuracyText(accuracy)}
            </Badge>
          </div>
          
          {isActive && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Clock Offset</span>
                <span 
                  className="text-xs font-mono"
                  data-testid="text-clock-offset"
                >
                  {clockOffset >= 0 ? '+' : ''}{clockOffset.toFixed(1)}ms
                </span>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Network Latency</span>
                <span 
                  className="text-xs font-mono"
                  data-testid="text-network-latency"
                >
                  {networkLatency.toFixed(1)}ms
                </span>
              </div>
            </>
          )}
          
          {!isActive && (
            <div className="text-center py-2">
              <span className="text-xs text-muted-foreground">
                Join a room to enable time synchronization
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}