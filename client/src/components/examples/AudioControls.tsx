import { useState } from 'react';
import AudioControls from '../AudioControls';

interface AudioSource {
  name: string;
  type: "system" | "application" | "microphone";
  isActive: boolean;
}

export default function AudioControlsExample() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [masterVolume, setMasterVolume] = useState(75);
  const [currentSource, setCurrentSource] = useState<AudioSource | null>(null);

  // Mock data
  const availableSources: AudioSource[] = [
    { name: "Spotify", type: "application", isActive: true },
    { name: "Chrome Browser", type: "application", isActive: false },
    { name: "System Microphone", type: "microphone", isActive: false },
  ];

  return (
    <AudioControls
      isPlaying={isPlaying}
      isPaused={isPaused}
      masterVolume={masterVolume}
      syncLatency={12}
      connectedDevices={3}
      currentSource={currentSource}
      availableSources={availableSources}
      onPlay={() => {
        setIsPlaying(true);
        setIsPaused(false);
      }}
      onPause={() => {
        setIsPlaying(false);
        setIsPaused(true);
      }}
      onStop={() => {
        setIsPlaying(false);
        setIsPaused(false);
      }}
      onVolumeChange={setMasterVolume}
      onSourceSelect={(source) => setCurrentSource(source)}
      onStartCapture={() => console.log('Starting capture')}
    />
  );
}