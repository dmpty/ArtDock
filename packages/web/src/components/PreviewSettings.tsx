import { useState } from 'react';
import { Layers, Plus, Save, Trash2, X } from 'lucide-react';
import {
  IMAGE_EXTS, isMotionFile, isPreviewModel, isPreviewTexture, previewIssue, validScene,
  type AssetSummary, type PreviewLayer, type PreviewScene,
} from '@artdock/shared';
import { assetFps } from '../preview/scene';

interface Props {
  asset: AssetSummary;
  assets: AssetSummary[];
  scene: PreviewScene;
  clips: string[][];
  saved: boolean;
  onClose: () => void;
  onApply: (value: PreviewScene) => void;
  onSave: (value: PreviewScene | null) => Promise<void>;
}

const input = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100';
const secondary = 'rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700';

export function PreviewSettings({ asset, assets, scene, clips, saved, onClose, onApply, onSave }: Props) {
  const [draft, setDraft] = useState(scene);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [projectOnly, setProjectOnly] = useState(!!asset.provenance.project);
  const [editMaps, setEditMaps] = useState(() => scene.layers.some((l) => l.textureId || l.rampId));
  const selected = new Set(draft.layers.flatMap((l) => [l.modelId, l.motionId, l.textureId, l.rampId]));
  selected.add(draft.recording?.assetId);
  selected.add(draft.cover?.assetId);
  const pool = assets.filter((a) => !projectOnly || selected.has(a.id) || a.provenance.project === asset.provenance.project);
  const models = pool.filter(isPreviewModel);
  const motions = models.filter(isMotionFile);
  const videos = pool.filter((a) => a.majorCategory === 'video');
  const maps = pool.filter(isPreviewTexture);

  const options = (list: AssetSummary[], id?: string) => (
    <>
      {id && !list.some((a) => a.id === id) && <option value={id}>资产不可用，请重选</option>}
      {list.map((a) => <option key={a.id} value={a.id}>{a.displayName} · {a.originalFilename}</option>)}
    </>
  );

  const updateLayer = (index: number, patch: Partial<PreviewLayer>) => {
    setDraft({ ...draft, layers: draft.layers.map((layer, i) => i === index ? { ...layer, ...patch } : layer) });
  };
  const recording = draft.recording;
  const cover = draft.cover;
  const submit = async (mode: 'try' | 'save' | 'reset') => {
    setError('');
    if (mode !== 'reset') {
      if (!validScene(draft)) {
        setError('请核对模型、帧率和帧区间。起止帧从 1 开始，结束帧不能早于起始帧。');
        return;
      }
      const issue = previewIssue(draft, asset.id, (id) => assets.find((a) => a.id === id));
      if (issue) {
        setError(issue);
        return;
      }
      if (mode === 'try') return onApply(draft);
    }
    setBusy(true);
    try {
      await onSave(mode === 'reset' ? null : draft);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-900 text-xs text-slate-300">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <h3 className="flex items-center gap-2 font-semibold text-white"><Layers size={17} className="text-brand-300" />组合设置</h3>
        <button type="button" className={secondary} title="关闭组合设置" onClick={onClose}><X size={15} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="w-40">时间轴帧率
            <input className={input} type="number" min={1} step="any" placeholder="自动识别"
              value={draft.fps ?? ''} onChange={(e) => setDraft({ ...draft, fps: e.target.value ? Number(e.target.value) : undefined })} />
          </label>
          <div className="flex flex-wrap items-center gap-3 pb-1.5">
            {asset.provenance.project && (
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={projectOnly} onChange={(e) => setProjectOnly(e.target.checked)} />仅当前项目
              </label>
            )}
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={editMaps} onChange={(e) => setEditMaps(e.target.checked)} />显示贴图设置
            </label>
          </div>
        </div>
        {draft.layers.map((layer, i) => {
          const original = scene.layers[i];
          const availableClips = original?.modelId === layer.modelId && original.motionId === layer.motionId ? clips[i] : undefined;
          return (
            <section key={i} className="space-y-3 rounded-xl border border-slate-700/80 bg-slate-950/30 p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-brand-200">{i ? `附加层 ${i}` : '主层'}</span>
                {i > 0 && <button title="移除这一层" type="button" className="text-slate-400 hover:text-rose-300"
                  onClick={() => setDraft({ ...draft, layers: draft.layers.filter((_, n) => n !== i) })}><Trash2 size={15} /></button>}
              </div>
              <label className="block">模型
                <select className={input} value={layer.modelId} onChange={(e) => {
                  const id = e.target.value;
                  const useCurrent = i === 0 && id !== asset.id && asset.subcategoryId === '3d:animation';
                  updateLayer(i, { modelId: id, motionId: useCurrent ? asset.id : undefined, clipIndex: undefined, textureId: undefined, rampId: undefined });
                }}>
                  <option value="">选择模型</option>{options(models, layer.modelId)}
                </select>
              </label>
              <label className="block">动作来源
                <select className={input} value={layer.motionId ?? ''} onChange={(e) => updateLayer(i, { motionId: e.target.value || undefined, clipIndex: undefined })}>
                  <option value="">模型内嵌动画 / 静态模型</option>
                  {options(motions.filter((a) => a.id !== layer.modelId), layer.motionId)}
                </select>
              </label>
              <div className="flex flex-wrap gap-3">
                {availableClips && availableClips.length > 1 && (
                  <label className="min-w-0 grow basis-40">动画片段
                    <select className={input} value={layer.clipIndex ?? 0} onChange={(e) => updateLayer(i, { clipIndex: +e.target.value })}>
                      {availableClips.map((name, n) => <option key={n} value={n}>{name}</option>)}
                    </select>
                  </label>
                )}
                {(i > 0 || !!layer.offsetFrames) && (
                  <label className="w-40">延迟帧数
                    <input className={input} min={0} type="number" value={layer.offsetFrames ?? 0} onChange={(e) => updateLayer(i, { offsetFrames: +e.target.value })} />
                  </label>
                )}
              </div>
              {editMaps && (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
                  <label className="min-w-0">颜色贴图
                    <select className={input} value={layer.textureId ?? ''} onChange={(e) => updateLayer(i, { textureId: e.target.value || undefined })}>
                      <option value="">跟随原材质</option>{options(maps, layer.textureId)}
                    </select>
                  </label>
                  <label className="min-w-0">明暗带
                    <select className={input} value={layer.rampId ?? ''} onChange={(e) => updateLayer(i, { rampId: e.target.value || undefined })}>
                      <option value="">从来源识别</option>{options(maps, layer.rampId)}
                    </select>
                  </label>
                </div>
              )}
            </section>
          );
        })}
        <button type="button" className={`${secondary} flex items-center gap-1.5`} onClick={() => setDraft({ ...draft, layers: [...draft.layers, { modelId: '' }] })}>
          <Plus size={15} />添加同步层
        </button>
        <section className="space-y-3 rounded-xl border border-slate-700/80 p-3">
          <label className="block font-medium text-brand-200">实机录像
            <select className={input} value={recording?.assetId ?? ''} onChange={(e) => {
              const video = videos.find((v) => v.id === e.target.value);
              setDraft({ ...draft, recording: video ? { assetId: video.id, startFrame: 1, fps: assetFps(video) ?? 30 } : undefined });
            }}>
              <option value="">不关联录像</option>{options(videos, recording?.assetId)}
            </select>
          </label>
          {recording && (
            <div className="grid grid-cols-3 gap-2">
              <label>录像帧率<input className={input} type="number" min={1} step="any" value={recording.fps}
                onChange={(e) => setDraft({ ...draft, recording: { ...recording, fps: +e.target.value } })} /></label>
              <label>起始帧<input className={input} type="number" min={1} value={recording.startFrame}
                onChange={(e) => setDraft({ ...draft, recording: { ...recording, startFrame: +e.target.value } })} /></label>
              <label>结束帧<input className={input} type="number" min={1} value={recording.endFrame ?? ''} placeholder="片尾"
                onChange={(e) => setDraft({ ...draft, recording: { ...recording, endFrame: e.target.value ? +e.target.value : undefined } })} /></label>
            </div>
          )}
        </section>
        <section className="space-y-3 rounded-xl border border-slate-700/80 p-3">
          <label className="block font-medium text-brand-200">卡片封面
            <select className={input} value={cover?.assetId ?? ''}
              onChange={(e) => setDraft({ ...draft, cover: e.target.value ? { assetId: e.target.value } : undefined })}>
              <option value="">默认 3D 图标</option>
              {options(pool.filter((a) => a.majorCategory === '2d' && IMAGE_EXTS.has(a.ext.toLowerCase())), cover?.assetId)}
            </select>
          </label>
          {cover && (
            <div className="grid grid-cols-2 gap-3">
              <label>横向帧数<input className={input} type="number" min={1} value={cover.columns ?? 1}
                onChange={(e) => setDraft({ ...draft, cover: { ...cover, columns: +e.target.value, frame: 1 } })} /></label>
              <label>封面帧<input className={input} type="number" min={1} max={cover.columns ?? 1} value={cover.frame ?? 1}
                onChange={(e) => setDraft({ ...draft, cover: { ...cover, frame: +e.target.value } })} /></label>
            </div>
          )}
        </section>
        <p className="text-[13px] text-slate-400">仅保存当前资产的预览设置，原文件和血缘保持不变。录像帧号从 1 开始，含首尾两帧。</p>
      </div>
      {error && <p role="alert" className="px-4 py-2 text-amber-300">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 p-3">
        {saved && <button className="mr-auto text-slate-400 hover:text-white" type="button" disabled={busy} onClick={() => submit('reset')}>恢复自动匹配</button>}
        <button className={secondary} type="button" disabled={busy} onClick={() => submit('try')}>试播</button>
        <button className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-500"
          type="button" disabled={busy} onClick={() => submit('save')}><Save size={15} />保存组合</button>
      </div>
    </div>
  );
}
