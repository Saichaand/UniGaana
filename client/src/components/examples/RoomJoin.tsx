import RoomJoin from '../RoomJoin';

export default function RoomJoinExample() {
  return (
    <RoomJoin
      onCreateRoom={(roomName) => console.log('Create room:', roomName)}
      onJoinRoom={(roomCode) => console.log('Join room:', roomCode)}
      isConnected={false}
    />
  );
}