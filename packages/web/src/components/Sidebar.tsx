import { useState } from 'react';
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
import {
  MAJOR_CATEGORIES,
  type MajorCategory,
  type SubcategoryRecord,
  type VirtualFolder,
} from '@artdock/shared';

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
  onCreateFolder: (name: string, color: string) => Promise<void>;
  onDeleteFolder: (folder: VirtualFolder) => Promise<void>;
  onOpenCategoryManager: () => void;
}

const MAJOR_ICONS: Record<MajorCategory, typeof ImageIcon> = {
  '2d': ImageIcon,
  '3d': Box,
  video: Film,
  audio: Music,
};

const FOLDER_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6', '#f43f5e'];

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
  onOpenCategoryManager,
}: SidebarProps) {
  const [expandedMajors, setExpandedMajors] = useState<Record<string, boolean>>({
    '2d': true,
    '3d': true,
    video: false,
    audio: false,
  });
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);

  const toggleMajor = (id: MajorCategory) => {
    setExpandedMajors((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const submitNewFolder = async () => {
    if (!newFolderName.trim()) return;
    await onCreateFolder(newFolderName.trim(), newFolderColor);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const isAllAssets =
    section === 'library' && !filter.majorCategory && !filter.subcategoryId && !filter.folderId;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950/90">
      {/* Brand Header */}
      <div className="flex items-center gap-2.5 border-b border-slate-800/80 px-4 py-3.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 font-bold text-white shadow-lg shadow-indigo-500/20">
          A
        </div>
        <div>
          <div className="text-sm font-bold tracking-tight text-slate-100">ArtDock</div>
          <div className="text-[10px] text-slate-400">本地美术资产与 MCP 画板</div>
        </div>
      </div>

      {/* Primary Navigation */}
      <div className="space-y-1 border-b border-slate-800/80 p-2.5">
        <button
          onClick={() => {
            onSelectSection('library');
            onSelectFilter({});
          }}
          className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
            isAllAssets
              ? 'bg-indigo-600 text-white'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <LayoutGrid className="h-4 w-4" />
            全部美术资产
          </span>
          <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px]">{totalAssetCount}</span>
        </button>

        <button
          onClick={() => onSelectSection('artboard')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
            section === 'artboard'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <Palette className="h-4 w-4" />
          画板与 AI 演示工作区
        </button>

        <button
          onClick={() => onSelectSection('vault')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
            section === 'vault'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <KeyRound className="h-4 w-4" />
          API Key 凭证中心
        </button>

        <button
          onClick={() => onSelectSection('integrations')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
            section === 'integrations'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <Plug className="h-4 w-4" />
          AI 接入 (MCP & Skill)
        </button>

        <button
          onClick={() => onSelectSection('trash')}
          className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
            section === 'trash'
              ? 'bg-rose-600/85 text-white'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <Trash2 className="h-4 w-4" />
            回收站
          </span>
          {trashCount > 0 && (
            <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
              {trashCount}
            </span>
          )}
        </button>
      </div>

      {/* Scrollable Categories & Virtual Folders */}
      <div className="flex-1 space-y-5 overflow-y-auto p-3">
        {/* Categories Tree */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              资产分类
            </span>
            <button
              onClick={onOpenCategoryManager}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              title="管理自定义小类"
            >
              <Settings2 className="h-3 w-3" />
              管理
            </button>
          </div>

          <div className="space-y-0.5">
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
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'text-slate-300 hover:bg-slate-900'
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
                      className="flex flex-1 items-center justify-between py-1.5 text-left text-xs font-medium"
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5 opacity-80" />
                        {major.name}
                      </span>
                      <span className="text-[10px] text-slate-500">{majorCount}</span>
                    </button>
                  </div>

                  {expanded && (
                    <div className="mt-0.5 ml-5 space-y-0.5 border-l border-slate-800 pl-2">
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
                            className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs transition ${
                              active
                                ? 'bg-indigo-600/25 font-medium text-indigo-200'
                                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{sub.name}</span>
                            {(sub.assetCount ?? 0) > 0 && (
                              <span className="ml-2 text-[10px] text-slate-500">{sub.assetCount}</span>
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

        {/* Custom Virtual Folders */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              虚拟文件夹（不改原文件）
            </span>
            <button
              onClick={() => setCreatingFolder((v) => !v)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-300"
              title="新建虚拟文件夹"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>

          {creatingFolder && (
            <div className="mb-2 space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5">
              <input
                autoFocus
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitNewFolder();
                }}
                placeholder="输入文件夹名称..."
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex items-center justify-between">
                <div className="flex gap-1">
                  {FOLDER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewFolderColor(c)}
                      className={`h-4 w-4 rounded-full border-2 ${
                        newFolderColor === c ? 'border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button
                  onClick={submitNewFolder}
                  className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                >
                  创建
                </button>
              </div>
            </div>
          )}

          {folders.length === 0 ? (
            <div className="px-2 py-1.5 text-[11px] text-slate-600">
              暂无文件夹，可点击右上角新建或在资产卡片上右键「添加到文件夹」
            </div>
          ) : (
            <div className="space-y-0.5">
              {folders.map((folder) => {
                const active = section === 'library' && filter.folderId === folder.id;
                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-xs transition ${
                      active
                        ? 'bg-indigo-600/25 text-indigo-200'
                        : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <button
                      onClick={() => {
                        onSelectSection('library');
                        onSelectFilter({ folderId: folder.id });
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0" style={{ color: folder.color }} />
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] text-slate-500">{folder.assetCount}</span>
                      <button
                        onClick={() => onDeleteFolder(folder)}
                        className="hidden rounded p-0.5 text-slate-500 hover:text-rose-400 group-hover:block"
                        title="删除虚拟文件夹（不删原文件）"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
