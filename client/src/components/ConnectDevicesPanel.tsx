import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Check,
  Copy,
  ExternalLink,
  Laptop,
  QrCode,
  Smartphone,
  Wifi,
} from "lucide-react";

interface NetworkInfo {
  port: number;
  localIps: string[];
  lanUrls: string[];
  origin: string;
}

interface ConnectDevicesContentProps {
  roomCode: string;
  roomName: string;
  connectedDevicesCount: number;
}

function buildJoinUrl(baseOrigin: string, roomCode: string): string {
  return `${baseOrigin.replace(/\/$/, "")}/?room=${encodeURIComponent(roomCode)}`;
}

export function ConnectDevicesContent({
  roomCode,
  roomName,
  connectedDevicesCount,
}: ConnectDevicesContentProps) {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [selectedOrigin, setSelectedOrigin] = useState<string>(window.location.origin);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetch("/api/network-info")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (cancelled || !data) return;
        setNetworkInfo(data);

        // If running on localhost and a LAN IP exists, prefer the LAN URL for QR scanning from phones
        const isLocalhost =
          window.location.hostname === "localhost" ||
          window.location.hostname === "127.0.0.1";
        if (isLocalhost && data.lanUrls.length > 0) {
          setSelectedOrigin(data.lanUrls[0]);
        } else {
          setSelectedOrigin(window.location.origin);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const joinUrl = buildJoinUrl(selectedOrigin, roomCode);

  const copyText = async (text: string, type: "code" | "url") => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "code") {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      }
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const openSecondTab = () => {
    window.open(`/?room=${encodeURIComponent(roomCode)}`, "_blank", "noopener,noreferrer");
  };

  const originOptions = Array.from(
    new Set([window.location.origin, ...(networkInfo?.lanUrls || [])]),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[auto,1fr] items-center">
        {/* QR Code */}
        <div className="flex flex-col items-center justify-center p-3 bg-white rounded-xl border shadow-sm mx-auto sm:mx-0">
          <QRCodeSVG value={joinUrl} size={136} level="M" includeMargin={false} />
          <span className="mt-2 text-[11px] font-medium text-zinc-600 flex items-center gap-1">
            <Smartphone className="h-3 w-3" />
            Scan on phone / tablet
          </span>
        </div>

        {/* Room code & link controls */}
        <div className="space-y-3 min-w-0">
          <div>
            <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
              Room Code ({roomName})
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-3 py-2 rounded-lg bg-muted font-mono text-2xl font-bold tracking-[0.25em] text-center select-all">
                {roomCode}
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => copyText(roomCode, "code")}
                title="Copy room code"
                data-testid="button-copy-code-panel"
              >
                {copiedCode ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          {originOptions.length > 1 && (
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <Wifi className="h-3 w-3" />
                <span>Network Address for QR / Invite Link:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {originOptions.map((origin) => {
                  const label = origin.replace(/^https?:\/\//, "");
                  const isSelected = selectedOrigin === origin;
                  return (
                    <Button
                      key={origin}
                      type="button"
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      className="h-7 text-xs font-mono"
                      onClick={() => setSelectedOrigin(origin)}
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs text-muted-foreground">Direct Join Link</div>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md bg-muted px-2.5 py-1.5 text-xs font-mono">
                {joinUrl}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyText(joinUrl, "url")}
                data-testid="button-copy-invite-url"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3.5 w-3.5 mr-1 text-primary" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 mr-1" />
                    Copy Link
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick actions & tips */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="font-mono">
            {connectedDevicesCount} online
          </Badge>
          <span>
            Devices on the same Wi-Fi can scan the QR code or open the link to receive audio.
          </span>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={openSecondTab}
          className="h-7 text-xs"
          data-testid="button-open-test-tab"
        >
          <Laptop className="h-3.5 w-3.5 mr-1.5" />
          Open Tab to Test
          <ExternalLink className="h-3 w-3 ml-1" />
        </Button>
      </div>
    </div>
  );
}

interface ConnectDevicesPanelProps extends ConnectDevicesContentProps {
  modalOpen: boolean;
  onModalOpenChange: (open: boolean) => void;
}

export default function ConnectDevicesPanel({
  roomCode,
  roomName,
  connectedDevicesCount,
  modalOpen,
  onModalOpenChange,
}: ConnectDevicesPanelProps) {
  return (
    <>
      <Card data-testid="card-connect-devices">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <QrCode className="h-4 w-4 text-primary" />
                <span>Connect More Devices</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Pair phones, tablets, laptops, or another browser tab to this room
              </CardDescription>
            </div>
            <Badge variant={connectedDevicesCount > 1 ? "default" : "secondary"}>
              {connectedDevicesCount > 1 ? "Multi-Device Active" : "Waiting for Peers"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <ConnectDevicesContent
            roomCode={roomCode}
            roomName={roomName}
            connectedDevicesCount={connectedDevicesCount}
          />
        </CardContent>
      </Card>

      <Dialog open={modalOpen} onOpenChange={onModalOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              Connect Devices to {roomName}
            </DialogTitle>
            <DialogDescription>
              Scan this QR code or share the room code with other devices on your network.
            </DialogDescription>
          </DialogHeader>
          <ConnectDevicesContent
            roomCode={roomCode}
            roomName={roomName}
            connectedDevicesCount={connectedDevicesCount}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

