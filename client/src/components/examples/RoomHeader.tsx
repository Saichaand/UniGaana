import { useState } from 'react';
import RoomHeader from '../RoomHeader';

export default function RoomHeaderExample() {
  const [isDarkMode, setIsDarkMode] = useState(true);

  return (
    <RoomHeader
      roomCode="ABC123"
      roomName="My Audio Session"
      connectedDevices={3}
      isConnected={true}
      syncLatency={12}
      onLeaveRoom={() => console.log('Leave room')}
      onToggleTheme={() => setIsDarkMode(!isDarkMode)}
      onOpenConnectModal={() => console.log('Open connect modal')}
      isDarkMode={isDarkMode}
    />
  );
}