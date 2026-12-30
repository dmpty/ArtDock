import { useMemo, useState } from 'react';
import {
  Box,
  ChevronRight,
  Download,
  EyeOff,
  Film,
  Folder,
  GitBranch,
  Grid,
  List,
  Music,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AssetReviewStatus,
  AssetSummary,
  SubcategoryRecord,
  VirtualFolder,
} from '@artdock/shared';
import { assetFileUrl, formatBytes } from '../api/client';
import { isPreviewableFormat } from '../utils/previewFormats';
import type { PreviewCard } from '../preview/scene';
import {
  MIME_ASSET,
  MIME_FOLDER,
  getActiveDrag,
  isInternalDragEvent,
  readDraggedAsset,
  readDraggedFolder,
  setActiveDrag,
} from '../utils/dnd';

const PREVIEW_ONLY_KEY = 'artdock.library.previewOnly';

const REVIEW_STATUS_BADGE: Record<AssetReviewStatus, { label: string; cls: string }> = {
  selected: { label: '已选用', cls: 'bg-emerald-500/20 text-emerald-200 ring-emerald-500/35' },
  approved: { label: '定稿', cls: 'bg-sky-500/20 text-sky-200 ring-sky-500/35' },
  candidate: { label: '候选', cls: 'bg-brand-500/25 text-brand-200 ring-brand-400/35' },
  concept: { label: '概念稿', cls: 'bg-amber-500/20 text-amber-200 ring-amber-400/35' },
  test: { label: '测试样图', cls: 'bg-slate-800/90 text-slate-300 ring-slate-600/40' },
  rejected: { label: '未采用', cls: 'bg-rose-500/15 text-rose-300 ring-rose-500/30' },
  archived: { label: '归档', cls: 'bg-slate-800/85 text-slate-400 ring-slate-700/40' },
};

function ModelCover({ cover }: { cover: NonNullable<PreviewCard['cover']> }) {
  const [hoverFrame, setHoverFrame] = useState<number>();
  const [ratio, setRatio] = useState(1);
  const columns = cover.columns ?? 1;
  const frame = hoverFrame ?? cover.frame ?? 1;
  const src = assetFileUrl(cover.assetId);
  if (!ratio) return null;
  return (
    <div
      className="absolute inset-0 flex items-center justify-center overflow-hidden bg-slate-900"
      title={columns > 1 ? '左右移动查看分帧，点击播放 3D 组合' : '点击查看 3D 预览'}
      onPointerMove={columns > 1 ? (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        setHoverFrame(Math.max(1, Math.min(columns, 1 + Math.floor(x * columns))));
      } : undefined}
      onPointerLeave={() => setHoverFrame(undefined)}
    >
      <div className="h-full max-w-full overflow-hidden" style={{ aspectRatio: ratio }}>
        <img
          loading="lazy" draggable={false} src={src} alt=""
          className="pointer-events-none h-full max-w-none object-contain"
          onLoad={(e) => setRatio(e.currentTarget.naturalWidth / columns / e.currentTarget.naturalHeight)}
          onError={() => setRatio(0)}
          style={{ width: `${columns * 100}%`, transform: `translateX(${(1 - frame) * 100 / columns}%)` }}
        />
      </div>
    </div>
  );
}

interface AssetGridProps {
  title: string;
  subtitle?: string;
  assets: AssetSummary[];
  previewCards: ReadonlyMap<string, PreviewCard>;
  subcategories: SubcategoryRecord[];
  folders: VirtualFolder[];
  activeFolderId?: string | null;
  search: string;
  onSearchChange: (val: string) => void;
  onOpenImport: () => void;
  onOpenFolder: (folderId: string | null) => void;
  onDropFiles: (files: File[]) => Promise<void>;
  onDropAssetOnFolder: (
    assetId: string,
    targetFolderId: string,
    sourceFolderId: string | null,
    mode: 'move' | 'copy'
  ) => Promise<void>;
  onMoveFolder: (
    folderId: string,
    opts: { parentId: string | null; beforeFolderId?: string | null; afterFolderId?: string | null }
  ) => Promise<void>;
  onSelectAsset: (asset: AssetSummary, recording?: boolean) => void;
  onContextMenuAsset: (e: React.MouseEvent, asset: AssetSummary) => void;
  onExportAsset: (asset: AssetSummary) => void;
  onTrashAsset: (asset: AssetSummary) => void;
}

