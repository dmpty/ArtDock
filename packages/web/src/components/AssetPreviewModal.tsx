import { lazy, Suspense, useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Download,
  ExternalLink,
  Folder,
  GitBranch,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Save,
  ShieldCheck,
  Tag,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  MAJOR_CATEGORIES,
  type AssetCopyright,
  type AssetDetail,
  type AssetProvenance,
  type AssetReviewStatus,
  type AssetSummary,
  type MajorCategory,
  type SourceType,
  type SubcategoryRecord,
  type VirtualFolder,
} from '@artdock/shared';
import { api, assetFileUrl, formatBytes } from '../api/client';
import { AudioWaveform } from './AudioWaveform';

const ThreePreview = lazy(() => import('./ThreePreview').then(({ ThreePreview }) => ({ default: ThreePreview })));

interface AssetPreviewModalProps {
  assetId: string;
  previewRecording: boolean;
  onPreviewRecording: (recording: boolean) => void;
  allAssets: AssetSummary[];
  subcategories: SubcategoryRecord[];
  folders: VirtualFolder[];
  onClose: () => void;
  onSelectAsset: (id: string) => void;
  onOpenArtboard: (artboardId: string) => void;
  onExport: (asset: AssetSummary) => void;
  onTrash: (asset: AssetSummary) => void;
  onUpdated: () => void;
}

const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  original: '团队原创',
  ai_prompt: 'AI 提示词生成',
  derived_asset: '引用已有资产生成',
  external_link: '外部链接 / 网站素材',
  purchased: '商业采购 / 素材库',
  other: '其他来源',
};

const REVIEW_STATUS_LABELS: Record<AssetReviewStatus, string> = {
  candidate: '候选方案',
  concept: '概念稿',
  test: '测试样图',
  selected: '已选用',
  rejected: '未采用',
  approved: '正式定稿',
  archived: '历史归档',
};

