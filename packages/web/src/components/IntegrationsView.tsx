import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Download,
  Plug,
  RefreshCw,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  IntegrationDoctorReport,
  IntegrationTarget,
  McpTransportMode,
} from '@artdock/shared';
import { api } from '../api/client';

export function IntegrationsView() {
  const [report, setReport] = useState<IntegrationDoctorReport | null>(null);
  const [transport, setTransport] = useState<McpTransportMode>('stdio');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [handshake, setHandshake] = useState<{
    ok: boolean;
    transport: McpTransportMode;
    toolCount: number;
    latencyMs: number;
    error?: string;
  } | null>(null);

  const loadStatus = async () => {
    const r = await api.getIntegrationStatus();
    setReport(r);
  };

  useEffect(() => {
    loadStatus().catch((err) => setMessage({ type: 'err', text: (err as Error).message }));
  }, []);

  const handleInstall = async (targets: IntegrationTarget[], key: string) => {
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await api.installIntegrations(targets, transport);
      setReport(res.report);
      const warnText = res.warnings.length ? `（提示：${res.warnings.join('；')}）` : '';
      setMessage({
        type: 'ok',
        text: `已完成 ${targets.join(' + ')} 的 MCP (${transport}) 与 Skill 一键安装${warnText}。若客户端已打开，刷新或重启后立即生效。`,
      });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleUninstall = async (targets: IntegrationTarget[], key: string) => {
    if (!confirm(`确定从 ${targets.join(' / ')} 卸载 ArtDock 的 MCP 配置与 Skill 吗？`)) return;
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await api.uninstallIntegrations(targets);
      setReport(res.report);
      setMessage({ type: 'ok', text: `已从 ${targets.join(' + ')} 干净卸载 ArtDock MCP 与 Skill。` });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestHandshake = async () => {
    setBusyKey('test-mcp');
    setHandshake(null);
    try {
      const res = await api.testMcpHandshake(transport);
      setHandshake(res);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 bg-slate-950/40 px-7 py-5 backdrop-blur">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500/10 ring-1 ring-brand-500/25"><Plug className="h-5 w-5 text-brand-300" /></span>
            <h1 className="text-lg font-semibold text-slate-100">AI 接入中心（MCP & Skill）</h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            一键为 Antigravity（原生插件包）与 Codex（全局 config.toml + Skill）安装或更新 ArtDock MCP 与配套工作流 Skill，安全备份且不影响已有配置。
          </p>
        </div>

        <button
          onClick={() => loadStatus().catch(() => {})}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          刷新检测
        </button>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-7 py-6">
        {/* Environment Health Strip */}
        {report && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[13px] text-slate-500">Node 运行时</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100">{report.nodeVersion}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[13px] text-slate-500">Stdio MCP 入口</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                {report.stdioScriptExists ? (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> 已就绪
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-rose-400">
                    <XCircle className="h-4 w-4" /> 需先运行 build
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[13px] text-slate-500">配套 Skill 源包</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                {report.skillSourceExists ? (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> 1 主 Skill + 3 手册
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-rose-400">
                    <XCircle className="h-4 w-4" /> 缺失
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[13px] text-slate-500">HTTP MCP 端点</div>
              <div className="mt-1 truncate font-mono text-xs text-sky-300" title={report.mcpHttpUrl}>
                {report.mcpHttpUrl}
              </div>
            </div>
          </div>
        )}

        {/* Transport Selector + Batch Actions */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-100">选择 MCP 传输模式</div>
              <p className="mt-0.5 text-xs text-slate-400">
                推荐使用默认 Stdio（无需常驻进程，打开 Web 时仍自动实时同步画板）；也可切换为 Streamable HTTP。
              </p>
            </div>
            <div className="flex rounded-xl border border-slate-700 bg-slate-950 p-1">
              <button
                onClick={() => setTransport('stdio')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  transport === 'stdio'
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Stdio（默认推荐）
              </button>
              <button
                onClick={() => setTransport('http')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  transport === 'http'
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Streamable HTTP
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              disabled={busyKey !== null}
              onClick={() => handleInstall(['antigravity', 'codex'], 'install-all')}
              className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow transition hover:bg-brand-500 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {busyKey === 'install-all'
                ? '安装中...'
                : `一键安装到全部客户端（Antigravity + Codex / ${transport.toUpperCase()}）`}
            </button>

            <button
              disabled={busyKey !== null}
              onClick={handleTestHandshake}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <Activity className="h-4 w-4 text-emerald-400" />
              {busyKey === 'test-mcp' ? '正在握手测试...' : `测试 MCP (${transport}) 连通性`}
            </button>
          </div>

          {handshake && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs ${
                handshake.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              {handshake.ok
                ? `✓ MCP (${handshake.transport}) 握手成功！已发现 ${handshake.toolCount} 个 ArtDock 工具（耗时 ${handshake.latencyMs}ms）。`
                : `✗ MCP (${handshake.transport}) 握手失败：${handshake.error}`}
            </div>
          )}

          {message && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs ${
                message.type === 'ok'
                  ? 'border-brand-500/40 bg-brand-500/10 text-brand-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              }`}
            >
              {message.text}
            </div>
          )}
        </div>

        {/* Client Cards: Antigravity + Codex */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(report?.clients ?? []).map((client) => (
            <div
              key={client.target}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-brand-400" />
                    <h2 className="text-sm font-semibold text-slate-100">{client.label}</h2>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${
                      client.detected
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {client.detected ? '已探测到本机目录' : '首次安装将自动创建目录'}
                  </span>
                </div>

                <p className="mt-1.5 text-xs text-slate-400">{client.notes}</p>

                <div className="mt-4 space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">MCP 配置</span>
                    {client.mcpInstalled ? (
                      <span className="font-medium text-emerald-400">
                        ✓ 已安装 ({client.mcpTransport?.toUpperCase()})
                      </span>
                    ) : (
                      <span className="text-slate-500">未安装</span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[12px] text-slate-500" title={client.mcpPath}>
                    {client.mcpPath}
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
                    <span className="text-slate-400">ArtDock Skill</span>
                    {client.skillInstalled ? (
                      <span className="font-medium text-emerald-400">✓ 已安装</span>
                    ) : (
                      <span className="text-slate-500">未安装</span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[12px] text-slate-500" title={client.skillPath}>
                    {client.skillPath}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button
                  disabled={busyKey !== null}
                  onClick={() => handleInstall([client.target], `install-${client.target}`)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-600/90 px-3 py-2 text-xs font-medium text-white hover:bg-brand-500 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busyKey === `install-${client.target}`
                    ? '处理中...'
                    : client.mcpInstalled || client.skillInstalled
                      ? `更新为 ${transport.toUpperCase()} 并同步 Skill`
                      : `一键安装 (${transport.toUpperCase()})`}
                </button>
                {(client.mcpInstalled || client.skillInstalled) && (
                  <button
                    disabled={busyKey !== null}
                    onClick={() => handleUninstall([client.target], `uninstall-${client.target}`)}
                    className="flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    卸载
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* CLI Cheatsheet */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Terminal className="h-4 w-4 text-brand-400" />
            命令行一键安装 / 体检（与上方按钮使用同一套逻辑）
          </div>
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3.5 font-mono text-xs text-sky-300 leading-relaxed">
{`# 一键安装到 Antigravity + Codex（默认 Stdio）
npm run setup

# 仅安装到指定客户端，或切换为 Streamable HTTP 模式
npm run setup -- --target antigravity --transport stdio
npm run setup -- --target codex --transport http

# 环境自检 + 实际 MCP 握手测试
npm run setup -- --doctor

# 干净卸载
npm run setup -- --uninstall`}
          </pre>
        </div>
      </div>
    </div>
  );
}
