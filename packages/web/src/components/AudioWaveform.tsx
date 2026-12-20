import { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, Repeat, Volume2 } from 'lucide-react';

interface AudioWaveformProps {
  url: string;
  title: string;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function AudioWaveform({ url, title }: AudioWaveformProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);

  useEffect(() => {
    let cancelled = false;
    const ac = new AudioContext();
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((buf) => ac.decodeAudioData(buf))
      .then((decoded) => {
        if (cancelled) return;
        const ch = decoded.getChannelData(0);
        const bars = 96;
        const block = Math.max(1, Math.floor(ch.length / bars));
        const arr: number[] = [];
        for (let i = 0; i < bars; i++) {
          let max = 0;
          const start = i * block;
          for (let j = 0; j < block; j++) {
            const v = Math.abs(ch[start + j] || 0);
            if (v > max) max = v;
          }
          arr.push(max);
        }
        setPeaks(arr);
      })
      .catch(() => {
        if (!cancelled) setPeaks(Array.from({ length: 64 }, (_, i) => 0.25 + 0.5 * Math.abs(Math.sin(i * 0.4))));
      })
      .finally(() => {
        ac.close().catch(() => {});
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || peaks.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const progress = duration > 0 ? currentTime / duration : 0;
    const barW = w / peaks.length;

    peaks.forEach((p, idx) => {
      const barH = Math.max(6, p * (h - 20));
      const x = idx * barW + 1;
      const y = (h - barH) / 2;
      const played = idx / peaks.length <= progress;
      ctx.fillStyle = played ? '#818cf8' : '#334155';
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(2, barW - 2.5), barH, 2);
      ctx.fill();
    });
  }, [peaks, currentTime, duration]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = audioRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas || !duration) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
  };

  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-slate-950 p-8">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
            <Music className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-medium text-slate-100">{title}</div>
            <div className="text-xs text-slate-400">
              {formatSec(currentTime)} / {formatSec(duration)}
            </div>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={120}
          onClick={handleSeek}
          className="mb-5 h-28 w-full cursor-pointer rounded-xl bg-slate-950/90 p-2"
        />

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={togglePlay}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-500"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 pl-0.5" />}
            </button>
            <button
              onClick={() => setLoop((v) => !v)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs transition ${
                loop ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              循环
            </button>
          </div>

          <div className="flex items-center gap-2 text-slate-400">
            <Volume2 className="h-4 w-4" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (audioRef.current) audioRef.current.volume = v;
              }}
              className="w-24 accent-indigo-500"
            />
          </div>
        </div>

        <audio
          ref={audioRef}
          src={url}
          loop={loop}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
      </div>
    </div>
  );
}
