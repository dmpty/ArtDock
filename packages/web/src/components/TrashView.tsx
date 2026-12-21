import { RotateCcw, Trash2 } from 'lucide-react';
import type { AssetSummary } from '@artdock/shared';
import { api, formatBytes } from '../api/client';

interface TrashViewProps {
  trashedAssets: AssetSummary[];
  onRefresh: () => void;
}

export function TrashView({ trashedAssets, onRefresh }: TrashViewProps) {
  const handleRestore = async (id: string) => {
    await api.restoreAsset(id);
    onRefresh();
  };

  const handlePermanentDelete = async (asset: AssetSummary) => {
    if (!confirm(`确定彻底删除「${asset.displayName}」吗？此操作不可撤销。`)) return;
    await api.permanentlyDeleteAsset(asset.id);
    onRefresh();
  };

  const handleEmpty = async () => {
    if (!confirm(`确定清空回收站中的全部 ${trashedAssets.length} 个资产吗？此操作不可撤销。`)) return;
    await api.emptyTrash();
    onRefresh();
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/70 bg-slate-950/40 px-7 py-5 backdrop-blur">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">回收站</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            软删除的托管资产会暂存于回收站目录，可随时还原；外部链接资产仅移出列表，不删除磁盘原文件。
          </p>
        </div>
        {trashedAssets.length > 0 && (
          <button
            onClick={handleEmpty}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/25"
          >
            <Trash2 className="h-4 w-4" />
            清空回收站 ({trashedAssets.length})
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-7 py-6">
        {trashedAssets.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 text-slate-500">
            <Trash2 className="mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">回收站为空</p>
          </div>
        ) : (
          <div className="space-y-2">
            {trashedAssets.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3"
              >
                <div className="min-w-0 flex-1 pr-4">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[12px] font-semibold uppercase text-slate-300">
                      {a.majorCategory}
                    </span>
                    <span className="truncate text-sm font-medium text-slate-100">{a.displayName}</span>
                    <span className="text-xs text-slate-500">({a.originalFilename})</span>
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[13px] text-slate-500">
                    <span>{formatBytes(a.fileSize)}</span>
                    <span>{a.storageMode === 'managed' ? '托管副本' : '外部路径引用'}</span>
                    {a.trashedAt && <span>删除时间：{new Date(a.trashedAt).toLocaleString()}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleRestore(a.id)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600/20 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    还原
                  </button>
                  <button
                    onClick={() => handlePermanentDelete(a)}
                    className="flex items-center gap-1 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    彻底删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
