import { useMemo, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronRight,
  Film,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Music,
  Palette,
  Plug,
  Settings2,
  Trash2,
} from 'lucide-react';
import logoMark from '../assets/brand/artdock-mark.png';
import {
  MAJOR_CATEGORIES,
  type MajorCategory,
  type SubcategoryRecord,
  type VirtualFolder,
} from '@artdock/shared';
import {
  MIME_ASSET,
  MIME_FOLDER,
  getActiveDrag,
  readDraggedAsset,
  readDraggedFolder,
  setActiveDrag,
} from '../utils/dnd';

export type NavSection = 'library' | 'artboard' | 'vault' | 'integrations' | 'trash';

export interface LibraryFilter {
  majorCategory?: MajorCategory;
  subcategoryId?: string;
  folderId?: string;
}

interface SidebarProps {
  section: NavSection;
  onSelectSection: (sec: NavSection) => void;
  filter: LibraryFilter;
  onSelectFilter: (f: LibraryFilter) => void;
  subcategories: SubcategoryRecord[];
  folders: VirtualFolder[];
  totalAssetCount: number;
  trashCount: number;
  onCreateFolder: (name: string, color: string, parentId?: string | null) => Promise<void>;
  onDeleteFolder: (folder: VirtualFolder) => void;
  onMoveFolder: (
    folderId: string,
    opts: { parentId: string | null; beforeFolderId?: string | null; afterFolderId?: string | null }
  ) => Promise<void>;
  onDropAssetOnFolder: (
    assetId: string,
    targetFolderId: string,
    sourceFolderId: string | null,
    mode: 'move' | 'copy'
  ) => Promise<void>;
  onOpenCategoryManager: () => void;
}

const MAJOR_ICONS: Record<MajorCategory, typeof ImageIcon> = {
  '2d': ImageIcon,
  '3d': Box,
  video: Film,
  audio: Music,
};

const FOLDER_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#f43f5e'];

type DropZone = {
  targetId: string; // folderId or '__ROOT__'
  kind: 'folder' | 'asset';
  position: 'before' | 'inside' | 'after';
};

