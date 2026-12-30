import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ChevronFirst, Pause, Play, Repeat, StepBack, StepForward } from 'lucide-react';
import type { FrameRange } from '../preview/animation';

interface Cursor {
  frame: number;
  playing: boolean;
}

export type PlaybackMemory = RefObject<{
  model?: Cursor;
  recording?: Cursor;
  speed?: number;
  loop?: boolean;
}>;

type Props = FrameRange & {
  memory: PlaybackMemory;
  seek?: (frame: number) => void;
  video?: HTMLVideoElement;
  start?: number;
};

const buttonStyle = 'rounded-lg p-2 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-35';

/** Display frames are 1-based. All sampling and the optional video offset are zero-based. */
export function PlaybackBar({ frames, fps, seek, video, start = 0, memory }: Props) {
  const mode = video ? 'recording' : 'model';
  const [initial] = useState(() => memory.current[mode]);
  const [playing, setPlaying] = useState(initial?.playing ?? true);
  const [speed, setSpeed] = useState(() => memory.current.speed ?? 1);
  const [loop, setLoop] = useState(() => memory.current.loop ?? true);
  const [frame, setFrame] = useState(initial?.frame ?? 0);
  const current = useRef(frame);
  const resume = useRef<boolean | null>(null);
  const last = frames - 1;

  const jump = useCallback((index: number) => {
    const i = Math.max(0, Math.min(index, last));
    current.current = i;
    setFrame(i);
    // Seek inside the frame to avoid decoding the previous one at a rounded boundary.
    if (video) video.currentTime = (start + i + 0.1) / fps;
    else seek?.(i);
  }, [last, start, fps, video, seek]);

  useLayoutEffect(() => { jump(initial?.frame ?? 0); }, [jump, initial]);

  useEffect(() => {
    memory.current[mode] = { frame, playing };
    memory.current.speed = speed;
    memory.current.loop = loop;
  }, [memory, mode, frame, playing, speed, loop]);

  useEffect(() => {
    if (!playing) return;
    const base = current.current;
    const since = performance.now();
    let raf = 0;
    let active = true;
    const playVideo = () => {
      if (!video) return;
      video.playbackRate = speed;
      video.play().catch(() => { if (active) setPlaying(false); });
    };
    playVideo();
    const tick = (now: number) => {
      if (video?.seeking) {
        raf = requestAnimationFrame(tick);
        return;
      }
      let i = video
        ? Math.max(0, Math.floor(video.currentTime * fps) - start)
        : base + Math.floor(Math.max(0, now - since) * fps * speed / 1000);
      if (i >= frames || video?.ended) {
        if (!loop) {
          video?.pause();
          jump(last);
          setPlaying(false);
          return;
        }
        if (video) {
          jump(0);
          if (video.paused) playVideo();
          i = 0;
        } else i %= frames;
      }
      if (i !== current.current) {
        current.current = i;
        setFrame(i);
        if (!video) seek?.(i);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      video?.pause();
    };
  }, [playing, loop, speed, last, frames, fps, jump, video, start, seek]);

  const toggle = useCallback(() => {
    if (!playing && current.current === last) jump(0);
    setPlaying(!playing);
  }, [playing, last, jump]);

  const stopAt = useCallback((i: number) => {
    setPlaying(false);
    video?.pause();
    jump(i);
  }, [jump, video]);

  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, select, textarea, [contenteditable="true"]')) return;
      if (e.code === 'Space' && !target.closest('button')) toggle();
      else if (e.key === 'ArrowLeft') stopAt(current.current - 1);
      else if (e.key === 'ArrowRight') stopAt(current.current + 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [stopAt, toggle]);

  const finishDrag = () => {
    if (resume.current) setPlaying(true);
    resume.current = null;
  };

  return (
    <div className="shrink-0 border-t border-slate-800 bg-slate-950/70 px-4 pt-2.5 pb-3">
      <div className="flex items-center gap-3 text-[13px] text-slate-400 tabular-nums">
        <span className="font-mono text-brand-200">{(frame / fps).toFixed(3)}s</span>
        <input
          aria-label="帧进度"
          aria-valuetext={`第 ${frame + 1} 帧，共 ${frames} 帧`}
          type="range" min={1} max={frames} step={1} value={frame + 1}
          className="h-6 min-w-0 flex-1 cursor-pointer touch-none"
          onKeyDown={(e) => {
            if (e.code === 'Space') {
              e.preventDefault();
              toggle();
            }
          }}
          onPointerDown={(e) => {
            resume.current = playing;
            e.currentTarget.setPointerCapture(e.pointerId);
            setPlaying(false);
            video?.pause();
          }}
          onChange={(e) => stopAt(e.currentTarget.valueAsNumber - 1)}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
        />
        <span className="whitespace-nowrap"><b className="font-medium text-slate-100">{frame + 1}</b> / {frames} 帧</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        <button type="button" title="回到首帧" className={buttonStyle} onClick={() => stopAt(0)}>
          <ChevronFirst size={16} />
        </button>
        <button type="button" title="上一帧" disabled={!frame} className={buttonStyle} onClick={() => stopAt(frame - 1)}>
          <StepBack size={16} />
        </button>
        <button type="button" title={playing ? '暂停' : '播放'} onClick={toggle}
          className="mx-1 rounded-full bg-brand-600 p-2.5 text-white hover:bg-brand-500">
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <button type="button" title="下一帧" disabled={frame === last} className={buttonStyle} onClick={() => stopAt(frame + 1)}>
          <StepForward size={16} />
        </button>
        <button type="button" title="循环播放" aria-pressed={loop} onClick={() => setLoop(!loop)}
          className={`${buttonStyle} aria-pressed:bg-brand-500/20 aria-pressed:text-brand-200`}>
          <Repeat size={16} />
        </button>
        <span className="mr-1 ml-auto font-mono text-[13px] text-slate-400">{fps} fps</span>
        <select aria-label="播放速度" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}
          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs tabular-nums">
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4].map((value) =>
            <option key={value} value={value}>{value}×</option>
          )}
        </select>
      </div>
    </div>
  );
}
