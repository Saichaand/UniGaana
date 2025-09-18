import { useEffect, useState } from 'react';
import AudioVisualizer from '../AudioVisualizer';

export default function AudioVisualizerExample() {
  const [mockAnalyser, setMockAnalyser] = useState<AnalyserNode | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    // Create a mock audio context and analyser for demonstration
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      setMockAnalyser(analyser);

      // Simulate audio level changes
      const interval = setInterval(() => {
        setAudioLevel(Math.floor(Math.random() * 100));
      }, 500);

      return () => {
        clearInterval(interval);
        audioContext.close();
      };
    } catch (error) {
      console.error('Failed to create mock audio context:', error);
    }
  }, []);

  return (
    <div className="p-4 space-y-4">
      <AudioVisualizer
        analyserNode={mockAnalyser}
        isActive={isActive}
        audioLevel={audioLevel}
      />
      <button 
        onClick={() => setIsActive(!isActive)}
        className="px-4 py-2 bg-primary text-primary-foreground rounded"
      >
        {isActive ? 'Stop' : 'Start'} Audio
      </button>
    </div>
  );
}