import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Download,
  Eye,
  FolderMinus,
  FolderPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import type { AssetSummary, VirtualFolder } from '@artdock/shared';

interface ContextMenuProps {
  x: number;
  y: number;
  asset: AssetSummary;
  folders: VirtualFolder[];
  activeFolderId: string | null;
  onClose: () => void;
  onPreview: (asset: AssetSummary) => void;
  onToggleFolder: (folderId: string, asset: AssetSummary) => void;
  onCreateFolderAndAdd: (folderName: string, asset: AssetSummary) => Promise<void>;
  onRemoveFromCurrentFolder?: (folderId: string, asset: AssetSummary) => void;
  onExport: (asset: AssetSummary) => void;
  onTrash: (asset: AssetSummary) => void;
}

export function ContextMenu({
  x,
  y,
  asset,
  folders,
  activeFolderId,
  onClose,
  onPreview,
  onToggleFolder,
  onCreateFolderAndAdd,
  onRemoveFromCurrentFolder,
  onExport,
  onTrash,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [showAddSub, setShowAddSub] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  useEffect(() => {
    const handleDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  // Keep menu inside viewport
  const menuWidth = 224;
  const menuHeight = 240;
  const left = Math.min(x, window.innerWidth - menuWidth - 12);
  const top = Math.min(y, window.innerHeight - menuHeight - 12);
  const openSubLeft = left + menuWidth + 240 > window.innerWidth;

  const handleCreateSubmit = async () => {
    if (!newFolderName.trim()) return;
    await onCreateFolderAndAdd(newFolderName.trim(), asset);
    setNewFolderName('');
    setCreating(false);
    onClose();
  };

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="fixed z-50 w-56 rounded-xl border border-slate-700/90 bg-slate-900/95 p-1.5 text-sm text-slate-200 shadow-2xl backdrop-blur"
    >
      <button
        onClick={() => {
          onPreview(asset);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800"
      >
        <Eye className="h-4 w-4 text-indigo-400" />
        预览与编辑属性
      </button>

      {/* Nested submenu: 添加到 -> 选择文件夹或新建文件夹 */}
      <div
        className="relative"
        onMouseEnter={() => setShowAddSub(true)}
        onMouseLeave={() => {
          if (!creating) setShowAddSub(false);
        }}
      >
        <button
          onClick={() => setShowAddSub((v) => !v)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800"
        >
          <span className="flex items-center gap-2.5">
            <FolderPlus className="h-4 w-4 text-emerald-400" />
            添加到文件夹
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        </button>

        {showAddSub && (
          <div
            className={`absolute top-0 z-50 w-60 rounded-xl border border-slate-700/90 bg-slate-900/98 p-1.5 shadow-2xl ${
              openSubLeft ? 'right-full mr-1' : 'left-full ml-1'
            }`}
          >
            <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
              虚拟文件夹（可多选，不动原文件）
            </div>
            <div className="max-h-52 overflow-y-auto">
              {folders.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-slate-500">暂无自定义文件夹</div>
              ) : (
                folders.map((folder) => {
                  const inside = asset.folderIds.includes(folder.id);
                  return (
                    <button
                      key={folder.id}
                      onClick={() => onToggleFolder(folder.id, asset)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-800"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: folder.color }}
                        />
                        <span className="truncate">{folder.name}</span>
                      </span>
                      {inside && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-1 border-t border-slate-800 pt-1">
              {creating ? (
                <div className="flex items-center gap-1 p-1">
                  <input
                    autoFocus
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateSubmit();
                    }}
                    placeholder="输入新文件夹名..."
                    className="min-w-0 flex-1 rounded-md border border-indigo-500 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:outline-none"
                  />
                  <button
                    onClick={handleCreateSubmit}
                    className="rounded-md bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    确定
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setCreating(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-indigo-300 hover:bg-indigo-500/15"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建文件夹并添加...
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {activeFolderId && onRemoveFromCurrentFolder && (
        <button
          onClick={() => {
            onRemoveFromCurrentFolder(activeFolderId, asset);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-amber-300 hover:bg-amber-500/10"
        >
          <FolderMinus className="h-4 w-4" />
          从当前文件夹移除
        </button>
      )}

      <div className="my-1 border-t border-slate-800" />

      <button
        onClick={() => {
          onExport(asset);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-800"
      >
        <Download className="h-4 w-4 text-sky-400" />
        导出 / 另存为...
      </button>

      <button
        onClick={() => {
          onTrash(asset);
          onClose();
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-rose-400 hover:bg-rose-500/15"
      >
        <Trash2 className="h-4 w-4" />
        移入回收站
      </button>
    </div>
  );
}
