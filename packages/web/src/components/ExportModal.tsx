import { useState } from 'react';
import { CheckCircle2, Download, FolderOutput, X } from 'lucide-react';
import type { AssetSummary } from '@artdock/shared';
import { api, assetFileUrl } from '../api/client';

interface ExportModalProps {
  asset: AssetSummary;
  onClose: () => void;
}

export function ExportModal({ asset, onClose }: ExportModalProps) {
  const [useDisplayName, setUseDisplayName] = useState(true);
  const [destinationPath, setDestinationPath] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleBrowserDownload = () => {
    const a = document.createElement('a');
    a.href = assetFileUrl(asset.id, { download: true, useDisplayName });
    a.download = useDisplayName ? `${asset.displayName}${asset.ext}` : asset.originalFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleLocalExport = async () => {
    setError(null);
    setStatus(null);
    if (!destinationPath.trim()) {
      setError('请输入目标目录或目标文件完整路径');
      return;
    }
    setBusy(true);
    try {
      const res = await api.exportLocalAsset(
        asset.id,
        destinationPath.trim().replace(/^["']|["']$/g, ''),
        useDisplayName
      );
      setStatus(`已成功另存为：${res.exportedPath}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="w-full max-w-lg animate-pop-in rounded-2xl border border-slate-700/60 bg-slate-900 shadow-2xl shadow-black/50">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-100">导出 / 另存为</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">
            <div className="font-medium text-slate-100">{asset.displayName}</div>
            <div className="mt-1 text-slate-400">原始文件名：{asset.originalFilename}</div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={useDisplayName}
              onChange={(e) => setUseDisplayName(e.target.checked)}
              className="rounded border-slate-600 bg-slate-950 accent-brand-500"
            />
            使用应用内显示名作为导出文件名（{asset.displayName}
            {asset.ext}）
          </label>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <div className="mb-2 text-xs font-semibold text-slate-300">方式一：浏览器直接另存为</div>
            <button
              onClick={handleBrowserDownload}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500"
            >
              <Download className="h-4 w-4" />
              下载文件到本地
            </button>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-300">方式二：直接复制到本机指定路径 / 目录</div>
            <input
              type="text"
              value={destinationPath}
              onChange={(e) => setDestinationPath(e.target.value)}
              placeholder={`例如 E:\\GameProject\\Assets\\UI\\ 或 E:\\export\\icon.png`}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-brand-500 focus:outline-none"
            />
            <button
              disabled={busy}
              onClick={handleLocalExport}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-brand-500/60 bg-brand-500/15 px-4 py-2 text-sm font-medium text-brand-200 hover:bg-brand-500/25 disabled:opacity-50"
            >
              <FolderOutput className="h-4 w-4" />
              {busy ? '导出中...' : '另存为到该本地路径'}
            </button>
          </div>

          {status && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-all">{status}</span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
