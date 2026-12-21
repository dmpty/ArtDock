import { useEffect, useState } from 'react';
import { Eye, EyeOff, Plus, Trash2, X } from 'lucide-react';
import { MAJOR_CATEGORIES, type MajorCategory, type SubcategoryRecord } from '@artdock/shared';
import { api } from '../api/client';

interface CategoryManagerModalProps {
  onClose: () => void;
  onChanged: () => void;
}

export function CategoryManagerModal({ onClose, onChanged }: CategoryManagerModalProps) {
  const [activeMajor, setActiveMajor] = useState<MajorCategory>('2d');
  const [subcategories, setSubcategories] = useState<SubcategoryRecord[]>([]);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reload = async () => {
    const res = await api.listCategories(true);
    setSubcategories(res.subcategories);
  };

  useEffect(() => {
    reload().catch(() => {});
  }, []);

  const filtered = subcategories.filter((s) => s.majorCategory === activeMajor);

  const handleAdd = async () => {
    setError(null);
    if (!newName.trim()) return;
    try {
      await api.createSubcategory({
        majorCategory: activeMajor,
        name: newName.trim(),
        description: newDesc.trim(),
      });
      setNewName('');
      setNewDesc('');
      await reload();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleToggleHidden = async (sub: SubcategoryRecord) => {
    await api.updateSubcategory(sub.id, { isHidden: !sub.isHidden });
    await reload();
    onChanged();
  };

  const handleDelete = async (sub: SubcategoryRecord) => {
    setError(null);
    try {
      await api.deleteSubcategory(sub.id);
      await reload();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center animate-fade-in bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden animate-pop-in rounded-2xl border border-slate-700/60 bg-slate-900 shadow-2xl shadow-black/50">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-100">管理资产细分小类</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-800 bg-slate-950/60 px-5 py-2.5">
          {MAJOR_CATEGORIES.map((m) => (
            <button
              key={m.id}
              onClick={() => setActiveMajor(m.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeMajor === m.id
                  ? 'bg-brand-600 text-white'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-5">
          {filtered.map((sub) => (
            <div
              key={sub.id}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                sub.isHidden
                  ? 'border-slate-800/60 bg-slate-950/40 opacity-55'
                  : 'border-slate-800 bg-slate-950/80'
              }`}
            >
              <div className="min-w-0 flex-1 pr-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-slate-100">{sub.name}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[12px] text-slate-400">
                    {sub.isBuiltin ? '内置' : '自定义'}
                  </span>
                  <span className="text-[13px] text-slate-500">{sub.assetCount ?? 0} 个资产</span>
                </div>
                {sub.description && <p className="mt-0.5 truncate text-xs text-slate-400">{sub.description}</p>}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleToggleHidden(sub)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                  title={sub.isHidden ? '恢复显示' : '隐藏此小类'}
                >
                  {sub.isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
                {!sub.isBuiltin && (
                  <button
                    onClick={() => handleDelete(sub)}
                    className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                    title="删除自定义小类"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-800 bg-slate-950/70 p-4">
          {error && <div className="mb-2 text-xs text-rose-400">{error}</div>}
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="新增自定义小类名称，如：卡牌边框"
              className="w-48 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="用途说明（可选）"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
            />
            <button
              onClick={handleAdd}
              className="flex items-center gap-1 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-500"
            >
              <Plus className="h-4 w-4" />
              新增小类
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
