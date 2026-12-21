import type { IntegrationTarget, McpTransportMode } from '@artdock/shared';
import { loadConfig } from '../config.js';
import { createServiceContainer } from '../services/container.js';
import { IntegrationService } from '../services/integrationService.js';

function parseTargetsArg(raw?: string): IntegrationTarget[] {
  if (!raw || raw === 'all') return ['antigravity', 'codex'];
  const tokens = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const targets: IntegrationTarget[] = [];
  for (const t of tokens) {
    if (t === 'agy' || t === 'antigravity') targets.push('antigravity');
    else if (t === 'codex') targets.push('codex');
    else throw new Error(`不支持的目标客户端: "${t}"（仅支持 antigravity / agy、codex、all）`);
  }
  return targets.length > 0 ? Array.from(new Set(targets)) : ['antigravity', 'codex'];
}

function printHelp(): void {
  console.log(`
ArtDock MCP + Skill + 全局规则/Hook 一键安装器（支持 Antigravity 与 Codex）

用法:
  npm run setup -- [选项]

选项:
  --target <all|antigravity|agy|codex>   目标客户端（默认: all，支持逗号分隔）
  --transport <stdio|http>               MCP 传输模式（默认: stdio）
  --no-rules                             不安装/移除全局触发规则（AGENTS.md）
  --no-hooks                             不安装/移除防遗漏 Stop Hook
  --status                               查看当前安装状态与 Skill/规则/Hook 版本
  --doctor                               体检环境、版本状态并执行 MCP 握手测试
  --scan-missed [--dir <路径>]           扫描白名单或指定目录中尚未入库的资产
  --backfill [--dir <路径>]              扫描并自动补录尚未入库的资产到托管库
  --uninstall                            从指定客户端干净卸载 ArtDock MCP、Skill、规则与 Hook
  --help                                 显示本帮助
`);
}

