import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {
  ClientIntegrationStatus,
  IntegrationDoctorReport,
  IntegrationTarget,
  McpTransportMode,
} from '@artdock/shared';
import { REPO_ROOT, type ServerConfig } from '../config.js';

const CODEX_START_MARKER = '# >>> artdock-mcp:start';
const CODEX_END_MARKER = '# <<< artdock-mcp:end';

function toPosixPath(p: string): string {
  return p.replace(/\\/g, '/');
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Strips any existing ArtDock-managed block or standalone [mcp_servers.artdock] TOML table
 * without touching other sections or comments in ~/.codex/config.toml.
 */
export function stripArtDockFromCodexToml(raw: string): string {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  let content = raw;

  // 1. Remove explicit managed marker block if present
  const markerRegex = new RegExp(
    `(?:\\r?\\n)*${CODEX_START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${CODEX_END_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\r?\\n)*`,
    'g'
  );
  content = content.replace(markerRegex, eol);

  // 2. Also remove any manual [mcp_servers.artdock] / [mcp_servers.artdock.*] tables
  const lines = content.split(/\r?\n/);
  const kept: string[] = [];
  let skipping = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\[/.test(trimmed)) {
      if (/^\[mcp_servers\.artdock(\.[^\]]+)?\]$/.test(trimmed)) {
        skipping = true;
        continue;
      }
      skipping = false;
    }
    if (!skipping) {
      kept.push(line);
    }
  }

  return kept.join(eol).replace(/(?:\r?\n){3,}/g, `${eol}${eol}`).trimEnd();
}

export function buildCodexTomlBlock(opts: {
  transport: McpTransportMode;
  nodePath: string;
  stdioScriptPath: string;
  dataDir: string;
  host: string;
  port: number;
}): string {
  if (opts.transport === 'http') {
    const url = `http://${opts.host}:${opts.port}/mcp`;
    return [
      CODEX_START_MARKER,
      '[mcp_servers.artdock]',
      `url = "${escapeTomlString(url)}"`,
      CODEX_END_MARKER,
    ].join('\n');
  }

  return [
    CODEX_START_MARKER,
    '[mcp_servers.artdock]',
    `command = "${escapeTomlString(toPosixPath(opts.nodePath))}"`,
    `args = ["${escapeTomlString(toPosixPath(opts.stdioScriptPath))}"]`,
    '',
    '[mcp_servers.artdock.env]',
    `ARTDOCK_DATA_DIR = "${escapeTomlString(toPosixPath(opts.dataDir))}"`,
    `ARTDOCK_HOST = "${escapeTomlString(opts.host)}"`,
    `ARTDOCK_PORT = "${opts.port}"`,
    CODEX_END_MARKER,
  ].join('\n');
}

export interface IntegrationOptions {
  homeDir?: string;
  repoRoot?: string;
  nodeExecPath?: string;
}

export class IntegrationService {
  private readonly homeDir: string;
  private readonly repoRoot: string;
  private readonly nodeExecPath: string;

  constructor(
    private readonly config: ServerConfig,
    options?: IntegrationOptions
  ) {
    this.homeDir = path.resolve(options?.homeDir ?? os.homedir());
    this.repoRoot = path.resolve(options?.repoRoot ?? REPO_ROOT);
    this.nodeExecPath = options?.nodeExecPath ?? process.execPath;
  }

  public getSkillSourceDir(): string {
    return path.join(this.repoRoot, 'integrations', 'skills', 'artdock');
  }

  public getStdioScriptPath(): string {
    return path.join(this.repoRoot, 'packages', 'server', 'dist', 'mcp', 'stdio.js');
  }

  public getMcpHttpUrl(): string {
    return `http://${this.config.host}:${this.config.port}/mcp`;
  }

  private getAntigravityPaths() {
    const configRoot = path.join(this.homeDir, '.gemini', 'config');
    const pluginDir = path.join(configRoot, 'plugins', 'artdock');
    return {
      configRoot,
      pluginDir,
      pluginJsonPath: path.join(pluginDir, 'plugin.json'),
      mcpConfigPath: path.join(pluginDir, 'mcp_config.json'),
      skillDir: path.join(pluginDir, 'skills', 'artdock'),
    };
  }

  private getCodexPaths() {
    const codexRoot = path.join(this.homeDir, '.codex');
    const configTomlPath = path.join(codexRoot, 'config.toml');
    const skillDir = path.join(this.homeDir, '.agents', 'skills', 'artdock');
    return {
      codexRoot,
      configTomlPath,
      backupTomlPath: path.join(codexRoot, 'config.toml.artdock.bak'),
      skillDir,
    };
  }

