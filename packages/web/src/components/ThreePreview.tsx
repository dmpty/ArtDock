import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Eye, Film, Grid3X3, Layers, Link2, Loader2, RotateCcw, SlidersHorizontal, Sun } from 'lucide-react';
import {
  SUPPORTED_3D_EXTS, isPreviewModel, validScene, type AssetSummary, type PreviewScene, type Recording,
} from '@artdock/shared';
import { api, assetFileUrl } from '../api/client';
import { resolveScene } from '../preview/scene';
import { createStage, type StageInfo, type StageOptions } from '../preview/stage';
import { PlaybackBar, type PlaybackMemory } from './PlaybackBar';
import { PreviewSettings } from './PreviewSettings';

interface Props {
  asset: AssetSummary;
  assets: AssetSummary[];
  recording: boolean;
  onRecordingChange: (enabled: boolean) => void;
  onUpdated: () => void;
}

const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white aria-pressed:bg-brand-500/20 aria-pressed:text-brand-200';
const panel = 'flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-slate-300';

function RecordingPane({ clip, video, memory }: { clip: Recording; video?: AssetSummary; memory: PlaybackMemory }) {
  const [player, setPlayer] = useState<HTMLVideoElement | null>(null);
  const [error, setError] = useState('');
  const start = clip.startFrame - 1;
  const total = player ? Math.round(player.duration * clip.fps) : 0;
  const end = clip.endFrame ?? total;
  if (!video || video.majorCategory !== 'video' || video.fileExists === false) {
    return <p className={panel}>关联录像不可用，请在「组合设置」中重新选择。</p>;
  }
  if (error || (player && (end > total || !Number.isFinite(total)))) {
    return <p className={panel}>{error || '录像帧区间超出片长，请核对录像帧率和范围。'}</p>;
  }
  return (
    <>
      <div className="relative min-h-0 flex-1 bg-black">
        <video muted playsInline className="h-full w-full object-contain"
          src={assetFileUrl(video.id)}
          onLoadedMetadata={(event) => setPlayer(event.currentTarget)}
          onError={() => setError('当前浏览器无法播放这份录像，请检查编码或文件状态。')}
        />
        {!player && <div className={`absolute inset-0 ${panel}`}><Loader2 className="animate-spin" />正在加载录像…</div>}
      </div>
      {player && (
        <>
          <div className="flex items-center justify-between gap-2 px-4 pt-2 pb-1 text-[12px] text-slate-400">
            <span className="truncate" title={video.originalFilename}>{video.displayName}</span>
            <span className="shrink-0 font-mono">原片 {clip.startFrame}–{end} 帧</span>
          </div>
          <PlaybackBar memory={memory} video={player} fps={clip.fps} start={start} frames={end - start} />
        </>
      )}
    </>
  );
}

interface ModelPaneProps {
  memory: PlaybackMemory;
  assets: AssetSummary[];
  scene: PreviewScene;
  notice?: string;
  onReady: (clips: string[][]) => void;
  onClip: (layer: number, index: number) => void;
}

