import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  Shield,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { CredentialSummary } from '@artdock/shared';
import { api } from '../api/client';

export function VaultView() {
  const [items, setItems] = useState<CredentialSummary[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mcpHttpUrl, setMcpHttpUrl] = useState('http://127.0.0.1:3840/mcp');

  // Form
  const [keyName, setKeyName] = useState('');
  const [val, setVal] = useState('');
  const [groupName, setGroupName] = useState('生图 / 3D 服务');
  const [description, setDescription] = useState('');
  const [mcpVisible, setMcpVisible] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [list, h] = await Promise.all([api.listCredentials(), api.health()]);
    setItems(list);
    setMcpHttpUrl(h.mcpHttpUrl);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!keyName.trim() || !val.trim()) {
      setError('请填写 Key 名称与 Value 值');
      return;
    }
    try {
      await api.createCredential({
        key: keyName.trim(),
        value: val.trim(),
        groupName: groupName.trim() || '通用',
        description: description.trim(),
        mcpVisible,
      });
      setKeyName('');
      setVal('');
      setDescription('');
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleReveal = async (id: string) => {
    if (revealed[id] !== undefined) {
      const next = { ...revealed };
      delete next[id];
      setRevealed(next);
      return;
    }
    const res = await api.revealCredential(id);
    setRevealed((prev) => ({ ...prev, [id]: res.value }));
  };

  const copyValue = async (id: string) => {
    const plain = revealed[id] ?? (await api.revealCredential(id)).value;
    await navigator.clipboard.writeText(plain);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const toggleMcpVisible = async (item: CredentialSummary) => {
    await api.updateCredential(item.id, { mcpVisible: !item.mcpVisible });
    await load();
  };

  const handleDelete = async (item: CredentialSummary) => {
    if (!confirm(`确定删除凭证「${item.key}」吗？`)) return;
    await api.deleteCredential(item.id);
    await load();
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        artdock: {
          url: mcpHttpUrl,
        },
        'artdock-stdio': {
          command: 'node',
          args: ['packages/server/dist/mcp/stdio.js'],
        },
      },
    },
    null,
    2
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-b border-slate-800/70 bg-slate-950/40 px-7 py-5 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/10 ring-1 ring-amber-400/25"><KeyRound className="h-5 w-5 text-amber-300" /></span>
          <h1 className="text-lg font-semibold text-slate-100">第三方 API Key / 凭证中心</h1>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          采用本地 AES-256-GCM 加密存储 Key-Value 鉴权信息，仅供 AI 通过 MCP（<code className="text-brand-300">list_credentials</code> / <code className="text-brand-300">get_credential</code>）读取使用，不内置任何第三方服务调用工具。
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-7 py-6 space-y-6">
        {/* Create Form */}
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3"
        >
          <div className="text-sm font-semibold text-slate-200">新增 Key-Value 鉴权凭证</div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              type="text"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="Key 名称，如 MESHY_API_KEY"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
            />
            <input
              type="password"
              value={val}
              onChange={(e) => setVal(e.target.value)}
              placeholder="Value（API Key / Token / Secret）"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
            />
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="分组名称，如 2D 生图 / 3D 生成"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="用途说明（例如：用于 AI 生图或 3D 模型生成服务鉴权）"
              className="min-w-[240px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-brand-500 focus:outline-none"
            />
            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={mcpVisible}
                onChange={(e) => setMcpVisible(e.target.checked)}
                className="accent-brand-500"
              />
              允许 AI 通过 MCP 获取
            </label>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500"
            >
              <Plus className="h-4 w-4" />
              保存凭证
            </button>
          </div>
          {error && <div className="text-xs text-rose-400">{error}</div>}
        </form>

        {/* Credential Table */}
        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="border-b border-slate-800 px-5 py-3 text-xs font-semibold text-slate-300">
            已配置凭证（{items.length}）
          </div>
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Shield className="mb-2 h-8 w-8 opacity-40" />
              <p className="text-xs">暂无凭证，可在上方添加第三方 API Key</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {items.map((item) => {
                const plain = revealed[item.id];
                return (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[12px] text-slate-300">
                          {item.groupName}
                        </span>
                        <span className="font-mono text-sm font-semibold text-amber-300">{item.key}</span>
                        <button
                          onClick={() => toggleMcpVisible(item)}
                          className={`rounded-full px-2 py-0.5 text-[12px] font-medium transition ${
                            item.mcpVisible
                              ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                              : 'bg-slate-800 text-slate-500 hover:bg-slate-700'
                          }`}
                          title="点击切换是否允许 MCP 读取"
                        >
                          {item.mcpVisible ? 'MCP 可读' : 'MCP 已禁用'}
                        </button>
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs">
                        <span className="font-mono text-slate-400">
                          {plain !== undefined ? plain : item.maskedValue || '••••••'}
                        </span>
                        {item.description && <span className="text-slate-500">· {item.description}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => toggleReveal(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        title={plain !== undefined ? '隐藏明文' : '显示明文'}
                      >
                        {plain !== undefined ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                      <button
                        onClick={() => copyValue(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        title="复制 Value"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                        title="删除凭证"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* MCP Connection Guide */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Terminal className="h-4 w-4 text-brand-400" />
              AI 客户端 MCP 接入配置（支持 Streamable HTTP 与 Stdio）
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(mcpSnippet);
                setCopiedId('mcp-snippet');
                setTimeout(() => setCopiedId(null), 1600);
              }}
              className="flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              {copiedId === 'mcp-snippet' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              复制配置
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3.5 font-mono text-xs text-sky-300">
            {mcpSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
}
