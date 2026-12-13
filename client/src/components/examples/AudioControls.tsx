import { useState } from "react";
import type { AudioSource } from "@shared/schema";
import AudioControls from "../AudioControls";

export default function AudioControlsExample() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [masterVolume, setMasterVolume] = useState(75);
  const [currentSource, setCurrentSource] = useState<AudioSource | null>(null);

  return (
    <AudioControls
      isPlaying={isPlaying}
      isPaused={isPaused}
      isCapturing={isCapturing}
      masterVolume={masterVolume}
      syncLatency={12}
      connectedDevices={3}
      currentSource={currentSource}
      audioOutputSuspended={false}
      receivingRemoteAudio={false}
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
        setIsCapturing(false);
      }}
      onVolumeChange={setMasterVolume}
      onStartSystemCapture={() => {
        setIsCapturing(true);
        setCurrentSource({ name: "System Audio", type: "system", isActive: true });
      }}
      onStartMicCapture={() => {
        setIsCapturing(true);
        setCurrentSource({ name: "Microphone", type: "microphone", isActive: true });
      }}
      onStartFileCapture={(file) => {
        setIsCapturing(true);
        setCurrentSource({ name: file.name, type: "file", isActive: true });
      }}
      onStartTestTone={() => {
        setIsCapturing(true);
        setCurrentSource({ name: "Sync Test Beat", type: "tone", isActive: true });
      }}
      onStopCapture={() => {
        setIsCapturing(false);
        setCurrentSource(null);
      }}
      onEnableAudioOutput={() => {}}
    />
  );
}