export function AssetPreviewModal({
  assetId,
  previewRecording,
  onPreviewRecording,
  allAssets,
  subcategories,
  folders,
  onClose,
  onSelectAsset,
  onOpenArtboard,
  onExport,
  onTrash,
  onUpdated,
}: AssetPreviewModalProps) {
  const [detail, setDetail] = useState<AssetDetail | null>(null);
  const [tab, setTab] = useState<'basic' | 'lineage' | 'copyright'>('basic');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [hideInspector, setHideInspector] = useState(() => window.innerWidth < 1040);

  // 2D preview controls
  const [zoom, setZoom] = useState(1);
  const [bgStyle, setBgStyle] = useState<'checker-dark' | 'checker-light' | 'solid-dark'>('checker-dark');
  const [videoSpeed, setVideoSpeed] = useState(1);

  // Editable fields (logical only - never mutates local file!)
  const [displayName, setDisplayName] = useState('');
  const [majorCategory, setMajorCategory] = useState<MajorCategory>('2d');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [provenance, setProvenance] = useState<AssetProvenance>({ sourceType: 'original' });
  const [copyright, setCopyright] = useState<AssetCopyright>({});

  // Add upstream reference selector
  const [refCandidateId, setRefCandidateId] = useState('');
  const [refNote, setRefNote] = useState('');

  const loadDetail = async (id: string) => {
    const d = await api.getAssetDetail(id);
    setDetail(d);
    setDisplayName(d.displayName);
    setMajorCategory(d.majorCategory);
    setSubcategoryId(d.subcategoryId);
    setTagsInput(d.tags.join(', '));
    setProvenance(d.provenance);
    setCopyright(d.copyright);
    setZoom(1);
  };

  useEffect(() => {
    loadDetail(assetId).catch(() => {});
  }, [assetId]);

  if (!detail) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in bg-slate-950/80 backdrop-blur-md">
        <div className="rounded-xl border border-slate-800 bg-slate-900 px-6 py-4 text-sm text-slate-300">
          正在加载资产详情...
        </div>
      </div>
    );
  }

  const subOptions = subcategories.filter((s) => s.majorCategory === majorCategory && !s.isHidden);
  const fileUrl = assetFileUrl(detail.id);
  const is3D = detail.majorCategory === '3d';
  const expanded = is3D && hideInspector;

  const handleSave = async () => {
    setSaving(true);
    try {
      const tags = tagsInput
        .split(/[,，]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const updated = await api.updateAsset(detail.id, {
        displayName,
        majorCategory,
        subcategoryId,
        tags,
        provenance,
        copyright,
      });
      setDetail(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1800);
      onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFolder = async (folderId: string) => {
    const inside = detail.folderIds.includes(folderId);
    if (inside) {
      await api.removeAssetsFromFolder(folderId, [detail.id]);
    } else {
      await api.addAssetsToFolder(folderId, [detail.id]);
    }
    await loadDetail(detail.id);
    onUpdated();
  };

  const handleAddUpstreamRef = async () => {
    if (!refCandidateId) return;
    const updated = await api.addAssetReference(detail.id, refCandidateId, refNote.trim());
    setDetail(updated);
    setRefCandidateId('');
    setRefNote('');
    onUpdated();
  };

  const handleRemoveUpstreamRef = async (sourceId: string) => {
    const updated = await api.removeAssetReference(detail.id, sourceId);
    setDetail(updated);
    onUpdated();
  };

  const candidateAssets = allAssets.filter(
    (a) => a.id !== detail.id && !detail.upstreamAssets.some((u) => u.id === a.id)
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={detail.displayName}
      className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in bg-slate-950/80 p-4 backdrop-blur-md">
      <div className={`flex h-[90vh] w-full overflow-hidden animate-pop-in rounded-2xl border border-slate-700/60 bg-slate-900 shadow-2xl shadow-black/50 ${expanded ? 'max-w-[96rem]' : 'max-w-7xl'}`}>
        {/* Left: Preview Stage */}
        <div className={`relative min-w-0 flex-1 flex-col overflow-hidden border-r border-slate-800 bg-slate-950 ${is3D && !expanded ? 'hidden md:flex' : 'flex'}`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-800/80 bg-slate-900/70 px-4 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="shrink-0 rounded-md bg-brand-500/20 px-2 py-0.5 text-[13px] font-semibold text-brand-200 uppercase ring-1 ring-brand-500/25">
                {detail.majorCategory}
              </span>
              <span className="truncate text-sm font-semibold text-slate-100">{detail.displayName}</span>
              <span className="hidden truncate text-xs text-slate-500 2xl:inline">({detail.originalFilename})</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {is3D && (
                <button
                  type="button"
                  title={expanded ? '展开属性' : '收起属性'}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  onClick={() => setHideInspector(!hideInspector)}
                >
                  {expanded ? <PanelRightOpen size={17} /> : <PanelRightClose size={17} />}
                </button>
              )}
              {detail.majorCategory === '2d' && (
                <>
                  <button
                    onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="缩小"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setZoom(1)}
                    className="min-w-14 rounded-md px-1.5 py-0.5 text-center text-xs text-slate-300 tabular-nums hover:bg-slate-800"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="放大"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <div className="mx-1 h-4 w-px bg-slate-800" />
                  <select
                    value={bgStyle}
                    onChange={(e) => setBgStyle(e.target.value as typeof bgStyle)}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-300"
                  >
                    <option value="checker-dark">深色棋盘格</option>
                    <option value="checker-light">浅色棋盘格</option>
                    <option value="solid-dark">纯黑底</option>
                  </select>
                </>
              )}
              <button
                onClick={() => onExport(detail)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1 text-xs whitespace-nowrap text-slate-200 hover:border-slate-600 hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                另存为
              </button>
              <button
                onClick={() => {
                  onTrash(detail);
                  onClose();
                }}
                className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                title="移入回收站"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              {expanded && (
                <button title="关闭预览" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white">
                  <X size={19} />
                </button>
              )}
            </div>
          </div>

          <div className="relative flex-1 overflow-hidden">
            {detail.majorCategory === '2d' && (
              <div
                className={`flex h-full w-full items-center justify-center overflow-auto p-6 ${
                  bgStyle === 'checker-dark'
                    ? 'checkerboard-dark'
                    : bgStyle === 'checker-light'
                      ? 'checkerboard-light'
                      : 'bg-black'
                }`}
              >
                <img
                  src={fileUrl}
                  alt={detail.displayName}
                  style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                  className="max-h-full max-w-full rounded object-contain shadow-2xl transition-transform"
                />
              </div>
            )}

            {is3D && (
              <Suspense fallback={<div className="grid h-full place-items-center text-slate-400">正在加载预览器…</div>}>
                <ThreePreview
                  asset={detail}
                  assets={allAssets}
                  recording={previewRecording}
                  onRecordingChange={onPreviewRecording}
                  onUpdated={onUpdated}
                />
              </Suspense>
            )}

            {detail.majorCategory === 'video' && (
              <div className="flex h-full w-full flex-col items-center justify-center bg-black p-6">
                <video
                  key={detail.id}
                  src={fileUrl}
                  controls
                  loop
                  className="max-h-[72vh] max-w-full rounded-xl shadow-2xl"
                  ref={(el) => {
                    if (el) el.playbackRate = videoSpeed;
                  }}
                />
                <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                  <span>倍速：</span>
                  {[0.5, 1, 1.5, 2].map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setVideoSpeed(sp)}
                      className={`rounded px-2 py-0.5 ${
                        videoSpeed === sp ? 'bg-brand-600 text-white' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>
            )}

            {detail.majorCategory === 'audio' && (
              <AudioWaveform url={fileUrl} title={detail.displayName} />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-slate-900/70 px-4 py-2.5 text-[13px] text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 whitespace-nowrap">
              <span>格式：{detail.ext.toUpperCase()}</span>
              <span>大小：{formatBytes(detail.fileSize)}</span>
              {detail.width && detail.height && (
                <span>
                  尺寸：{detail.width} × {detail.height}
                </span>
              )}
              <span>
                存储：{detail.storageMode === 'managed' ? '本地托管副本' : '外部路径引用'}
              </span>
            </div>
            <span className="max-w-xs truncate font-mono text-[12px] text-slate-500" title={detail.filePath}>
              {detail.filePath}
            </span>
          </div>
        </div>

        {/* Right: Logical Metadata, Lineage & Copyright Inspector */}
        <div className={`${expanded ? 'hidden' : 'flex'} ${is3D ? 'w-full md:w-[420px] md:max-w-[52%]' : 'w-[440px] max-w-[60%]'} shrink-0 flex-col bg-slate-900`}>
          {is3D && <button className="bg-slate-800 py-2 text-xs text-brand-200 md:hidden" onClick={() => setHideInspector(true)}>返回预览</button>}
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div className="flex gap-1">
              {[
                { id: 'basic', label: '基本属性', icon: Tag },
                { id: 'lineage', label: '来源与血缘', icon: GitBranch },
                { id: 'copyright', label: '版权信息', icon: ShieldCheck },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => setTab(item.id as typeof tab)}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      tab === item.id
                        ? 'bg-brand-600/20 text-brand-300'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <button title="关闭预览" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
            <div className="rounded-lg border border-brand-500/25 bg-brand-500/10 px-3 py-2 text-[13px] text-brand-200">
              此面板所有修改仅作用于 ArtDock 应用内元数据，绝不更改本地文件名或破坏既有引用。
            </div>

            {tab === 'basic' && (
              <>
                <div>
                  <label className="mb-1 block text-slate-400">应用内显示名称</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-slate-400">大类</label>
                    <select
                      value={majorCategory}
                      onChange={(e) => {
                        const next = e.target.value as MajorCategory;
                        setMajorCategory(next);
                        const firstSub = subcategories.find((s) => s.majorCategory === next && !s.isHidden);
                        if (firstSub) setSubcategoryId(firstSub.id);
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
                    >
                      {MAJOR_CATEGORIES.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">小类</label>
                    <select
                      value={subcategoryId}
                      onChange={(e) => setSubcategoryId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-100"
                    >
                      {subOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">标签（逗号分隔）</label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="火系, 图标, UI改版"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-slate-400">
                    <Folder className="h-3.5 w-3.5" />
                    所属虚拟文件夹（可多选）
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {folders.length === 0 ? (
                      <span className="text-slate-500">暂无自定义文件夹，可在左侧栏新建</span>
                    ) : (
                      folders.map((f) => {
                        const active = detail.folderIds.includes(f.id);
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => handleToggleFolder(f.id)}
                            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                              active
                                ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                                : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600'
                            }`}
                          >
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: f.color }} />
                            {f.name}
                            {active && <Check className="h-3 w-3" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {detail.artboardRefs.length > 0 && (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <div className="mb-2 flex items-center gap-1.5 font-medium text-slate-300">
                      <Layers className="h-3.5 w-3.5 text-sky-400" />
                      已被以下画板方案引用（{detail.artboardRefs.length}）
                    </div>
                    <div className="space-y-1">
                      {detail.artboardRefs.map((ab) => (
                        <button
                          key={ab.id}
                          onClick={() => {
                            onOpenArtboard(ab.id);
                            onClose();
                          }}
                          className="flex w-full items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5 text-left text-xs text-sky-300 hover:bg-slate-800"
                        >
                          <span>{ab.name}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'lineage' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-slate-400">来源类型</label>
                    <select
                      value={provenance.sourceType}
                      onChange={(e) =>
                        setProvenance({ ...provenance, sourceType: e.target.value as SourceType })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                    >
                      {(Object.entries(SOURCE_TYPE_LABELS) as Array<[SourceType, string]>).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">选用状态</label>
                    <select
                      value={provenance.reviewStatus ?? ''}
                      onChange={(e) =>
                        setProvenance({
                          ...provenance,
                          reviewStatus: (e.target.value || undefined) as AssetReviewStatus | undefined,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="">未设置</option>
                      {(Object.entries(REVIEW_STATUS_LABELS) as Array<[AssetReviewStatus, string]>).map(
                        ([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-slate-400">所属项目</label>
                    <input
                      type="text"
                      value={provenance.project ?? ''}
                      onChange={(e) => setProvenance({ ...provenance, project: e.target.value || undefined })}
                      placeholder="例如：Project001"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">版本标识</label>
                    <input
                      type="text"
                      value={provenance.version ?? ''}
                      onChange={(e) => setProvenance({ ...provenance, version: e.target.value || undefined })}
                      placeholder="例如：v1 / v2"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">业务用途</label>
                  <input
                    type="text"
                    value={provenance.usage ?? ''}
                    onChange={(e) => setProvenance({ ...provenance, usage: e.target.value || undefined })}
                    placeholder="例如：2.5D 关卡地表无缝贴图 / 技能图标"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                  />
                </div>

                {(provenance.sourceType === 'ai_prompt' || provenance.sourceType === 'derived_asset') && (
                  <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-slate-400">生成工具</label>
                        <input
                          type="text"
                          value={provenance.tool ?? ''}
                          onChange={(e) => setProvenance({ ...provenance, tool: e.target.value || undefined })}
                          placeholder="Codex ImageGen / API"
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-slate-400">生成时间</label>
                        <input
                          type="text"
                          value={provenance.generatedAt ?? ''}
                          onChange={(e) =>
                            setProvenance({ ...provenance, generatedAt: e.target.value || undefined })
                          }
                          placeholder="ISO 时间戳"
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-400">正向提示词（Prompt）</label>
                      <textarea
                        rows={3}
                        value={provenance.prompt ?? ''}
                        onChange={(e) => setProvenance({ ...provenance, prompt: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-400">负向提示词（Negative Prompt）</label>
                      <textarea
                        rows={2}
                        value={provenance.negativePrompt ?? ''}
                        onChange={(e) => setProvenance({ ...provenance, negativePrompt: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-slate-400">生成模型</label>
                        <input
                          type="text"
                          value={provenance.model ?? ''}
                          onChange={(e) => setProvenance({ ...provenance, model: e.target.value })}
                          placeholder="未知请留空"
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-slate-400">Seed</label>
                        <input
                          type="text"
                          value={provenance.seed ?? ''}
                          onChange={(e) => setProvenance({ ...provenance, seed: e.target.value })}
                          placeholder="未知请留空"
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                        />
                      </div>
                    </div>
                    {provenance.mediaParams && Object.keys(provenance.mediaParams).length > 0 && (
                      <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-[12px] text-slate-400">
                        <div className="mb-1 text-slate-300">补充媒体参数</div>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(provenance.mediaParams).map(([k, v]) => (
                            <span key={k} className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                              {k}: {String(v)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-slate-400">来源链接（URL）</label>
                  <input
                    type="text"
                    value={provenance.sourceUrl ?? ''}
                    onChange={(e) => setProvenance({ ...provenance, sourceUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">来源备注</label>
                  <textarea
                    rows={2}
                    value={provenance.notes ?? ''}
                    onChange={(e) => setProvenance({ ...provenance, notes: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                  />
                </div>

                {/* Upstream References */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 font-medium text-slate-200">
                    <ArrowUpRight className="h-4 w-4 text-amber-400" />
                    上游引用源（本资产引用了哪些资产生成）
                  </div>
                  {detail.upstreamAssets.length === 0 ? (
                    <div className="text-slate-500">暂无关联上游资产</div>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.upstreamAssets.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5"
                        >
                          <button
                            onClick={() => onSelectAsset(u.id)}
                            className="truncate text-left text-brand-300 hover:underline"
                          >
                            {u.displayName}
                            {u.relationNote && (
                              <span className="ml-1.5 text-[12px] text-slate-500">({u.relationNote})</span>
                            )}
                          </button>
                          <button
                            onClick={() => handleRemoveUpstreamRef(u.id)}
                            className="ml-2 text-slate-500 hover:text-rose-400"
                            title="解除关联"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {candidateAssets.length > 0 && (
                    <div className="space-y-1.5 border-t border-slate-800 pt-2">
                      <select
                        value={refCandidateId}
                        onChange={(e) => setRefCandidateId(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
                      >
                        <option value="">选择上游源资产...</option>
                        {candidateAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            [{a.majorCategory.toUpperCase()}] {a.displayName}
                          </option>
                        ))}
                      </select>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={refNote}
                          onChange={(e) => setRefNote(e.target.value)}
                          placeholder="关系说明，如：图生图垫图"
                          className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={handleAddUpstreamRef}
                          disabled={!refCandidateId}
                          className="flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-xs text-white hover:bg-brand-500 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          关联
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Downstream References */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 font-medium text-slate-200">
                    <ArrowDownRight className="h-4 w-4 text-emerald-400" />
                    下游引用（本资产被用于生成了哪些资产）
                  </div>
                  {detail.downstreamAssets.length === 0 ? (
                    <div className="text-slate-500">尚未被其他资产引用生成</div>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.downstreamAssets.map((d) => (
                        <button
                          key={d.id}
                          onClick={() => onSelectAsset(d.id)}
                          className="flex w-full items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5 text-left text-emerald-300 hover:bg-slate-800"
                        >
                          <span className="truncate">
                            {d.displayName}
                            {d.relationNote && (
                              <span className="ml-1.5 text-[12px] text-slate-500">({d.relationNote})</span>
                            )}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'copyright' && (
              <>
                <div>
                  <label className="mb-1 block text-slate-400">授权协议 / 版权类型</label>
                  <input
                    type="text"
                    value={copyright.license ?? ''}
                    onChange={(e) => setCopyright({ ...copyright, license: e.target.value })}
                    placeholder="例如：内部自研 / CC0 / CC-BY 4.0 / 商用买断 / 禁止商用"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-slate-400">作者 / 创作者</label>
                    <input
                      type="text"
                      value={copyright.author ?? ''}
                      onChange={(e) => setCopyright({ ...copyright, author: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">机构 / 供应商</label>
                    <input
                      type="text"
                      value={copyright.sourceOrg ?? ''}
                      onChange={(e) => setCopyright({ ...copyright, sourceOrg: e.target.value })}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                    />
                  </div>
                </div>
                <div className="flex gap-4 pt-1">
                  <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(copyright.commercialUse)}
                      onChange={(e) => setCopyright({ ...copyright, commercialUse: e.target.checked })}
                      className="accent-brand-500"
                    />
                    允许商业使用
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(copyright.attributionRequired)}
                      onChange={(e) =>
                        setCopyright({ ...copyright, attributionRequired: e.target.checked })
                      }
                      className="accent-brand-500"
                    />
                    需要署名
                  </label>
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">授权到期时间（可选）</label>
                  <input
                    type="date"
                    value={copyright.expiresAt ?? ''}
                    onChange={(e) => setCopyright({ ...copyright, expiresAt: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">版权说明与备注</label>
                  <textarea
                    rows={4}
                    value={copyright.notes ?? ''}
                    onChange={(e) => setCopyright({ ...copyright, notes: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3">
            <span className="text-xs text-emerald-400">{savedToast ? '已保存属性修改' : ''}</span>
            <button
              disabled={saving}
              onClick={handleSave}
              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-brand-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? '保存中...' : '保存属性'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