function ModelPane({ memory, assets, scene, notice, onReady, onClip }: ModelPaneProps) {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<ReturnType<typeof createStage> | null>(null);
  const [info, setInfo] = useState<StageInfo | null>(null);
  const [error, setError] = useState('');
  const [options, setOptions] = useState<StageOptions>({ wireframe: false, grid: true, bright: false, lightBackground: false });
  const seek = useCallback((frame: number) => viewer.current?.seek(frame), []);

  useEffect(() => {
    if (!container.current) return;
    setInfo(null);
    setError('');
    let stage: ReturnType<typeof createStage>;
    try {
      stage = createStage(container.current);
    } catch {
      setError('当前浏览器未能启动 WebGL。请检查硬件加速，或切换到已有的实机录像。');
      return;
    }
    viewer.current = stage;
    stage.load(scene, assets).then((result) => {
      if (viewer.current !== stage) return;
      setInfo(result);
      onReady(result.clips);
    }).catch((err: Error) => {
      if (viewer.current === stage) setError(err.message || '模型加载失败');
    });
    return () => {
      viewer.current = null;
      stage.dispose();
    };
  }, [scene, assets, onReady]);

  useEffect(() => { viewer.current?.setOptions(options); }, [options, info]);
  const toggle = (key: keyof StageOptions) => setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  const warnings = [notice, ...(info?.warnings ?? [])].filter(Boolean);

  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[#100e1c]">
        <div ref={container} className="h-full w-full" />
        {!info ? (
          <div className={`absolute inset-0 bg-slate-950/80 ${panel}`}>
            {error ? <><Box size={32} /><span role="alert">{error}</span></> : <><Loader2 className="animate-spin text-brand-300" />正在加载 3D 场景…</>}
          </div>
        ) : (
          <>
            <div className="absolute top-3 right-3 left-3 flex flex-wrap items-start justify-between gap-1">
              <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1 backdrop-blur">
                <button type="button" className={button} aria-pressed={options.wireframe} onClick={() => toggle('wireframe')}>线框</button>
                <button type="button" className={button} aria-pressed={options.grid} onClick={() => toggle('grid')} title="显示地面网格"><Grid3X3 size={15} />网格</button>
                <button type="button" className={button} aria-pressed={options.bright} onClick={() => toggle('bright')} title="强光照明"><Sun size={15} />光照</button>
                <button type="button" className={button} aria-pressed={options.lightBackground} onClick={() => toggle('lightBackground')}>浅底</button>
              </div>
              <div className="flex items-center gap-0.5 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1 backdrop-blur">
                <button type="button" className={button} onClick={() => viewer.current?.resetCamera(true)}><Eye size={14} />俯视</button>
                <button type="button" className={button} onClick={() => viewer.current?.resetCamera()} title="重置视角"><RotateCcw size={14} />重置</button>
              </div>
            </div>
            <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-950/80 px-2 py-1 text-[12px] text-slate-300 tabular-nums">
                网格 {info.meshes} · 三角面 {info.triangles.toLocaleString()}
              </span>
              {info.playingLayers > 1 && (
                <span className="flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-1 text-[12px] text-brand-200">
                  <Layers size={13} />{info.playingLayers} 层同步
                </span>
              )}
            </div>
          </>
        )}
      </div>
      {warnings.length > 0 && <div role="status" className="max-h-20 shrink-0 overflow-y-auto bg-amber-500/10 px-4 py-2 text-[13px] text-amber-200">{warnings.join(' · ')}</div>}
      {info && info.clips.some((names) => names.length > 1) && (
        <div className="flex max-h-24 shrink-0 flex-wrap gap-2 overflow-auto px-4 py-2 text-xs">
          {info.clips.map((names, i) => names.length > 1 && (
            <label key={i} className="flex min-w-0 items-center gap-2">
              <span className="shrink-0">{i === 0 ? '动画片段' : `附加层 ${i}`}</span>
              <select className="min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-1"
                value={scene.layers[i].clipIndex ?? 0} onChange={(e) => onClip(i, +e.target.value)}>
                {names.map((name, index) => <option key={index} value={index}>{name}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      {info && info.frames > 1 && <PlaybackBar memory={memory} fps={info.fps} frames={info.frames} seek={seek} />}
    </>
  );
}

export function ThreePreview({ asset, assets, recording, onRecordingChange, onUpdated }: Props) {
  const [editing, setEditing] = useState(false);
  const [trial, selectTrial] = useState<PreviewScene | null>(null);
  const memory = useRef<PlaybackMemory['current']>({});
  const setTrial = (value: PreviewScene | null) => {
    memory.current.model = undefined;
    memory.current.recording = undefined;
    selectTrial(value);
  };
  const [clips, setClips] = useState<string[][]>([]);
  const [copied, setCopied] = useState(false);
  const current = assets.find((a) => a.id === asset.id) ?? asset;
  const resolved = useMemo(() => resolveScene(current, assets), [current, assets]);
  const scene = trial ?? resolved.scene;
  const live = recording && !!scene.recording;
  const selected = resolved.choices.findIndex((s) =>
    s.layers[0].modelId === scene.layers[0].modelId && s.layers[0].motionId === scene.layers[0].motionId
  );

  if (!isPreviewModel(asset)) {
    const formats = Array.from(SUPPORTED_3D_EXTS, (ext) => ext.slice(1).toUpperCase()).join(' / ');
    return <div className={panel}><Box size={38} />当前浏览器 WebGL 暂不支持直接渲染 {asset.ext.toUpperCase()} 格式（支持 {formats}）</div>;
  }
  if (!assets.length) return <div className={panel}>正在查找关联资产…</div>;

  if (editing) {
    return (
      <PreviewSettings
        asset={current} assets={assets} scene={scene} clips={clips} saved={validScene(current.extra.preview3d)}
        onClose={() => setEditing(false)}
        onApply={(value) => { setTrial(value); onRecordingChange(false); setEditing(false); }}
        onSave={async (value) => {
          await api.updateAsset(asset.id, { extra: { preview3d: value } });
          setTrial(null);
          setEditing(false);
          onRecordingChange(false);
          onUpdated();
        }}
      />
    );
  }

  const copyLink = async () => {
    const params = new URLSearchParams({ assetId: asset.id });
    if (live) params.set('preview', 'recording');
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?${params}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt('复制预览链接', `${window.location.origin}/?${params}`);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-950">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/60 px-3 py-2">
        <div className="flex gap-1">
          <button type="button" aria-pressed={!live} className={button} onClick={() => onRecordingChange(false)}>
            <Box size={15} />{scene.layers.length > 1 || scene.layers[0].motionId ? '3D 组合' : '3D 预览'}
          </button>
          {scene.recording && (
            <button type="button" aria-pressed={live} className={button} onClick={() => onRecordingChange(true)}>
              <Film size={15} />实机录像
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          {trial ? (
            <button type="button" className={`${button} text-amber-200`} title="放弃本次试播，恢复原组合"
              onClick={() => { setTrial(null); onRecordingChange(false); }}>退出试播</button>
          ) : (
            <button type="button" className={button} title="复制预览链接" onClick={copyLink}>
              {copied ? <Check size={15} className="text-emerald-300" /> : <Link2 size={15} />}
            </button>
          )}
          <button type="button" className={button} onClick={() => setEditing(true)}><SlidersHorizontal size={15} />组合设置</button>
        </div>
      </div>
      {resolved.choices.length > 1 && (
        <label className="flex shrink-0 items-center gap-2 border-b border-slate-800 px-3 py-2 text-xs text-slate-300">
          动作组合
          <select className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1"
            value={selected} onChange={(e) => {
              const value = resolved.choices[Number(e.target.value)];
              setTrial(value === resolved.scene ? null : value ?? null);
              if (!value?.recording) onRecordingChange(false);
            }}>
            {selected < 0 && <option value={-1}>{trial ? '当前试播' : '请选择动作或模型'}</option>}
            {resolved.choices.map((item, i) => {
              const layer = item.layers[0];
              const id = layer.motionId === asset.id ? layer.modelId : layer.motionId ?? layer.modelId;
              return <option key={i} value={i}>{assets.find((a) => a.id === id)?.displayName ?? `组合 ${i + 1}`}</option>;
            })}
          </select>
        </label>
      )}
      {live && scene.recording ? (
        <RecordingPane key={JSON.stringify(scene.recording)} memory={memory}
          clip={scene.recording} video={assets.find((a) => a.id === scene.recording?.assetId)} />
      ) : (
        <ModelPane
          key={JSON.stringify(scene)}
          memory={memory}
          scene={scene} assets={assets} notice={trial ? undefined : resolved.notice} onReady={setClips}
          onClip={(index, clipIndex) => setTrial({
            ...scene, layers: scene.layers.map((layer, i) => i === index ? { ...layer, clipIndex } : layer),
          })}
        />
      )}
    </div>
  );
}
