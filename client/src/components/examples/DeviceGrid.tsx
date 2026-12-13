import { useState } from 'react';
import DeviceGrid, { Device } from '../DeviceGrid';

export default function DeviceGridExample() {
  const [devices, setDevices] = useState<Device[]>([
    {
      id: "device1",
      name: "MacBook Pro",
      type: "desktop",
      position: { x: 20, y: 30 },
      volume: 75,
      isMuted: false,
      isConnected: true,
      latency: 12
    },
    {
      id: "device2", 
      name: "iPhone 15",
      type: "mobile",
      position: { x: 80, y: 70 },
      volume: 60,
      isMuted: false,
      isConnected: true,
      latency: 18
    },
    {
      id: "device3",
      name: "iPad Air",
      type: "tablet", 
      position: { x: 50, y: 20 },
      volume: 0,
      isMuted: true,
      isConnected: false,
      latency: 25
    }
  ]);

  const handleDeviceMove = (deviceId: string, position: { x: number; y: number }) => {
    setDevices(prev => prev.map(device => 
      device.id === deviceId ? { ...device, position } : device
    ));
  };

  const handleVolumeChange = (deviceId: string, volume: number) => {
    setDevices(prev => prev.map(device => 
      device.id === deviceId ? { ...device, volume } : device
    ));
  };

  const handleMuteToggle = (deviceId: string) => {
    setDevices(prev => prev.map(device => 
      device.id === deviceId ? { ...device, isMuted: !device.isMuted } : device
    ));
  };

  return (
    <DeviceGrid
      devices={devices}
      currentDeviceId="device1"
      hostDeviceId="device1"
      peerStates={{ device2: "connected", device3: "disconnected" }}
      onDeviceMove={handleDeviceMove}
      onVolumeChange={handleVolumeChange}
      onMuteToggle={handleMuteToggle}
    />
  );
}