import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FolderSearch,
  Plug,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AutoIngestStatus,
  IntegrationDoctorReport,
  IntegrationTarget,
  McpTransportMode,
  UnarchivedAssetCandidate,
} from '@artdock/shared';
import { api, formatBytes } from '../api/client';

export function IntegrationsView() {
  const [report, setReport] = useState<IntegrationDoctorReport | null>(null);
  const [autoIngest, setAutoIngest] = useState<AutoIngestStatus | null>(null);
  const [transport, setTransport] = useState<McpTransportMode>('stdio');
  const [installRules, setInstallRules] = useState(true);
  const [installHooks, setInstallHooks] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [handshake, setHandshake] = useState<{
    ok: boolean;
    transport: McpTransportMode;
    toolCount: number;
    latencyMs: number;
    error?: string;
  } | null>(null);

  // Auto-ingest whitelist & missed asset backfill state
  const [newWatchDir, setNewWatchDir] = useState('');
  const [missedList, setMissedList] = useState<UnarchivedAssetCandidate[] | null>(null);
  const [selectedMissed, setSelectedMissed] = useState<Record<string, boolean>>({});

  const loadAll = async () => {
    const [r, ai] = await Promise.all([api.getIntegrationStatus(), api.getAutoIngestStatus()]);
    setReport(r);
    setAutoIngest(ai);
  };

  useEffect(() => {
    loadAll().catch((err) => setMessage({ type: 'err', text: (err as Error).message }));
  }, []);

  const handleInstall = async (targets: IntegrationTarget[], key: string) => {
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await api.installIntegrations(targets, transport, {
        installRules,
        installHooks,
      });
      setReport(res.report);
      const warnText = res.warnings.length ? `（提示：${res.warnings.join('；')}）` : '';
      setMessage({
        type: 'ok',
        text: `已完成 ${targets.join(' + ')} 的 MCP (${transport})、Skill${installRules ? '、全局规则' : ''}${installHooks ? '、防遗漏 Hook' : ''} 同步安装${warnText}。若客户端已打开，刷新或重启后立即在任意工作区生效。`,
      });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleUninstall = async (targets: IntegrationTarget[], key: string) => {
    if (!confirm(`确定从 ${targets.join(' / ')} 卸载 ArtDock 的 MCP、Skill、全局规则与 Hook 吗？（不会删除已有资产数据与其他配置）`)) {
      return;
    }
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await api.uninstallIntegrations(targets);
      setReport(res.report);
      setMessage({ type: 'ok', text: `已从 ${targets.join(' + ')} 干净卸载 ArtDock 集成配置。` });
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

  const handleToggleAutoIngest = async (enabled: boolean) => {
    setBusyKey('auto-ingest-toggle');
    try {
      const next = await api.updateAutoIngestConfig({ enabled });
      setAutoIngest(next);
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddWatchDir = async (dirPath: string) => {
    const clean = dirPath.trim();
    if (!clean || !autoIngest) return;
    setBusyKey('auto-ingest-dir');
    try {
      const nextDirs = Array.from(new Set([...autoIngest.config.watchDirs, clean]));
      const next = await api.updateAutoIngestConfig({ watchDirs: nextDirs });
      setAutoIngest(next);
      setNewWatchDir('');
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveWatchDir = async (dirPath: string) => {
    if (!autoIngest) return;
    setBusyKey('auto-ingest-dir');
    try {
      const nextDirs = autoIngest.config.watchDirs.filter((d) => d !== dirPath);
      const next = await api.updateAutoIngestConfig({ watchDirs: nextDirs });
      setAutoIngest(next);
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleScanMissed = async () => {
    setBusyKey('scan-missed');
    setMessage(null);
    try {
      const dirs = autoIngest?.config.watchDirs.length
        ? autoIngest.config.watchDirs
        : autoIngest?.recommendedDirs.filter((d) => d.exists).map((d) => d.path);
      const res = await api.scanUnarchivedAssets(dirs);
      setMissedList(res.candidates);
      const sel: Record<string, boolean> = {};
      for (const c of res.candidates) sel[c.filePath] = true;
      setSelectedMissed(sel);
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleBackfillSelected = async () => {
    if (!missedList) return;
    const paths = missedList.filter((c) => selectedMissed[c.filePath]).map((c) => c.filePath);
    if (paths.length === 0) return;
    setBusyKey('backfill');
    setMessage(null);
    try {
      const res = await api.ingestUnarchivedAssets(paths);
      setAutoIngest(res.status);
      setMissedList((prev) => (prev ? prev.filter((c) => !paths.includes(c.filePath)) : null));
      setMessage({
        type: 'ok',
        text: `已完成补录：共处理 ${res.ingested.length} 个未入库资产并归入托管库。`,
      });
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 bg-slate-950/40 px-7 py-5 backdrop-blur">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500/10 ring-1 ring-brand-500/25">
              <Plug className="h-5 w-5 text-brand-300" />
            </span>
            <h1 className="text-lg font-semibold text-slate-100">AI 接入中心（MCP · Skill · 自动归档）</h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            一键为 Antigravity 与 Codex 部署跨工作区 MCP、全生命周期 Skill、全局触发规则与防遗漏 Stop Hook，安全备份且不影响已有配置。
          </p>
        </div>

        <button
          onClick={() => loadAll().catch(() => {})}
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
              <div className="text-[13px] text-slate-500">Stdio MCP / Hook 脚本</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                {report.stdioScriptExists && report.hookScriptExists ? (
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
                    <CheckCircle2 className="h-4 w-4" /> v{report.latestSkillVersion}（1 主 + 4 手册）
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

        {/* Transport Selector + Automation Options + Batch Actions */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-100">安装选项与 MCP 传输模式</div>
              <p className="mt-0.5 text-xs text-slate-400">
                推荐默认开启全局触发规则与防遗漏 Hook，确保在任意工作区使用内置 ImageGen 时也能自动入库 ArtDock。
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

          <div className="flex flex-wrap gap-5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-3 text-xs text-slate-300">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={installRules}
                onChange={(e) => setInstallRules(e.target.checked)}
                className="accent-brand-500"
              />
              <span>
                安装全局触发规则（<code className="text-slate-400">AGENTS.md</code>，标记块可控卸载）
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={installHooks}
                onChange={(e) => setInstallHooks(e.target.checked)}
                className="accent-brand-500"
              />
              <span>
                安装防遗漏 Stop Hook（生成图片未入库时自动提醒补录，fail-open）
              </span>
            </label>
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
                : `一键安装 / 升级全部客户端（Antigravity + Codex / ${transport.toUpperCase()}）`}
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
          {(report?.clients ?? []).map((client) => {
            const hasUpdates =
              client.skillOutdated || client.globalRuleOutdated || client.hookOutdated;
            return (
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
                    <div className="flex items-center gap-1.5">
                      {hasUpdates && (
                        <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          <AlertTriangle className="h-3 w-3" /> 有新版本
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[12px] font-medium ${
                          client.detected
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {client.detected ? '已探测到目录' : '首次安装自动创建'}
                      </span>
                    </div>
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
                    <div className="truncate font-mono text-[11px] text-slate-500" title={client.mcpPath}>
                      {client.mcpPath}
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
                      <span className="text-slate-400">ArtDock Skill</span>
                      {client.skillInstalled ? (
                        <span
                          className={`font-medium ${
                            client.skillOutdated ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          ✓ v{client.installedSkillVersion}
                          {client.skillOutdated ? `（可更新至 v${client.latestSkillVersion}）` : '（最新）'}
                        </span>
                      ) : (
                        <span className="text-slate-500">未安装</span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-500" title={client.skillPath}>
                      {client.skillPath}
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
                      <span className="text-slate-400">全局触发规则</span>
                      {client.globalRuleInstalled ? (
                        <span
                          className={`font-medium ${
                            client.globalRuleOutdated ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          ✓ v{client.globalRuleVersion}
                          {client.globalRuleOutdated ? '（有更新）' : '（最新）'}
                        </span>
                      ) : (
                        <span className="text-slate-500">未启用</span>
                      )}
                    </div>
                    <div
                      className="truncate font-mono text-[11px] text-slate-500"
                      title={client.globalRulePath}
                    >
                      {client.globalRulePath}
                    </div>

                    <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2">
                      <span className="text-slate-400">防遗漏 Stop Hook</span>
                      {client.hookInstalled ? (
                        <span
                          className={`font-medium ${
                            client.hookOutdated ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          ✓ v{client.hookVersion}
                          {client.hookOutdated ? '（有更新）' : '（最新）'}
                        </span>
                      ) : (
                        <span className="text-slate-500">未启用</span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[11px] text-slate-500" title={client.hookPath}>
                      {client.hookPath}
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
                        ? `同步更新 (${transport.toUpperCase()})`
                        : `一键安装 (${transport.toUpperCase()})`}
                  </button>
                  {(client.mcpInstalled ||
                    client.skillInstalled ||
                    client.globalRuleInstalled ||
                    client.hookInstalled) && (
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
            );
          })}
        </div>

        {/* Optional Auto-Ingest Whitelist Watcher & Missed Asset Backfill */}
        {autoIngest && (
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  可选后台目录监听与遗漏补录（仅白名单目录）
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  默认关闭，绝不扫描全盘或无关目录。仅对显式加入白名单的生成目录做写入完成检测、SHA-256 去重与离线补录。
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  disabled={busyKey !== null}
                  checked={autoIngest.config.enabled}
                  onChange={(e) => handleToggleAutoIngest(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>{autoIngest.config.enabled ? '后台监听已开启' : '后台监听已关闭（默认）'}</span>
              </label>
            </div>

            {/* Recommended directories */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">快捷添加推荐目录：</span>
              {autoIngest.recommendedDirs.map((rec) => {
                const alreadyAdded = autoIngest.config.watchDirs.includes(rec.path);
                return (
                  <button
                    key={rec.path}
                    disabled={busyKey !== null || alreadyAdded}
                    onClick={() => handleAddWatchDir(rec.path)}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300 hover:border-brand-500/60 hover:text-white disabled:opacity-50"
                  >
                    <Plus className="h-3 w-3" />
                    {rec.label}
                    {alreadyAdded ? '（已加入）' : rec.exists ? '' : '（尚不存在）'}
                  </button>
                );
              })}
            </div>

            {/* Manual whitelist input */}
            <div className="flex gap-2">
              <input
                type="text"
                value={newWatchDir}
                onChange={(e) => setNewWatchDir(e.target.value)}
                placeholder="输入要加入白名单的本地生成目录绝对路径..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none"
              />
              <button
                disabled={busyKey !== null || !newWatchDir.trim()}
                onClick={() => handleAddWatchDir(newWatchDir)}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                加入白名单
              </button>
              <button
                disabled={busyKey !== null}
                onClick={handleScanMissed}
                className="flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-slate-700 disabled:opacity-50"
              >
                <FolderSearch className="h-3.5 w-3.5" />
                {busyKey === 'scan-missed' ? '扫描中...' : '扫描未入库资产'}
              </button>
            </div>

            {/* Current whitelist */}
            {autoIngest.config.watchDirs.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[12px] text-slate-400">当前白名单目录：</div>
                <div className="flex flex-wrap gap-2">
                  {autoIngest.config.watchDirs.map((dir) => (
                    <span
                      key={dir}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1 font-mono text-[11px] text-slate-300"
                    >
                      {dir}
                      <button
                        onClick={() => handleRemoveWatchDir(dir)}
                        className="text-slate-500 hover:text-rose-400"
                        title="移出白名单"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Missed scan results */}
            {missedList !== null && (
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    扫描结果：发现 {missedList.length} 个尚未入库的美术文件
                  </span>
                  {missedList.length > 0 && (
                    <button
                      disabled={busyKey !== null}
                      onClick={handleBackfillSelected}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {busyKey === 'backfill' ? '补录中...' : '一键补录选中项到托管库'}
                    </button>
                  )}
                </div>
                {missedList.length === 0 ? (
                  <div className="text-xs text-emerald-400">✓ 扫描目录中的所有美术资产均已入库。</div>
                ) : (
                  <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                    {missedList.map((c) => (
                      <label
                        key={c.filePath}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs hover:bg-slate-900"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedMissed[c.filePath])}
                            onChange={(e) =>
                              setSelectedMissed((prev) => ({
                                ...prev,
                                [c.filePath]: e.target.checked,
                              }))
                            }
                            className="accent-brand-500"
                          />
                          <span className="truncate font-mono text-[11px] text-slate-200" title={c.filePath}>
                            {c.filePath}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">
                          {c.inferredTool ? `${c.inferredTool} · ` : ''}
                          {formatBytes(c.fileSize)}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* CLI Cheatsheet */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Terminal className="h-4 w-4 text-brand-400" />
            命令行一键安装 / 升级 / 遗漏补录（与上方按钮使用同一套逻辑）
          </div>
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-sky-300">
{`# 一键安装或升级到 Antigravity + Codex（默认含 MCP + Skill + 全局规则 + Stop Hook）
npm run setup

# 如需跳过全局规则或 Hook，可按需关闭
npm run setup -- --target codex --no-hooks

# 查看安装与 Skill/规则/Hook 版本状态 + MCP 握手体检
npm run setup -- --doctor

# 扫描或补录遗漏未入库的生成文件（如 MCP 曾短暂不可用）
npm run setup -- --scan-missed --dir "~/.codex/generated_images"
npm run setup -- --backfill --dir "~/.codex/generated_images"

# 干净卸载（仅移除 ArtDock 项，保留已有配置与资产库）
npm run setup -- --uninstall`}
          </pre>
        </div>
      </div>
    </div>
  );
}
