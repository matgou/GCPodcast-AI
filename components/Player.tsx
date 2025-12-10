import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Play, Pause, RotateCcw, Volume2, VolumeX, Download, Disc } from 'lucide-react';

interface PlayerProps {
  audioBuffer: AudioBuffer | null;
  onDownload?: () => void;
  coverImage?: string | null;
}

export const Player: React.FC<PlayerProps> = ({ audioBuffer, onDownload, coverImage }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const startTimeRef = useRef<number>(0);
  const pauseTimeRef = useRef<number>(0);
  const animationFrameRef = useRef<number>(0);

  // Initialize Audio Context
  useEffect(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return () => {
      if (audioContextRef.current?.state !== 'closed') {
        audioContextRef.current?.close();
      }
    };
  }, []);

  useEffect(() => {
    if (audioBuffer) {
      setDuration(audioBuffer.duration);
      setProgress(0);
      setCurrentTime(0);
      pauseTimeRef.current = 0;
      setIsPlaying(false);
      if (sourceNodeRef.current) {
        sourceNodeRef.current.stop();
        sourceNodeRef.current = null;
      }
    }
  }, [audioBuffer]);

  const updateProgress = useCallback(() => {
    if (!audioContextRef.current || !isPlaying) return;

    const elapsed = audioContextRef.current.currentTime - startTimeRef.current;
    
    if (elapsed >= duration) {
      setIsPlaying(false);
      setProgress(100);
      setCurrentTime(duration);
      pauseTimeRef.current = 0; // Reset
      return;
    }

    setCurrentTime(elapsed);
    setProgress((elapsed / duration) * 100);
    animationFrameRef.current = requestAnimationFrame(updateProgress);
  }, [duration, isPlaying]);

  useEffect(() => {
    if (isPlaying) {
      animationFrameRef.current = requestAnimationFrame(updateProgress);
    } else {
      cancelAnimationFrame(animationFrameRef.current);
    }
    return () => cancelAnimationFrame(animationFrameRef.current);
  }, [isPlaying, updateProgress]);

  const play = async () => {
    if (!audioBuffer || !audioContextRef.current) return;

    if (audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
    }

    const source = audioContextRef.current.createBufferSource();
    source.buffer = audioBuffer;
    
    const gainNode = audioContextRef.current.createGain();
    gainNode.gain.value = isMuted ? 0 : 1;
    
    source.connect(gainNode);
    gainNode.connect(audioContextRef.current.destination);

    // Start from saved pause time
    const offset = pauseTimeRef.current;
    source.start(0, offset);
    
    // Sync start time
    startTimeRef.current = audioContextRef.current.currentTime - offset;

    sourceNodeRef.current = source;
    gainNodeRef.current = gainNode;
    setIsPlaying(true);

    source.onended = () => {
        // Handled by updateProgress mostly, but safe backup
    };
  };

  const pause = () => {
    if (sourceNodeRef.current && audioContextRef.current) {
      sourceNodeRef.current.stop();
      sourceNodeRef.current = null;
      // Calculate where we paused
      pauseTimeRef.current = audioContextRef.current.currentTime - startTimeRef.current;
      setIsPlaying(false);
    }
  };

  const togglePlay = () => {
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  };

  const restart = () => {
    pause();
    pauseTimeRef.current = 0;
    setProgress(0);
    setCurrentTime(0);
    play();
  };

  const toggleMute = () => {
    if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = isMuted ? 1 : 0;
    }
    setIsMuted(!isMuted);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Generate bars for visualizer (fake static or dynamic could be done, doing static CSS bars for simplicity/perf)
  const renderVisualizer = () => {
    return (
      <div className="flex items-center justify-center gap-[2px] h-12 w-full overflow-hidden opacity-80">
        {Array.from({ length: 40 }).map((_, i) => {
            const height = isPlaying ? Math.max(20, Math.random() * 100) + '%' : '30%';
            return (
                <div 
                    key={i} 
                    className="w-1.5 bg-blue-500 rounded-full transition-all duration-150 ease-in-out"
                    style={{ height }}
                />
            )
        })}
      </div>
    );
  };

  if (!audioBuffer) return null;

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 shadow-2xl w-full max-w-2xl mx-auto flex flex-col md:flex-row gap-6 items-center">
       
       {/* Cover Art */}
       <div className="shrink-0">
          {coverImage ? (
            <div className="w-32 h-32 md:w-40 md:h-40 rounded-xl overflow-hidden border border-slate-600 shadow-lg relative group">
                <img src={coverImage} alt="Podcast Cover" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors" />
            </div>
          ) : (
             <div className="w-32 h-32 md:w-40 md:h-40 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center">
                <Disc className={`w-12 h-12 text-slate-600 ${isPlaying ? 'animate-spin-slow' : ''}`} />
             </div>
          )}
       </div>

      <div className="space-y-4 w-full">
        {renderVisualizer()}
        
        {/* Progress Bar */}
        <div className="w-full bg-slate-700 rounded-full h-1.5 cursor-pointer relative">
          <div 
            className="bg-blue-500 h-1.5 rounded-full absolute top-0 left-0 transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
        
        <div className="flex justify-between text-xs text-slate-400 font-mono">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between">
            <button 
                onClick={toggleMute}
                className="p-2 text-slate-400 hover:text-white transition-colors"
            >
                {isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>

            <div className="flex items-center gap-6">
                <button 
                    onClick={restart}
                    className="p-2 text-slate-400 hover:text-white transition-colors"
                    title="Recommencer"
                >
                    <RotateCcw size={20} />
                </button>
                
                <button 
                    onClick={togglePlay}
                    className="w-16 h-16 flex items-center justify-center bg-blue-600 hover:bg-blue-500 text-white rounded-full shadow-lg shadow-blue-500/20 transition-all transform hover:scale-105"
                >
                    {isPlaying ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" className="ml-1" />}
                </button>
            </div>

            <button 
                onClick={onDownload}
                className="p-2 text-slate-400 hover:text-blue-400 transition-colors"
                title="Télécharger en MP3"
            >
                <Download size={20} />
            </button>
        </div>
      </div>
    </div>
  );
};