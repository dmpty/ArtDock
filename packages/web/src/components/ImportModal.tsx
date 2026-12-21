import { useState } from 'react';
import { FolderPlus, HardDrive, Link2, Upload, X } from 'lucide-react';
import {
  MAJOR_CATEGORIES,
  type MajorCategory,
  type StorageMode,
  type SubcategoryRecord,
  type VirtualFolder,
} from '@artdock/shared';
import { api } from '../api/client';

interface ImportModalProps {
  subcategories: SubcategoryRecord[];
  folders: VirtualFolder[];
  defaultMajor?: MajorCategory;
  defaultSubcategoryId?: string;
  defaultFolderId?: string;
  onClose: () => void;
  onImported: () => void;
}

export function ImportModal({
  subcategories,
  folders,
  defaultMajor,
  defaultSubcategoryId,
  defaultFolderId,
  onClose,
  onImported,
}: ImportModalProps) {
  const [tab, setTab] = useState<'upload' | 'local'>('upload');
  const [files, setFiles] = useState<File[]>([]);
  const [localPathsText, setLocalPathsText] = useState('');
  const [storageMode, setStorageMode] = useState<StorageMode>('managed');
  const [majorCategory, setMajorCategory] = useState<MajorCategory | ''>(defaultMajor ?? '');
  const [subcategoryId, setSubcategoryId] = useState<string>(defaultSubcategoryId ?? '');
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>(
    defaultFolderId ? [defaultFolderId] : []
  );
  const [tagsText, setTagsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleSubs = majorCategory
    ? subcategories.filter((s) => s.majorCategory === majorCategory && !s.isHidden)
    : subcategories.filter((s) => !s.isHidden);

  const toggleFolder = (id: string) => {
    setSelectedFolderIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const tags = tagsText
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (tab === 'upload') {
        if (files.length === 0) throw new Error('请先选择或拖入要导入的文件');
        await api.uploadAssets(files, {
          majorCategory: majorCategory || undefined,
          subcategoryId: subcategoryId || undefined,
          folderIds: selectedFolderIds,
          tags,
        });
      } else {
        const sourcePaths = localPathsText
          .split(/\r?\n/)
          .map((s) => s.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
        if (sourcePaths.length === 0) throw new Error('请输入至少一个本地文件绝对路径');
        await api.importLocalAssets({
          sourcePaths,
          storageMode,
          majorCategory: majorCategory || undefined,
          subcategoryId: subcategoryId || undefined,
          folderIds: selectedFolderIds,
          tags,
        });
      }
      onImported();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden animate-pop-in rounded-2xl border border-slate-700/60 bg-slate-900 shadow-2xl shadow-black/50">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-100">导入本地美术资产</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-800 bg-slate-950/50 px-5 pt-2">
          <button
            onClick={() => setTab('upload')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === 'upload'
                ? 'border-brand-500 text-brand-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Upload className="h-4 w-4" />
            上传 / 拖拽文件（托管复制）
          </button>
          <button
            onClick={() => setTab('local')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === 'local'
                ? 'border-brand-500 text-brand-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <HardDrive className="h-4 w-4" />
            本地绝对路径导入（托管 / 外部引用）
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {tab === 'upload' ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/60 p-6 text-center transition hover:border-brand-500/70">
              <Upload className="mb-2 h-8 w-8 text-brand-400" />
              <p className="text-sm font-medium text-slate-200">点击选择文件，支持多选（2D / 3D / 视频 / 音频）</p>
              <p className="mt-1 text-xs text-slate-400">
                文件将安全复制到 ArtDock 本地托管库中，不修改原文件
              </p>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
              {files.length > 0 && (
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {files.map((f, idx) => (
                    <span
                      key={idx}
                      className="rounded-md bg-brand-500/20 px-2 py-0.5 text-xs text-brand-200"
                    >
                      {f.name}
                    </span>
                  ))}
                </div>
              )}
            </label>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  本地文件绝对路径（每行一个路径，支持拖入/粘贴带引号的路径）
                </label>
                <textarea
                  rows={4}
                  value={localPathsText}
                  onChange={(e) => setLocalPathsText(e.target.value)}
                  placeholder={`E:\\Assets\\Icons\\sword_fire.png\nE:\\Assets\\Models\\knight.glb`}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-brand-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setStorageMode('managed')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    storageMode === 'managed'
                      ? 'border-brand-500 bg-brand-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" />
                  <div>
                    <div className="text-xs font-semibold text-slate-100">托管复制（推荐）</div>
                    <div className="mt-0.5 text-[13px] text-slate-400">
                      复制到 ArtDock 资产库目录，回收站与引用完全稳定
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setStorageMode('linked')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    storageMode === 'linked'
                      ? 'border-brand-500 bg-brand-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <div>
                    <div className="text-xs font-semibold text-slate-100">外部路径链接（不复制）</div>
                    <div className="mt-0.5 text-[13px] text-slate-400">
                      仅记录磁盘原路径，节省空间，不改动原文件
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">大类（留空则按扩展名自动识别）</label>
              <select
                value={majorCategory}
                onChange={(e) => {
                  setMajorCategory(e.target.value as MajorCategory | '');
                  setSubcategoryId('');
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
              >
                <option value="">自动识别</option>
                {MAJOR_CATEGORIES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">小类</label>
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none"
              >
                <option value="">自动默认小类</option>
                {visibleSubs.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.majorCategory.toUpperCase()}] {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">初始标签（逗号或空格分隔）</label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="例如：主界面, 赛博朋克, 技能图标"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-brand-500 focus:outline-none"
            />
          </div>

          {folders.length > 0 && (
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-400">
                <FolderPlus className="h-3.5 w-3.5" />
                同时加入到虚拟文件夹（可多选）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {folders.map((f) => {
                  const active = selectedFolderIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleFolder(f.id)}
                      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                        active
                          ? 'border-brand-400 bg-brand-500/20 text-brand-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: f.color }} />
                      {f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3.5">
          <button
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            取消
          </button>
          <button
            disabled={submitting}
            onClick={handleSubmit}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-500 disabled:opacity-50"
          >
            {submitting ? '导入中...' : '开始导入'}
          </button>
        </div>
      </div>
    </div>
  );
}
