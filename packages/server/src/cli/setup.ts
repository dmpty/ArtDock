import type { IntegrationTarget, McpTransportMode } from '@artdock/shared';
import { loadConfig } from '../config.js';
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
ArtDock MCP + Skill 一键安装器（支持 Antigravity 与 Codex）

用法:
  npm run setup -- [选项]

选项:
  --target <all|antigravity|agy|codex>   目标客户端（默认: all，支持逗号分隔）
  --transport <stdio|http>               MCP 传输模式（默认: stdio）
  --status                               查看当前安装状态
  --doctor                               体检环境、配置状态并执行 MCP 握手测试
  --uninstall                            从指定客户端干净卸载 ArtDock MCP 与 Skill
  --help                                 显示本帮助
`);
}

async function main() {
  const args = process.argv.slice(2);
  let targetRaw = 'all';
  let transport: McpTransportMode = 'stdio';
  let mode: 'install' | 'uninstall' | 'doctor' | 'status' = 'install';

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
  const svc = new IntegrationService(config);
  const targets = parseTargetsArg(targetRaw);

  if (mode === 'status' || mode === 'doctor') {
    const report = await svc.doctor();
    console.log('=== ArtDock MCP & Skill 集成体检 ===');
    console.log(`Node 版本:         ${report.nodeVersion}`);
    console.log(`Stdio 入口已构建:  ${report.stdioScriptExists ? '✓ 是' : '✗ 否'} (${report.stdioScriptPath})`);
    console.log(`Skill 源目录就绪:  ${report.skillSourceExists ? '✓ 是' : '✗ 否'} (${report.skillSourcePath})`);
    console.log(`本地 HTTP 服务:    ${report.httpServerReachable ? '✓ 运行中' : '○ 未启动'} (${report.mcpHttpUrl})`);
    console.log('');
    for (const c of report.clients) {
      console.log(`[${c.label}]`);
      console.log(`  配置目录探测: ${c.detected ? '已发现' : '未发现（安装时将自动创建）'}`);
      console.log(`  MCP 状态:     ${c.mcpInstalled ? `✓ 已安装 (${c.mcpTransport})` : '○ 未安装'} -> ${c.mcpPath}`);
      console.log(`  Skill 状态:   ${c.skillInstalled ? '✓ 已安装' : '○ 未安装'} -> ${c.skillPath}`);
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
    console.log(`✓ 已从 [${targets.join(', ')}] 卸载 ArtDock MCP 与 Skill。`);
    return;
  }

  const { installed, warnings } = svc.install(targets, transport);
  console.log(`✓ 已完成 ArtDock MCP (${transport}) + Skill 安装：`);
  for (const c of installed) {
    console.log(`  - ${c.label}`);
    console.log(`      MCP:   ${c.mcpPath}`);
    console.log(`      Skill: ${c.skillPath}`);
  }
  for (const w of warnings) {
    console.warn(`⚠ ${w}`);
  }
  console.log('');
  console.log('提示：如果客户端已打开，重启或刷新插件/MCP 列表后即可立即生效。');
}

main().catch((err) => {
  console.error('[ArtDock Setup] 失败:', err instanceof Error ? err.message : err);
  process.exit(1);
});