async function main() {
  const args = process.argv.slice(2);
  let targetRaw = 'all';
  let transport: McpTransportMode = 'stdio';
  let installRules = true;
  let installHooks = true;
  let mode: 'install' | 'uninstall' | 'doctor' | 'status' | 'scan-missed' | 'backfill' = 'install';
  const scanDirs: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      return;
    } else if (arg === '--uninstall') {
      mode = 'uninstall';
    } else if (arg === '--doctor') {
      mode = 'doctor';
    } else if (arg === '--status') {
      mode = 'status';
    } else if (arg === '--scan-missed') {
      mode = 'scan-missed';
    } else if (arg === '--backfill') {
      mode = 'backfill';
    } else if (arg === '--no-rules') {
      installRules = false;
    } else if (arg === '--no-hooks') {
      installHooks = false;
    } else if (arg === '--dir' && args[i + 1]) {
      scanDirs.push(args[++i]);
    } else if (arg.startsWith('--dir=')) {
      scanDirs.push(arg.slice('--dir='.length));
    } else if (arg === '--target' && args[i + 1]) {
      targetRaw = args[++i];
    } else if (arg.startsWith('--target=')) {
      targetRaw = arg.slice('--target='.length);
    } else if (arg === '--transport' && args[i + 1]) {
      const v = args[++i].toLowerCase();
      if (v !== 'stdio' && v !== 'http') throw new Error(`无效传输模式: ${v}`);
      transport = v;
    } else if (arg.startsWith('--transport=')) {
      const v = arg.slice('--transport='.length).toLowerCase();
      if (v !== 'stdio' && v !== 'http') throw new Error(`无效传输模式: ${v}`);
      transport = v;
    }
  }

  const config = loadConfig();

  if (mode === 'scan-missed' || mode === 'backfill') {
    const services = createServiceContainer(config, { startAutoIngest: false });
    try {
      const dirsToUse = scanDirs.length > 0 ? scanDirs : undefined;
      const candidates = services.autoIngest.scanUnarchived(dirsToUse);
      console.log(`=== ArtDock 遗漏资产扫描（共发现 ${candidates.length} 个未入库文件）===`);
      if (candidates.length === 0) {
        const cfg = services.autoIngest.getConfig();
        if (!dirsToUse && cfg.watchDirs.length === 0) {
          console.log('提示：尚未配置白名单目录，可使用 --dir "<目录路径>" 指定扫描目录，或在 Web UI 配置白名单。');
        } else {
          console.log('✓ 扫描目录中的所有美术资产均已入库。');
        }
        return;
      }
      for (const c of candidates) {
        console.log(`  - ${c.filePath} (${Math.round(c.fileSize / 1024)} KB${c.inferredTool ? `, ${c.inferredTool}` : ''})`);
      }
      if (mode === 'backfill') {
        const ingested = services.autoIngest.ingestFiles(
          candidates.map((c) => c.filePath),
          { actor: 'user' }
        );
        console.log(`\n✓ 已完成补录：共处理 ${ingested.length} 个资产。`);
      }
    } finally {
      services.close();
    }
    return;
  }

  const svc = new IntegrationService(config);
  const targets = parseTargetsArg(targetRaw);

  if (mode === 'status' || mode === 'doctor') {
    const report = await svc.doctor();
    console.log('=== ArtDock MCP & Skill 集成体检 ===');
    console.log(`Node 版本:         ${report.nodeVersion}`);
    console.log(`Stdio 入口已构建:  ${report.stdioScriptExists ? '✓ 是' : '✗ 否'} (${report.stdioScriptPath})`);
    console.log(`Hook 脚本已构建:   ${report.hookScriptExists ? '✓ 是' : '✗ 否'} (${report.hookScriptPath})`);
    console.log(`Skill 源包版本:    ${report.skillSourceExists ? `✓ v${report.latestSkillVersion}` : '✗ 缺失'} (${report.skillSourcePath})`);
    console.log(`本地 HTTP 服务:    ${report.httpServerReachable ? '✓ 运行中' : '○ 未启动'} (${report.mcpHttpUrl})`);
    console.log('');
    for (const c of report.clients) {
      console.log(`[${c.label}]`);
      console.log(`  配置目录探测: ${c.detected ? '已发现' : '未发现（安装时将自动创建）'}`);
      console.log(`  MCP 状态:     ${c.mcpInstalled ? `✓ 已安装 (${c.mcpTransport})` : '○ 未安装'} -> ${c.mcpPath}`);
      console.log(
        `  Skill 状态:   ${
          c.skillInstalled
            ? `✓ 已安装 (v${c.installedSkillVersion}${c.skillOutdated ? ` -> 可升级至 v${c.latestSkillVersion}` : '，最新'})`
            : '○ 未安装'
        } -> ${c.skillPath}`
      );
      console.log(
        `  全局规则:     ${
          c.globalRuleInstalled
            ? `✓ 已启用 (v${c.globalRuleVersion}${c.globalRuleOutdated ? ' -> 有更新' : '，最新'})`
            : '○ 未启用'
        } -> ${c.globalRulePath}`
      );
      console.log(
        `  防遗漏 Hook:  ${
          c.hookInstalled
            ? `✓ 已启用 (v${c.hookVersion}${c.hookOutdated ? ' -> 有更新' : '，最新'})`
            : '○ 未启用'
        } -> ${c.hookPath}`
      );
    }

    if (mode === 'doctor') {
      console.log('');
      console.log(`正在执行 MCP (${transport}) 握手实测...`);
      const testRes = await svc.testMcpHandshake(transport);
      if (testRes.ok) {
        console.log(`✓ MCP 握手成功：发现 ${testRes.toolCount} 个工具（耗时 ${testRes.latencyMs}ms）`);
      } else {
        console.error(`✗ MCP 握手失败：${testRes.error}`);
        process.exitCode = 1;
      }
    }
    return;
  }

  if (mode === 'uninstall') {
    svc.uninstall(targets);
    console.log(`✓ 已从 [${targets.join(', ')}] 干净卸载 ArtDock MCP、Skill、全局规则与 Hook。`);
    return;
  }

  const { installed, warnings } = svc.install(targets, transport, {
    installRules,
    installHooks,
  });
  console.log(`✓ 已完成 ArtDock MCP (${transport}) + Skill 安装：`);
  for (const c of installed) {
    console.log(`  - ${c.label}`);
    console.log(`      MCP:      ${c.mcpPath}`);
    console.log(`      Skill:    ${c.skillPath} (v${c.installedSkillVersion})`);
    console.log(`      全局规则: ${c.globalRuleInstalled ? `✓ ${c.globalRulePath}` : '○ 已跳过'}`);
    console.log(`      防漏Hook: ${c.hookInstalled ? `✓ ${c.hookPath}` : '○ 已跳过'}`);
  }
  for (const w of warnings) {
    console.warn(`⚠ ${w}`);
  }
  console.log('');
  console.log('提示：如果客户端已打开，重启或刷新插件/MCP 列表后即可在任意工作区生效。');
}

main().catch((err) => {
  console.error('[ArtDock Setup] 失败:', err instanceof Error ? err.message : err);
  process.exit(1);
});