export function Sidebar({
  section,
  onSelectSection,
  filter,
  onSelectFilter,
  subcategories,
  folders,
  totalAssetCount,
  trashCount,
  onCreateFolder,
  onDeleteFolder,
  onMoveFolder,
  onDropAssetOnFolder,
  onOpenCategoryManager,
}: SidebarProps) {
  const [expandedUserFolders, setExpandedUserFolders] = useState(true);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [expandedMajors, setExpandedMajors] = useState<Record<string, boolean>>({
    '2d': true,
    '3d': true,
    video: false,
    audio: false,
  });

  // Inline folder creation (null = closed, '__ROOT__' = root, folderId = subfolder)
  const [creatingParentKey, setCreatingParentKey] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);

  // Drag & Drop state
  const [dropZone, setDropZone] = useState<DropZone | null>(null);

  const { childrenMap, parentMap } = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const cMap = new Map<string | null, VirtualFolder[]>();
    const pMap = new Map<string, string | null>();
    for (const f of folders) {
      const parentKey = f.parentId && byId.has(f.parentId) ? f.parentId : null;
      pMap.set(f.id, parentKey);
      const list = cMap.get(parentKey) ?? [];
      list.push(f);
      cMap.set(parentKey, list);
    }
    return { childrenMap: cMap, parentMap: pMap };
  }, [folders]);

  const isDescendant = (potentialDescendantId: string, ancestorId: string): boolean => {
    let cur = parentMap.get(potentialDescendantId) ?? null;
    while (cur) {
      if (cur === ancestorId) return true;
      cur = parentMap.get(cur) ?? null;
    }
    return false;
  };

  const toggleMajor = (id: MajorCategory) => {
    setExpandedMajors((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleFolderCollapse = (id: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openCreateForm = (parentKey: string) => {
    setExpandedUserFolders(true);
    if (parentKey !== '__ROOT__') {
      setCollapsedFolders((prev) => ({ ...prev, [parentKey]: false }));
    }
    setCreatingParentKey((cur) => (cur === parentKey ? null : parentKey));
    setNewFolderName('');
  };

  const submitNewFolder = async () => {
    if (!newFolderName.trim() || !creatingParentKey) return;
    const parentId = creatingParentKey === '__ROOT__' ? null : creatingParentKey;
    await onCreateFolder(newFolderName.trim(), newFolderColor, parentId);
    setNewFolderName('');
    setCreatingParentKey(null);
  };

  const isAllAssets =
    section === 'library' && !filter.majorCategory && !filter.subcategoryId && !filter.folderId;

  const renderCreateForm = (parentKey: string) => {
    if (creatingParentKey !== parentKey) return null;
    return (
      <div className="animate-pop-in my-1.5 space-y-2.5 rounded-xl border border-slate-700/70 bg-slate-900/95 p-3 shadow-lg shadow-black/30">
        <input
          autoFocus
          type="text"
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submitNewFolder();
            if (e.key === 'Escape') setCreatingParentKey(null);
          }}
          placeholder={parentKey === '__ROOT__' ? '输入新文件夹名称...' : '输入子文件夹名称...'}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none"
        />
        <div className="flex items-center justify-between">
          <div className="flex gap-1">
            {FOLDER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewFolderColor(c)}
                className={`h-5 w-5 rounded-full border-2 transition hover:scale-110 ${
                  newFolderColor === c ? 'border-white' : 'border-transparent'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCreatingParentKey(null)}
              className="rounded-lg px-2 py-1 text-[12px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              取消
            </button>
            <button
              type="button"
              onClick={submitNewFolder}
              className="rounded-lg bg-brand-600 px-3 py-1 text-[13px] font-medium text-white hover:bg-brand-500"
            >
              创建
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderFolderTree = (parentId: string | null, depth: number) => {
    const list = childrenMap.get(parentId) ?? [];
    return list.map((folder) => {
      const children = childrenMap.get(folder.id) ?? [];
      const hasChildren = children.length > 0;
      const isExpanded = !collapsedFolders[folder.id];
      const active = section === 'library' && filter.folderId === folder.id;

      const zone = dropZone?.targetId === folder.id ? dropZone : null;
      const isBefore = zone?.kind === 'folder' && zone.position === 'before';
      const isAfter = zone?.kind === 'folder' && zone.position === 'after';
      const isInsideFolder = zone?.kind === 'folder' && zone.position === 'inside';
      const isAssetTarget = zone?.kind === 'asset';

      const handleDragStart = (e: React.DragEvent) => {
        e.stopPropagation();
        e.dataTransfer.setData(MIME_FOLDER, JSON.stringify({ folderId: folder.id }));
        e.dataTransfer.effectAllowed = 'move';
        setActiveDrag({ kind: 'folder', folderId: folder.id });
      };

      const handleDragEnd = () => {
        setActiveDrag(null);
        setDropZone(null);
      };

      const handleDragOver = (e: React.DragEvent) => {
        const activeDrag = getActiveDrag();
        const types = Array.from(e.dataTransfer.types ?? []);
        const isAssetDrag = activeDrag?.kind === 'asset' || types.includes(MIME_ASSET);
        const isFolderDrag = activeDrag?.kind === 'folder' || types.includes(MIME_FOLDER);

        if (isAssetDrag) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = e.ctrlKey || e.altKey ? 'copy' : 'move';
          setDropZone({ targetId: folder.id, kind: 'asset', position: 'inside' });
          return;
        }

        if (isFolderDrag) {
          if (
            activeDrag?.kind === 'folder' &&
            (activeDrag.folderId === folder.id || isDescendant(folder.id, activeDrag.folderId))
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          const rect = e.currentTarget.getBoundingClientRect();
          const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
          const position: 'before' | 'inside' | 'after' =
            relY < 0.28 ? 'before' : relY > 0.72 ? 'after' : 'inside';
          setDropZone({ targetId: folder.id, kind: 'folder', position });
        }
      };

      const handleDragLeave = (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDropZone((cur) => (cur?.targetId === folder.id ? null : cur));
        }
      };

      const handleDrop = async (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const currentZone = dropZone;
        setDropZone(null);

        const assetPayload = readDraggedAsset(e);
        if (assetPayload) {
          setActiveDrag(null);
          const mode: 'move' | 'copy' = e.ctrlKey || e.altKey ? 'copy' : 'move';
          await onDropAssetOnFolder(assetPayload.assetId, folder.id, assetPayload.sourceFolderId, mode);
          return;
        }

        const folderPayload = readDraggedFolder(e);
        if (folderPayload) {
          setActiveDrag(null);
          if (
            folderPayload.folderId === folder.id ||
            isDescendant(folder.id, folderPayload.folderId)
          ) {
            return;
          }
          const pos =
            currentZone?.targetId === folder.id && currentZone.kind === 'folder'
              ? currentZone.position
              : 'inside';
          if (pos === 'inside') {
            setCollapsedFolders((prev) => ({ ...prev, [folder.id]: false }));
            await onMoveFolder(folderPayload.folderId, { parentId: folder.id });
          } else if (pos === 'before') {
            await onMoveFolder(folderPayload.folderId, {
              parentId: parentMap.get(folder.id) ?? null,
              beforeFolderId: folder.id,
            });
          } else {
            await onMoveFolder(folderPayload.folderId, {
              parentId: parentMap.get(folder.id) ?? null,
              afterFolderId: folder.id,
            });
          }
        }
      };

      return (
        <div key={folder.id}>
          <div
            draggable
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`group relative flex items-center justify-between rounded-lg pr-1.5 transition ${
              isAssetTarget
                ? 'bg-emerald-500/20 text-white ring-1 ring-emerald-400/80'
                : isInsideFolder
                  ? 'bg-brand-500/25 text-white ring-1 ring-brand-400/90'
                  : active
                    ? 'bg-brand-500/20 font-medium text-white'
                    : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
            }`}
          >
            {isBefore && (
              <span className="pointer-events-none absolute right-1 -top-0.5 left-1 h-0.5 rounded-full bg-brand-400 shadow-[0_0_8px_rgba(129,140,248,0.9)]" />
            )}
            {isAfter && (
              <span className="pointer-events-none absolute right-1 -bottom-0.5 left-1 h-0.5 rounded-full bg-brand-400 shadow-[0_0_8px_rgba(129,140,248,0.9)]" />
            )}

            <div className="flex min-w-0 flex-1 items-center">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFolderCollapse(folder.id);
                  }}
                  className="shrink-0 p-1 text-slate-400 hover:text-white"
                  title={isExpanded ? '收起子文件夹' : '展开子文件夹'}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-5 shrink-0" />
              )}

              <button
                type="button"
                onClick={() => {
                  onSelectSection('library');
                  onSelectFilter({ folderId: folder.id });
                }}
                className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-xs"
                title={
                  hasChildren
                    ? `${folder.name}（总计 ${folder.assetCount} 项，本级直接存放 ${folder.directAssetCount} 项；可拖拽排序或放入子级）`
                    : `${folder.name}（${folder.assetCount} 项；可拖拽排序或移入其他文件夹）`
                }
              >
                <Folder
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: folder.color, fill: `${folder.color}33` }}
                />
                <span className="truncate">{folder.name}</span>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openCreateForm(folder.id);
                }}
                className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-slate-700/80 hover:text-brand-200 group-hover:opacity-100 focus:opacity-100"
                title={`在「${folder.name}」下新建子文件夹`}
                aria-label={`在 ${folder.name} 下新建子文件夹`}
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFolder(folder);
                }}
                className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-300 group-hover:opacity-100 focus:opacity-100"
                title="删除用户文件夹（不删原文件）"
                aria-label={`删除用户文件夹 ${folder.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <span
                className={`ml-0.5 min-w-6 rounded-md px-2 py-0.5 text-center text-[13px] font-semibold tabular-nums ${
                  active
                    ? 'bg-brand-500/45 text-white ring-1 ring-brand-300/60'
                    : 'bg-slate-800/95 text-slate-100 ring-1 ring-slate-600/75'
                }`}
              >
                {folder.assetCount}
              </span>
            </div>
          </div>

          {(hasChildren || creatingParentKey === folder.id) && isExpanded && (
            <div className="mt-0.5 ml-3 space-y-0.5 border-l border-slate-800/90 pl-2">
              {renderCreateForm(folder.id)}
              {renderFolderTree(folder.id, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  const isRootFolderDrop = dropZone?.targetId === '__ROOT__' && dropZone.kind === 'folder';

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-800/70 bg-slate-950/70 backdrop-blur-xl">
      {/* Brand Header */}
      <div className="flex items-center gap-3 border-b border-slate-800/70 px-4 py-4">
        <img
          src={logoMark}
          alt="ArtDock"
          className="h-10 w-10 shrink-0 drop-shadow-[0_6px_16px_rgba(109,69,239,0.45)]"
        />
        <div className="min-w-0">
          <div className="text-brand-gradient text-lg leading-tight font-bold tracking-wide">ArtDock</div>
          <div className="truncate text-[12px] text-slate-400">本地美术资产 · AI 画板工作台</div>
        </div>
      </div>

      {/* Primary Navigation */}
      <div className="space-y-1 border-b border-slate-800/70 p-3">
        <button
          onClick={() => {
            onSelectSection('library');
            onSelectFilter({});
          }}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
            isAllAssets
              ? 'bg-gradient-to-r from-brand-600/35 to-brand-600/5 text-white ring-1 ring-brand-500/30 ring-inset'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3">
            <LayoutGrid className="h-4 w-4" />
            全部美术资产
          </span>
          <span
            className={`min-w-7 rounded-full px-2.5 py-0.5 text-center text-[14px] font-semibold tabular-nums ${
              isAllAssets
                ? 'bg-brand-500/45 text-white ring-1 ring-brand-300/60'
                : 'bg-slate-800 text-slate-100 ring-1 ring-slate-600/80'
            }`}
          >
            {totalAssetCount}
          </span>
        </button>

        <button
          onClick={() => onSelectSection('artboard')}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
            section === 'artboard'
              ? 'bg-gradient-to-r from-brand-600/35 to-brand-600/5 text-white ring-1 ring-brand-500/30 ring-inset'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          <Palette className="h-4 w-4" />
          画板与 AI 演示工作区
        </button>

        <button
          onClick={() => onSelectSection('vault')}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
            section === 'vault'
              ? 'bg-gradient-to-r from-brand-600/35 to-brand-600/5 text-white ring-1 ring-brand-500/30 ring-inset'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          <KeyRound className="h-4 w-4" />
          API Key 凭证中心
        </button>

        <button
          onClick={() => onSelectSection('integrations')}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
            section === 'integrations'
              ? 'bg-gradient-to-r from-brand-600/35 to-brand-600/5 text-white ring-1 ring-brand-500/30 ring-inset'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          <Plug className="h-4 w-4" />
          AI 接入 (MCP & Skill)
        </button>

        <button
          onClick={() => onSelectSection('trash')}
          className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
            section === 'trash'
              ? 'bg-gradient-to-r from-rose-600/30 to-rose-600/5 text-rose-50 ring-1 ring-rose-500/30 ring-inset'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3">
            <Trash2 className="h-4 w-4" />
            回收站
          </span>
          {trashCount > 0 && (
            <span className="min-w-7 rounded-full bg-rose-500/35 px-2.5 py-0.5 text-center text-[14px] font-semibold text-rose-50 ring-1 ring-rose-400/60 tabular-nums">
              {trashCount}
            </span>
          )}
        </button>
      </div>

      {/* Scrollable Asset Categories (with User Folders Pinned at Top) */}
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div>
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-[13px] font-semibold tracking-[0.08em] text-slate-300 uppercase">
              资产分类
            </span>
            <button
              onClick={onOpenCategoryManager}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[13px] text-slate-300 hover:bg-slate-800 hover:text-white"
              title="管理自定义小类"
            >
              <Settings2 className="h-3.5 w-3.5" />
              管理
            </button>
          </div>

          <div className="space-y-0.5">
            {/* User Folders (Pinned at Top of Asset Categories, acts as root drop zone for folders) */}
            <div>
              <div
                onDragOver={(e) => {
                  const activeDrag = getActiveDrag();
                  const types = Array.from(e.dataTransfer.types ?? []);
                  if (activeDrag?.kind === 'folder' || types.includes(MIME_FOLDER)) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'move';
                    setDropZone({ targetId: '__ROOT__', kind: 'folder', position: 'inside' });
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDropZone((cur) => (cur?.targetId === '__ROOT__' ? null : cur));
                  }
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDropZone(null);
                  const folderPayload = readDraggedFolder(e);
                  if (folderPayload) {
                    setActiveDrag(null);
                    await onMoveFolder(folderPayload.folderId, { parentId: null });
                  }
                }}
                className={`flex items-center rounded-lg pr-2 transition ${
                  isRootFolderDrop
                    ? 'bg-brand-500/25 text-white ring-1 ring-brand-400/90'
                    : section === 'library' && filter.folderId
                      ? 'bg-brand-500/15 text-brand-200'
                      : 'text-slate-200 hover:bg-slate-800/50'
                }`}
                title="拖动子文件夹到此处可移回顶层"
              >
                <button
                  type="button"
                  onClick={() => setExpandedUserFolders((v) => !v)}
                  className="p-1.5 text-slate-400 hover:text-slate-200"
                  title={expandedUserFolders ? '收起用户文件夹' : '展开用户文件夹'}
                >
                  {expandedUserFolders ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedUserFolders((v) => !v)}
                  className="flex flex-1 items-center justify-between py-2 text-left text-xs font-medium"
                >
                  <span className="flex items-center gap-2">
                    <Folder className="h-4 w-4 text-brand-300" />
                    用户文件夹
                  </span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openCreateForm('__ROOT__')}
                    className="rounded p-1 text-slate-300 hover:bg-slate-700/80 hover:text-white"
                    title="新建顶层用户文件夹"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                  </button>
                  <span
                    className={`min-w-7 rounded-md px-2 py-0.5 text-center text-[14px] font-semibold tabular-nums ${
                      section === 'library' && filter.folderId
                        ? 'bg-brand-500/45 text-white ring-1 ring-brand-300/60'
                        : 'bg-slate-800 text-slate-100 ring-1 ring-slate-600/80'
                    }`}
                  >
                    {folders.length}
                  </span>
                </div>
              </div>

              {expandedUserFolders && (
                <div className="mt-0.5 mb-2 ml-[1.15rem] space-y-0.5 border-l border-slate-800/80 pl-2">
                  {renderCreateForm('__ROOT__')}

                  {folders.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-800 px-2.5 py-2 text-[12px] leading-relaxed text-slate-400">
                      暂无文件夹，点右上角新建或右键资产添加
                    </div>
                  ) : (
                    renderFolderTree(null, 0)
                  )}
                </div>
              )}
            </div>

            {MAJOR_CATEGORIES.map((major) => {
              const Icon = MAJOR_ICONS[major.id];
              const subs = subcategories.filter((s) => s.majorCategory === major.id && !s.isHidden);
              const majorCount = subs.reduce((acc, s) => acc + (s.assetCount ?? 0), 0);
              const expanded = Boolean(expandedMajors[major.id]);
              const isMajorActive =
                section === 'library' &&
                filter.majorCategory === major.id &&
                !filter.subcategoryId &&
                !filter.folderId;

              return (
                <div key={major.id}>
                  <div
                    className={`flex items-center rounded-lg pr-2 transition ${
                      isMajorActive
                        ? 'bg-brand-500/15 text-brand-200'
                        : 'text-slate-300 hover:bg-slate-800/50'
                    }`}
                  >
                    <button
                      onClick={() => toggleMajor(major.id)}
                      className="p-1.5 text-slate-500 hover:text-slate-300"
                    >
                      {expanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() => {
                        onSelectSection('library');
                        onSelectFilter({ majorCategory: major.id });
                      }}
                      className="flex flex-1 items-center justify-between py-2 text-left text-xs font-medium"
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-4 w-4 opacity-90" />
                        {major.name}
                      </span>
                      <span
                        className={`min-w-7 rounded-md px-2 py-0.5 text-center text-[14px] font-semibold tabular-nums ${
                          isMajorActive
                            ? 'bg-brand-500/45 text-white ring-1 ring-brand-300/60'
                            : 'bg-slate-800 text-slate-100 ring-1 ring-slate-600/80'
                        }`}
                      >
                        {majorCount}
                      </span>
                    </button>
                  </div>

                  {expanded && (
                    <div className="mt-0.5 mb-1 ml-[1.15rem] space-y-0.5 border-l border-slate-800/80 pl-2.5">
                      {subs.map((sub) => {
                        const active = section === 'library' && filter.subcategoryId === sub.id;
                        return (
                          <button
                            key={sub.id}
                            onClick={() => {
                              onSelectSection('library');
                              onSelectFilter({
                                majorCategory: major.id,
                                subcategoryId: sub.id,
                              });
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                              active
                                ? 'bg-brand-500/20 font-medium text-white'
                                : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                            }`}
                          >
                            <span className="truncate">{sub.name}</span>
                            {(sub.assetCount ?? 0) > 0 && (
                              <span
                                className={`ml-2 min-w-6 rounded-md px-2 py-0.5 text-center text-[13px] font-semibold tabular-nums ${
                                  active
                                    ? 'bg-brand-500/45 text-white ring-1 ring-brand-300/60'
                                    : 'bg-slate-800/95 text-slate-100 ring-1 ring-slate-600/75'
                                }`}
                              >
                                {sub.assetCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