  private detectAntigravityStatus(): ClientIntegrationStatus {
    const p = this.getAntigravityPaths();
    const detected = fs.existsSync(p.configRoot);
    let mcpInstalled = false;
    let mcpTransport: McpTransportMode | null = null;

    if (fs.existsSync(p.mcpConfigPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p.mcpConfigPath, 'utf8')) as {
          mcpServers?: { artdock?: { command?: string; url?: string } };
        };
        const entry = parsed.mcpServers?.artdock;
        if (entry) {
          mcpInstalled = true;
          mcpTransport = entry.url ? 'http' : 'stdio';
        }
      } catch {
        // invalid json
      }
    }

    const skillInstalled = fs.existsSync(path.join(p.skillDir, 'SKILL.md'));

    return {
      target: 'antigravity',
      label: 'Antigravity (原生插件包)',
      detected,
      mcpInstalled,
      mcpTransport,
      skillInstalled,
      mcpPath: p.mcpConfigPath,
      skillPath: p.skillDir,
      notes: '以单个原生插件安装至 ~/.gemini/config/plugins/artdock/（MCP + Skill 一体启停）',
    };
  }

  private detectCodexStatus(): ClientIntegrationStatus {
    const p = this.getCodexPaths();
    const detected = fs.existsSync(p.codexRoot);
    let mcpInstalled = false;
    let mcpTransport: McpTransportMode | null = null;

    if (fs.existsSync(p.configTomlPath)) {
      const content = fs.readFileSync(p.configTomlPath, 'utf8');
      const idx = content.indexOf('[mcp_servers.artdock]');
      if (idx >= 0) {
        mcpInstalled = true;
        const slice = content.slice(idx, idx + 400);
        mcpTransport = /^\s*url\s*=/m.test(slice) ? 'http' : 'stdio';
      }
    }

    const skillInstalled = fs.existsSync(path.join(p.skillDir, 'SKILL.md'));

    return {
      target: 'codex',
      label: 'Codex (全局 MCP + Skill)',
      detected,
      mcpInstalled,
      mcpTransport,
      skillInstalled,
      mcpPath: p.configTomlPath,
      skillPath: p.skillDir,
      notes: '安全合并写入 ~/.codex/config.toml 并安装 Skill 至 ~/.agents/skills/artdock/',
    };
  }

  public getStatusList(): ClientIntegrationStatus[] {
    return [this.detectAntigravityStatus(), this.detectCodexStatus()];
  }

  public async doctor(): Promise<IntegrationDoctorReport> {
    const stdioScriptPath = this.getStdioScriptPath();
    const skillSourcePath = this.getSkillSourceDir();
    let httpServerReachable = false;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`http://${this.config.host}:${this.config.port}/api/health`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      httpServerReachable = res.ok;
    } catch {
      httpServerReachable = false;
    }

    return {
      nodeVersion: process.version,
      stdioScriptExists: fs.existsSync(stdioScriptPath),
      stdioScriptPath,
      skillSourceExists: fs.existsSync(path.join(skillSourcePath, 'SKILL.md')),
      skillSourcePath,
      httpServerReachable,
      mcpHttpUrl: this.getMcpHttpUrl(),
      clients: this.getStatusList(),
    };
  }

  public install(
    targets: IntegrationTarget[],
    transport: McpTransportMode = 'stdio'
  ): { installed: ClientIntegrationStatus[]; warnings: string[] } {
    const skillSrc = this.getSkillSourceDir();
    if (!fs.existsSync(path.join(skillSrc, 'SKILL.md'))) {
      throw new Error(`未找到 Skill 源文件: ${skillSrc}`);
    }

    const warnings: string[] = [];
    const stdioScript = this.getStdioScriptPath();
    if (transport === 'stdio' && !fs.existsSync(stdioScript)) {
      warnings.push(`尚未构建 Stdio 入口（${stdioScript}），请先运行 npm run build`);
    }

    const uniqueTargets = Array.from(new Set(targets));
    for (const target of uniqueTargets) {
      if (target === 'antigravity') {
        this.installAntigravity(transport, skillSrc, stdioScript);
      } else if (target === 'codex') {
        this.installCodex(transport, skillSrc, stdioScript);
      }
    }

    return {
      installed: this.getStatusList().filter((s) => uniqueTargets.includes(s.target)),
      warnings,
    };
  }

  private installAntigravity(
    transport: McpTransportMode,
    skillSrc: string,
    stdioScript: string
  ): void {
    const p = this.getAntigravityPaths();
    fs.mkdirSync(p.pluginDir, { recursive: true });

    const pluginManifest = {
      name: 'artdock',
      repository: 'https://github.com/dmpty/ArtDock',
    };
    fs.writeFileSync(p.pluginJsonPath, `${JSON.stringify(pluginManifest, null, 2)}\n`, 'utf8');

    const mcpEntry =
      transport === 'http'
        ? { url: this.getMcpHttpUrl() }
        : {
            command: toPosixPath(this.nodeExecPath),
            args: [toPosixPath(stdioScript)],
            env: {
              ARTDOCK_DATA_DIR: toPosixPath(this.config.dataDir),
              ARTDOCK_HOST: this.config.host,
              ARTDOCK_PORT: String(this.config.port),
            },
          };

    const mcpConfig = {
      mcpServers: {
        artdock: mcpEntry,
      },
    };
    fs.writeFileSync(p.mcpConfigPath, `${JSON.stringify(mcpConfig, null, 2)}\n`, 'utf8');

    if (fs.existsSync(p.skillDir)) {
      fs.rmSync(p.skillDir, { recursive: true, force: true });
    }
    copyDirRecursive(skillSrc, p.skillDir);
  }

  private installCodex(
    transport: McpTransportMode,
    skillSrc: string,
    stdioScript: string
  ): void {
    const p = this.getCodexPaths();
    fs.mkdirSync(p.codexRoot, { recursive: true });

    let existing = '';
    if (fs.existsSync(p.configTomlPath)) {
      existing = fs.readFileSync(p.configTomlPath, 'utf8');
      if (!fs.existsSync(p.backupTomlPath)) {
        fs.writeFileSync(p.backupTomlPath, existing, 'utf8');
      }
    }

    const cleaned = stripArtDockFromCodexToml(existing);
    const block = buildCodexTomlBlock({
      transport,
      nodePath: this.nodeExecPath,
      stdioScriptPath: stdioScript,
      dataDir: this.config.dataDir,
      host: this.config.host,
      port: this.config.port,
    });

    const nextContent = cleaned ? `${cleaned}\n\n${block}\n` : `${block}\n`;
    fs.writeFileSync(p.configTomlPath, nextContent, 'utf8');

    if (fs.existsSync(p.skillDir)) {
      fs.rmSync(p.skillDir, { recursive: true, force: true });
    }
    copyDirRecursive(skillSrc, p.skillDir);
  }

  public uninstall(targets: IntegrationTarget[]): { clients: ClientIntegrationStatus[] } {
    const uniqueTargets = Array.from(new Set(targets));
    for (const target of uniqueTargets) {
      if (target === 'antigravity') {
        const p = this.getAntigravityPaths();
        if (fs.existsSync(p.pluginDir)) {
          fs.rmSync(p.pluginDir, { recursive: true, force: true });
        }
      } else if (target === 'codex') {
        const p = this.getCodexPaths();
        if (fs.existsSync(p.configTomlPath)) {
          const existing = fs.readFileSync(p.configTomlPath, 'utf8');
          const cleaned = stripArtDockFromCodexToml(existing);
          fs.writeFileSync(p.configTomlPath, cleaned ? `${cleaned}\n` : '', 'utf8');
        }
        if (fs.existsSync(p.skillDir)) {
          fs.rmSync(p.skillDir, { recursive: true, force: true });
        }
      }
    }

    return { clients: this.getStatusList() };
  }

  public async testMcpHandshake(transportMode: McpTransportMode = 'stdio'): Promise<{
    ok: boolean;
    transport: McpTransportMode;
    toolCount: number;
    latencyMs: number;
    error?: string;
  }> {
    const started = Date.now();
    const client = new Client({ name: 'artdock-doctor', version: '0.1.0' });
    try {
      if (transportMode === 'http') {
        const transport = new StreamableHTTPClientTransport(new URL(this.getMcpHttpUrl()));
        await client.connect(transport);
      } else {
        const stdioScript = this.getStdioScriptPath();
        if (!fs.existsSync(stdioScript)) {
          throw new Error(`未找到已构建的 Stdio MCP 脚本：${stdioScript}，请先运行 npm run build`);
        }
        const transport = new StdioClientTransport({
          command: this.nodeExecPath,
          args: [stdioScript],
          env: {
            ...process.env,
            ARTDOCK_DATA_DIR: this.config.dataDir,
            ARTDOCK_HOST: this.config.host,
            ARTDOCK_PORT: String(this.config.port),
          },
        });
        await client.connect(transport);
      }
      const res = await client.listTools();
      await client.close();
      return {
        ok: true,
        transport: transportMode,
        toolCount: res.tools.length,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      await client.close().catch(() => {});
      return {
        ok: false,
        transport: transportMode,
        toolCount: 0,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