export function AssetGrid({
  title,
  subtitle,
  assets,
  previewCards,
  subcategories,
  folders,
  activeFolderId,
  search,
  onSearchChange,
  onOpenImport,
  onOpenFolder,
  onDropFiles,
  onDropAssetOnFolder,
  onMoveFolder,
  onSelectAsset,
  onContextMenuAsset,
  onExportAsset,
  onTrashAsset,
}: AssetGridProps) {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [previewOnly, setPreviewOnly] = useState(() => {
    try {
      return window.localStorage.getItem(PREVIEW_ONLY_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [draggingOver, setDraggingOver] = useState(false);
  const [hoverTargetFolderId, setHoverTargetFolderId] = useState<string | null>(null);
  const [hoverDropKind, setHoverDropKind] = useState<'asset' | 'folder' | null>(null);

  const changePreviewOnly = (enabled: boolean) => {
    setPreviewOnly(enabled);
    try {
      window.localStorage.setItem(PREVIEW_ONLY_KEY, String(enabled));
    } catch {
      // The switch still works when browser storage is disabled.
    }
  };

  const visibleAssets = useMemo(
    () => (previewOnly ? assets.filter(isPreviewableFormat) : assets),
    [assets, previewOnly]
  );
  const hiddenCount = assets.length - visibleAssets.length;

  const recordingButton = (asset: AssetSummary) => previewCards.get(asset.id)?.recording && (
    <button
      type="button"
      title={`播放实机录像 · ${asset.displayName}`}
      aria-label={`播放实机录像 · ${asset.displayName}`}
      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 text-[12px] font-medium whitespace-nowrap text-emerald-200 ring-1 ring-emerald-400/25 hover:bg-emerald-500/30"
      onClick={(event) => {
        event.stopPropagation();
        onSelectAsset(asset, true);
      }}
    >
      <Film size={13} />实机录像
    </button>
  );

  const subMap = useMemo(() => new Map(subcategories.map((s) => [s.id, s])), [subcategories]);
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);

  const activeFolder = activeFolderId ? folderMap.get(activeFolderId) ?? null : null;

  const breadcrumbChain = useMemo(() => {
    if (!activeFolder) return [];
    const chain: VirtualFolder[] = [];
    const seen = new Set<string>();
    let cur: VirtualFolder | undefined = activeFolder;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentId ? folderMap.get(cur.parentId) : undefined;
    }
    return chain;
  }, [activeFolder, folderMap]);

  const childFolders = useMemo(() => {
    if (!activeFolderId) return [];
    return folders.filter((f) => f.parentId === activeFolderId);
  }, [folders, activeFolderId]);

  const childCountByFolder = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of folders) {
      if (f.parentId) {
        map.set(f.parentId, (map.get(f.parentId) ?? 0) + 1);
      }
    }
    return map;
  }, [folders]);

  const isDescendantFolder = (potentialDescendantId: string, ancestorId: string): boolean => {
    let cur = folderMap.get(potentialDescendantId)?.parentId ?? null;
    while (cur) {
      if (cur === ancestorId) return true;
      cur = folderMap.get(cur)?.parentId ?? null;
    }
    return false;
  };

  const handleDrop = async (e: React.DragEvent) => {
    if (isInternalDragEvent(e)) {
      setDraggingOver(false);
      return;
    }
    e.preventDefault();
    setDraggingOver(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      await onDropFiles(files);
    }
  };

  const handleFolderTargetDragOver = (e: React.DragEvent, targetFolderId: string) => {
    const activeDrag = getActiveDrag();
    const types = Array.from(e.dataTransfer.types ?? []);
    const isAsset = activeDrag?.kind === 'asset' || types.includes(MIME_ASSET);
    const isFolder = activeDrag?.kind === 'folder' || types.includes(MIME_FOLDER);

    if (isAsset) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = e.ctrlKey || e.altKey ? 'copy' : 'move';
      setHoverTargetFolderId(targetFolderId);
      setHoverDropKind('asset');
      return;
    }

    if (isFolder) {
      if (
        activeDrag?.kind === 'folder' &&
        (activeDrag.folderId === targetFolderId || isDescendantFolder(targetFolderId, activeDrag.folderId))
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      setHoverTargetFolderId(targetFolderId);
      setHoverDropKind('folder');
    }
  };

  const handleFolderTargetDrop = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setHoverTargetFolderId(null);
    setHoverDropKind(null);

    const assetPayload = readDraggedAsset(e);
    if (assetPayload) {
      setActiveDrag(null);
      const mode: 'move' | 'copy' = e.ctrlKey || e.altKey ? 'copy' : 'move';
      await onDropAssetOnFolder(assetPayload.assetId, targetFolderId, assetPayload.sourceFolderId, mode);
      return;
    }

    const folderPayload = readDraggedFolder(e);
    if (folderPayload) {
      setActiveDrag(null);
      if (
        folderPayload.folderId === targetFolderId ||
        isDescendantFolder(targetFolderId, folderPayload.folderId)
      ) {
        return;
      }
      await onMoveFolder(folderPayload.folderId, { parentId: targetFolderId });
    }
  };

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden"
      onDragOver={(e) => {
        if (isInternalDragEvent(e)) return;
        e.preventDefault();
        if (!draggingOver) setDraggingOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/70 bg-slate-950/40 px-7 py-4 backdrop-blur">
        <div className="min-w-0 grow basis-72">
          {breadcrumbChain.length > 0 && (
            <nav className="mb-1.5 flex flex-wrap items-center gap-1 text-[12px] text-slate-400">
              <button
                type="button"
                onClick={() => onOpenFolder(null)}
                className="rounded px-1.5 py-0.5 hover:bg-slate-800 hover:text-slate-100"
              >
                全部资产
              </button>
              {breadcrumbChain.map((crumb, idx) => {
                const isLast = idx === breadcrumbChain.length - 1;
                const isDropHover = hoverTargetFolderId === crumb.id;
                return (
                  <span key={crumb.id} className="flex items-center gap-1">
                    <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
                    <button
                      type="button"
                      onClick={() => !isLast && onOpenFolder(crumb.id)}
                      onDragOver={(e) => !isLast && handleFolderTargetDragOver(e, crumb.id)}
                      onDragLeave={() =>
                        setHoverTargetFolderId((cur) => (cur === crumb.id ? null : cur))
                      }
                      onDrop={(e) => !isLast && handleFolderTargetDrop(e, crumb.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 transition ${
                        isDropHover
                          ? hoverDropKind === 'asset'
                            ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400'
                            : 'bg-brand-500/25 text-white ring-1 ring-brand-400'
                          : isLast
                            ? 'cursor-default font-medium text-slate-100'
                            : 'hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Folder
                        className="h-3 w-3 shrink-0"
                        style={{ color: crumb.color, fill: `${crumb.color}33` }}
                      />
                      {crumb.name}
                    </button>
                  </span>
                );
              })}
            </nav>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-wide text-slate-50">{title}</h1>
            <span
              role="status"
              className="rounded-full bg-brand-500/15 px-2.5 py-0.5 text-[13px] text-brand-200 tabular-nums ring-1 ring-brand-500/20"
            >
              {activeFolder && childFolders.length > 0
                ? `总计 ${activeFolder.assetCount} 项 · 本级 ${visibleAssets.length} 项`
                : `${visibleAssets.length} 项`}
              {hiddenCount > 0 && ` · 已隐藏 ${hiddenCount} 项`}
            </span>
          </div>
          {subtitle && <p className="mt-1 text-xs text-slate-400">{subtitle}</p>}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2.5 lg:w-auto">
          <div className="relative w-full lg:w-64 2xl:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="搜索名称、标签、Prompt、版权"
              className="w-full rounded-xl border border-slate-700/70 bg-slate-900/80 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={previewOnly}
            title="按文件格式筛选，隐藏不支持预览的资产"
            onClick={() => changePreviewOnly(!previewOnly)}
            className="group flex h-10 items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-900/80 px-3 text-xs whitespace-nowrap text-slate-300 hover:border-slate-600 hover:text-white aria-checked:border-brand-500/50 aria-checked:bg-brand-500/10 aria-checked:text-brand-200"
          >
            <span
              aria-hidden="true"
              className="flex h-5 w-9 items-center rounded-full bg-slate-600 p-0.5 transition-colors group-aria-checked:bg-brand-500"
            >
              <span className="h-4 w-4 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-4" />
            </span>
            仅看可预览
          </button>

          <div className="flex rounded-xl border border-slate-700/70 bg-slate-900/80 p-1">
            <button
              onClick={() => setViewMode('grid')}
              className={`rounded-md p-1.5 ${
                viewMode === 'grid' ? 'bg-brand-500/20 text-brand-200' : 'text-slate-500 hover:text-slate-300'
              }`}
              title="网格视图"
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`rounded-md p-1.5 ${
                viewMode === 'list' ? 'bg-brand-500/20 text-brand-200' : 'text-slate-500 hover:text-slate-300'
              }`}
              title="列表视图"
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            onClick={onOpenImport}
            className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-md shadow-brand-950/40 transition hover:bg-brand-500"
          >
            <Plus className="h-4 w-4" />
            导入资产
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 space-y-6 overflow-y-auto px-7 py-6">
        {/* Direct Subfolders (shown when viewing a parent User Folder) */}
        {activeFolderId && childFolders.length > 0 && (
          <section>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <Folder className="h-4 w-4 text-brand-300" />
                <span>子文件夹（{childFolders.length}）</span>
                <span className="font-normal text-slate-500">点击进入 · 支持拖入资产或文件夹</span>
              </div>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
              {childFolders.map((sub) => {
                const subChildren = childCountByFolder.get(sub.id) ?? 0;
                const isDropHover = hoverTargetFolderId === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(MIME_FOLDER, JSON.stringify({ folderId: sub.id }));
                      e.dataTransfer.effectAllowed = 'move';
                      setActiveDrag({ kind: 'folder', folderId: sub.id });
                    }}
                    onDragEnd={() => {
                      setActiveDrag(null);
                      setHoverTargetFolderId(null);
                      setHoverDropKind(null);
                    }}
                    onDragOver={(e) => handleFolderTargetDragOver(e, sub.id)}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setHoverTargetFolderId((cur) => (cur === sub.id ? null : cur));
                      }
                    }}
                    onDrop={(e) => handleFolderTargetDrop(e, sub.id)}
                    onClick={() => onOpenFolder(sub.id)}
                    className={`group flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition ${
                      isDropHover
                        ? hoverDropKind === 'asset'
                          ? 'border-emerald-400 bg-emerald-500/15 shadow-lg shadow-emerald-950/40'
                          : 'border-brand-400 bg-brand-500/20 shadow-lg shadow-brand-950/40'
                        : 'border-slate-800/80 bg-slate-900/65 hover:-translate-y-0.5 hover:border-brand-500/50 hover:bg-slate-900 hover:shadow-lg hover:shadow-brand-950/40'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-white/10"
                        style={{ backgroundColor: `${sub.color}22` }}
                      >
                        <Folder
                          className="h-5 w-5"
                          style={{ color: sub.color, fill: `${sub.color}44` }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-100 group-hover:text-white">
                          {sub.name}
                        </div>
                        <div className="mt-0.5 text-[12px] text-slate-400">
                          {subChildren > 0 ? `${subChildren} 个子文件夹 · ` : ''}
                          共 {sub.assetCount} 项
                        </div>
                      </div>
                    </div>
                    <span className="min-w-7 shrink-0 rounded-md bg-slate-800 px-2 py-0.5 text-center text-[13px] font-semibold text-slate-100 tabular-nums ring-1 ring-slate-600/80">
                      {sub.assetCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {visibleAssets.length === 0 ? (
          hiddenCount > 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-700/60 bg-slate-900/30 px-6 py-10 text-center">
              <EyeOff className="h-7 w-7 text-slate-400" />
              <p className="text-sm text-slate-300">已隐藏 {hiddenCount} 个不支持预览的文件</p>
              <button
                type="button"
                onClick={() => changePreviewOnly(false)}
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500"
              >
                显示全部格式
              </button>
            </div>
          ) : activeFolderId && childFolders.length > 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/25 px-6 py-8 text-center">
              <p className="text-xs text-slate-400">
                本级文件夹暂无直接存放的美术资产；可点击上方子文件夹进入查看，或拖拽本地文件至此直接导入。
              </p>
            </div>
          ) : (
            <div className="flex h-96 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-slate-700/60 bg-slate-900/30 p-10 text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-500/10 ring-1 ring-brand-500/25">
                <Upload className="h-8 w-8 text-brand-300" />
              </div>
              <p className="text-base font-semibold text-slate-200">当前视图暂无美术资产</p>
              <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-400">
                可直接将 2D 图片、3D 模型（GLB/OBJ/FBX/STL）、视频或音频拖拽至此导入，或点击右上角「导入资产」
              </p>
              <button
                onClick={onOpenImport}
                className="mt-6 rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-medium text-white shadow-md shadow-brand-950/40 hover:bg-brand-500"
              >
                立即导入资产
              </button>
            </div>
          )
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-5">
            {visibleAssets.map((asset) => {
              const sub = subMap.get(asset.subcategoryId);
              const lineageTotal = asset.upstreamIds.length + asset.downstreamCount;
              const preview = previewCards.get(asset.id);
              return (
                <div
                  key={asset.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      MIME_ASSET,
                      JSON.stringify({ assetId: asset.id, sourceFolderId: activeFolderId ?? null })
                    );
                    e.dataTransfer.effectAllowed = 'copyMove';
                    setActiveDrag({
                      kind: 'asset',
                      assetId: asset.id,
                      sourceFolderId: activeFolderId ?? null,
                    });
                  }}
                  onDragEnd={() => setActiveDrag(null)}
                  onClick={() => onSelectAsset(asset)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onContextMenuAsset(e, asset);
                  }}
                  className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/60 transition duration-200 hover:-translate-y-0.5 hover:border-brand-500/50 hover:bg-slate-900 hover:shadow-xl hover:shadow-brand-950/50"
                >
                  {/* Thumbnail Area */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-950">
                    {asset.majorCategory === '2d' && (
                      <div className="checkerboard-dark flex h-full w-full items-center justify-center p-2">
                        <img
                          src={assetFileUrl(asset.id)}
                          alt={asset.displayName}
                          loading="lazy"
                          className="max-h-full max-w-full object-contain transition duration-200 group-hover:scale-105"
                        />
                      </div>
                    )}

                    {asset.majorCategory === '3d' && (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-brand-950/50 to-slate-950 text-brand-300">
                        <Box className="h-10 w-10 opacity-85 transition group-hover:scale-110" />
                        <span className="mt-1.5 rounded bg-brand-500/20 px-2 py-0.5 font-mono text-[12px] uppercase">
                          3D {asset.ext}
                        </span>
                        {preview?.cover && <ModelCover key={preview.cover.assetId} cover={preview.cover} />}
                        {preview?.recording && (
                          <div className="absolute top-3 left-3 z-10">{recordingButton(asset)}</div>
                        )}
                      </div>
                    )}

                    {asset.majorCategory === 'video' && (
                      <div className="relative flex h-full w-full items-center justify-center bg-black">
                        <video
                          src={assetFileUrl(asset.id)}
                          muted
                          preload="metadata"
                          className="h-full w-full object-cover opacity-85"
                        />
                        <div className="absolute top-2 left-2 flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-0.5 text-[12px] text-white ring-1 ring-white/10 backdrop-blur">
                          <Film className="h-3 w-3" />
                          VIDEO
                        </div>
                      </div>
                    )}

                    {asset.majorCategory === 'audio' && (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-emerald-950/40 to-slate-950 text-emerald-300">
                        <Music className="h-10 w-10 opacity-85 transition group-hover:scale-110" />
                        <span className="mt-1.5 rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[12px] uppercase">
                          AUDIO {asset.ext}
                        </span>
                      </div>
                    )}

                    {/* Bottom badges */}
                    <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-1">
                      <span className="max-w-[68%] truncate rounded-md bg-slate-950/75 px-2 py-0.5 text-[12px] font-medium whitespace-nowrap text-slate-100 ring-1 ring-white/10 backdrop-blur">
                        {sub?.name ?? asset.majorCategory.toUpperCase()}
                      </span>
                      {asset.provenance.reviewStatus && REVIEW_STATUS_BADGE[asset.provenance.reviewStatus] && (
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 backdrop-blur ${
                            REVIEW_STATUS_BADGE[asset.provenance.reviewStatus].cls
                          }`}
                        >
                          {REVIEW_STATUS_BADGE[asset.provenance.reviewStatus].label}
                        </span>
                      )}
                    </div>

                    {/* Hover Quick Actions */}
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportAsset(asset);
                        }}
                        className="rounded-lg bg-slate-950/80 p-1.5 text-slate-200 ring-1 ring-white/10 backdrop-blur hover:bg-brand-600"
                        title="导出 / 另存为"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onTrashAsset(asset);
                        }}
                        className="rounded-lg bg-slate-950/80 p-1.5 text-rose-300 ring-1 ring-white/10 backdrop-blur hover:bg-rose-600 hover:text-white"
                        title="移入回收站"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="flex flex-1 flex-col justify-between px-3 py-2.5">
                    <div className={`${preview?.cover ? 'line-clamp-2' : 'truncate'} text-xs font-medium text-slate-100`} title={asset.displayName}>
                      {asset.displayName}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-slate-500">
                      <span>
                        {preview?.cover && <span className="mr-1.5 font-mono uppercase">{asset.ext.slice(1)}</span>}
                        {asset.width && asset.height
                          ? `${asset.width}×${asset.height}`
                          : formatBytes(asset.fileSize)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {lineageTotal > 0 && (
                          <span
                            className="flex items-center gap-0.5 text-amber-400"
                            title={`血缘关联：上游 ${asset.upstreamIds.length} / 下游 ${asset.downstreamCount}`}
                          >
                            <GitBranch className="h-3 w-3" />
                            {lineageTotal}
                          </span>
                        )}
                        {asset.folderIds.length > 0 && (
                          <div className="flex items-center gap-0.5">
                            {asset.folderIds.slice(0, 3).map((fid) => (
                              <span
                                key={fid}
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: folderMap.get(fid)?.color ?? '#6366f1' }}
                                title={folderMap.get(fid)?.name}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800/80 bg-slate-900/50">
            <table className="w-full min-w-2xl text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[13px] text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">应用内名称</th>
                  <th className="px-4 py-2.5">分类</th>
                  <th className="px-4 py-2.5">原文件名</th>
                  <th className="px-4 py-2.5">规格 / 大小</th>
                  <th className="px-4 py-2.5">用户文件夹</th>
                  <th className="px-4 py-2.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {visibleAssets.map((asset) => (
                  <tr
                    key={asset.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        MIME_ASSET,
                        JSON.stringify({ assetId: asset.id, sourceFolderId: activeFolderId ?? null })
                      );
                      e.dataTransfer.effectAllowed = 'copyMove';
                      setActiveDrag({
                        kind: 'asset',
                        assetId: asset.id,
                        sourceFolderId: activeFolderId ?? null,
                      });
                    }}
                    onDragEnd={() => setActiveDrag(null)}
                    onClick={() => onSelectAsset(asset)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onContextMenuAsset(e, asset);
                    }}
                    className="cursor-pointer transition-colors hover:bg-brand-500/5"
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-100">
                      <div className="flex flex-wrap items-center gap-2">{asset.displayName}{recordingButton(asset)}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[12px]">
                        {subMap.get(asset.subcategoryId)?.name ?? asset.majorCategory}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[13px] text-slate-400">
                      {asset.originalFilename}
                    </td>
                    <td className="px-4 py-2.5 text-slate-400">
                      {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
                      {formatBytes(asset.fileSize)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {asset.folderIds.map((fid) => {
                          const f = folderMap.get(fid);
                          if (!f) return null;
                          return (
                            <span
                              key={fid}
                              className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[12px] text-slate-300"
                            >
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: f.color }} />
                              {f.name}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onExportAsset(asset);
                        }}
                        className="mr-2 text-sky-400 hover:underline"
                      >
                        另存为
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onTrashAsset(asset);
                        }}
                        className="text-rose-400 hover:underline"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Drag & Drop Overlay */}
      {draggingOver && (
        <div className="animate-fade-in pointer-events-none absolute inset-4 z-30 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-brand-400/80 bg-brand-950/80 backdrop-blur-md">
          <Upload className="mb-3 h-14 w-14 animate-bounce text-brand-300" />
          <p className="text-lg font-semibold text-white">松开鼠标即可导入美术资产</p>
        </div>
      )}
    </div>
  );
}
