import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {
  ClientIntegrationStatus,
  IntegrationDoctorReport,
  IntegrationInstallOptions,
  IntegrationTarget,
  McpTransportMode,
} from '@artdock/shared';
import { REPO_ROOT, type ServerConfig } from '../config.js';

const CODEX_START_MARKER = '# >>> artdock-mcp:start';
const CODEX_END_MARKER = '# <<< artdock-mcp:end';

const RULE_START_PREFIX = '<!-- artdock-rule:start';
const RULE_END_MARKER = '<!-- artdock-rule:end -->';

export const LATEST_RULE_VERSION = '2.2.0';
export const LATEST_HOOK_VERSION = '2.0.0';
const DEFAULT_SKILL_VERSION = '2.2.0';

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

function hashDirectory(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const hash = crypto.createHash('sha256');
  const files: string[] = [];

  const walk = (current: string) => {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        files.push(full);
      }
    }
  };
  walk(dir);

  for (const file of files) {
    const rel = path.relative(dir, file).replace(/\\/g, '/');
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(file));
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function extractSkillVersion(skillMdPath: string): string | null {
  if (!fs.existsSync(skillMdPath)) return null;
  try {
    const content = fs.readFileSync(skillMdPath, 'utf8');
    const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fmMatch) return '1.0.0';
    const verMatch = fmMatch[1].match(/^\s*version:\s*["']?([^"'\r\n]+)["']?/m);
    return verMatch ? verMatch[1].trim() : '1.0.0';
  } catch {
    return null;
  }
}

export function extractArtDockRuleVersion(content: string): string | null {
  const m = content.match(/<!--\s*artdock-rule:start(?:\s+v?([^\s>]+))?\s*-->/);
  if (!m) return null;
  return m[1]?.trim() || '1.0.0';
}

export function stripArtDockRuleBlock(raw: string): string {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const blockRegex = /(?:^|\r?\n)*<!--\s*artdock-rule:start[^>]*-->[\s\S]*?<!--\s*artdock-rule:end\s*-->(?:\r?\n)*/g;
  const stripped = raw.replace(blockRegex, eol).replace(/(?:\r?\n){3,}/g, `${eol}${eol}`).trim();
  return stripped;
}

export function buildArtDockRuleBlock(ruleBody: string, version = LATEST_RULE_VERSION): string {
  return [
    `${RULE_START_PREFIX} v${version} -->`,
    ruleBody.trim(),
    RULE_END_MARKER,
  ].join('\n');
}

/**
 * Strips any existing ArtDock-managed block or standalone [mcp_servers.artdock] TOML table
 * without touching other sections or comments in ~/.codex/config.toml.
 */
export function stripArtDockFromCodexToml(raw: string): string {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  let content = raw;

  const markerRegex = new RegExp(
    `(?:\\r?\\n)*${CODEX_START_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${CODEX_END_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\r?\\n)*`,
    'g'
  );
  content = content.replace(markerRegex, eol);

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

function isArtDockHookCommand(cmd: unknown): boolean {
  if (typeof cmd !== 'string') return false;
  return cmd.includes('clientHook.js') && cmd.includes('--client');
}

function extractHookVersionFromCommand(cmd: string): string {
  const m = cmd.match(/--version\s+([^\s"']+)/);
  return m ? m[1].trim() : '1.0.0';
}

interface CodexHookHandler {
  type?: string;
  command?: string;
  timeout?: number;
  [k: string]: unknown;
}

interface CodexHookGroup {
  matcher?: string;
  hooks?: CodexHookHandler[];
  [k: string]: unknown;
}

interface CodexHooksFile {
  hooks?: Record<string, CodexHookGroup[]>;
  [k: string]: unknown;
}

export function stripArtDockFromCodexHooks(doc: CodexHooksFile): CodexHooksFile {
  const cloned: CodexHooksFile = JSON.parse(JSON.stringify(doc ?? {}));
  if (!cloned.hooks || typeof cloned.hooks !== 'object') return cloned;

  for (const [eventName, groups] of Object.entries(cloned.hooks)) {
    if (!Array.isArray(groups)) continue;
    const nextGroups: CodexHookGroup[] = [];
    for (const g of groups) {
      if (!g || !Array.isArray(g.hooks)) {
        nextGroups.push(g);
        continue;
      }
      const keptHandlers = g.hooks.filter((h) => !isArtDockHookCommand(h?.command));
      if (keptHandlers.length > 0) {
        nextGroups.push({ ...g, hooks: keptHandlers });
      }
    }
    if (nextGroups.length > 0) {
      cloned.hooks[eventName] = nextGroups;
    } else {
      delete cloned.hooks[eventName];
    }
  }
  return cloned;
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

  public getGlobalRuleSourcePath(): string {
    return path.join(this.repoRoot, 'integrations', 'rules', 'artdock-global-rule.md');
  }

  public getStdioScriptPath(): string {
    return path.join(this.repoRoot, 'packages', 'server', 'dist', 'mcp', 'stdio.js');
  }

  public getHookScriptPath(): string {
    return path.join(this.repoRoot, 'packages', 'server', 'dist', 'cli', 'clientHook.js');
  }

  public getLatestSkillVersion(): string {
    return extractSkillVersion(path.join(this.getSkillSourceDir(), 'SKILL.md')) ?? DEFAULT_SKILL_VERSION;
  }

  public getMcpHttpUrl(): string {
    return `http://${this.config.host}:${this.config.port}/mcp`;
  }

  private buildHookCommand(client: 'codex' | 'agy'): string {
    const nodeCmd = toPosixPath(this.nodeExecPath);
    const script = toPosixPath(this.getHookScriptPath());
    const dataDir = toPosixPath(this.config.dataDir);
    // Keep trailing --version token unquoted so Windows cmd /c never strips outer quotes
    return `"${nodeCmd}" "${script}" --client ${client} --data-dir "${dataDir}" --version ${LATEST_HOOK_VERSION}`;
  }

  private readRuleTemplate(): string {
    const src = this.getGlobalRuleSourcePath();
    if (fs.existsSync(src)) {
      return fs.readFileSync(src, 'utf8').trim();
    }
    return [
      '## ArtDock 美术资产默认工作流',
      '各项目制作完整模型动画时，用 configure_animation_preview 配置模型、动作、贴图、同步层及已有实机片段，验证播放、拖帧和变速后附预览链接。',
      '每当产出有实际美术价值的 2D/3D/视频/音频资产时（无需提及 ArtDock），除非用户明确拒绝，交付前按 artdock Skill 调用 import_local_asset 入库、ensure_virtual_folder_path 按项目归档；多方案调用 create_candidate_showcase_artboard 上画板并附 webUrl。',
    ].join('\n\n');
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
      rulesDir: path.join(pluginDir, 'rules'),
      ruleFilePath: path.join(pluginDir, 'rules', 'AGENTS.md'),
      hooksJsonPath: path.join(pluginDir, 'hooks.json'),
    };
  }

  private getCodexPaths() {
    const codexRoot = path.join(this.homeDir, '.codex');
    const configTomlPath = path.join(codexRoot, 'config.toml');
    const agentsMdPath = path.join(codexRoot, 'AGENTS.md');
    const hooksJsonPath = path.join(codexRoot, 'hooks.json');
    const skillDir = path.join(this.homeDir, '.agents', 'skills', 'artdock');
    return {
      codexRoot,
      configTomlPath,
      backupTomlPath: path.join(codexRoot, 'config.toml.artdock.bak'),
      agentsMdPath,
      backupAgentsMdPath: path.join(codexRoot, 'AGENTS.md.artdock.bak'),
      hooksJsonPath,
      backupHooksJsonPath: path.join(codexRoot, 'hooks.json.artdock.bak'),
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

    const latestSkillVersion = this.getLatestSkillVersion();
    const sourceHash = hashDirectory(this.getSkillSourceDir());
    const installedSkillMd = path.join(p.skillDir, 'SKILL.md');
    const skillInstalled = fs.existsSync(installedSkillMd);
    const installedSkillVersion = skillInstalled ? extractSkillVersion(installedSkillMd) : null;
    const installedHash = skillInstalled ? hashDirectory(p.skillDir) : null;
    const skillOutdated =
      skillInstalled &&
      (installedSkillVersion !== latestSkillVersion || (sourceHash !== null && installedHash !== sourceHash));

    let globalRuleInstalled = false;
    let globalRuleVersion: string | null = null;
    let globalRuleOutdated = false;
    if (fs.existsSync(p.ruleFilePath)) {
      const content = fs.readFileSync(p.ruleFilePath, 'utf8');
      globalRuleInstalled = true;
      globalRuleVersion = extractArtDockRuleVersion(content) ?? '1.0.0';
      const expectedBlock = buildArtDockRuleBlock(this.readRuleTemplate(), LATEST_RULE_VERSION);
      globalRuleOutdated = content.trim() !== expectedBlock.trim();
    }

    let hookInstalled = false;
    let hookVersion: string | null = null;
    let hookOutdated = false;
    if (fs.existsSync(p.hooksJsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p.hooksJsonPath, 'utf8')) as {
          ['artdock-auto-archive-guard']?: { Stop?: Array<{ command?: string }> };
        };
        const cmd = parsed['artdock-auto-archive-guard']?.Stop?.[0]?.command;
        if (cmd && isArtDockHookCommand(cmd)) {
          hookInstalled = true;
          hookVersion = extractHookVersionFromCommand(cmd);
          hookOutdated = cmd !== this.buildHookCommand('agy');
        }
      } catch {
        // ignore
      }
    }

    return {
      target: 'antigravity',
      label: 'Antigravity (原生插件包)',
      detected,
      mcpInstalled,
      mcpTransport,
      skillInstalled,
      installedSkillVersion,
      latestSkillVersion,
      skillOutdated,
      globalRuleInstalled,
      globalRuleVersion,
      globalRuleOutdated,
      globalRulePath: p.ruleFilePath,
      hookInstalled,
      hookVersion,
      hookOutdated,
      hookPath: p.hooksJsonPath,
      mcpPath: p.mcpConfigPath,
      skillPath: p.skillDir,
      notes: '以单个原生插件安装至 ~/.gemini/config/plugins/artdock/（MCP + Skill + 全局规则 + Stop Hook 一体启停，零侵入）',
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

    const latestSkillVersion = this.getLatestSkillVersion();
    const sourceHash = hashDirectory(this.getSkillSourceDir());
    const installedSkillMd = path.join(p.skillDir, 'SKILL.md');
    const skillInstalled = fs.existsSync(installedSkillMd);
    const installedSkillVersion = skillInstalled ? extractSkillVersion(installedSkillMd) : null;
    const installedHash = skillInstalled ? hashDirectory(p.skillDir) : null;
    const skillOutdated =
      skillInstalled &&
      (installedSkillVersion !== latestSkillVersion || (sourceHash !== null && installedHash !== sourceHash));

    let globalRuleInstalled = false;
    let globalRuleVersion: string | null = null;
    let globalRuleOutdated = false;
    if (fs.existsSync(p.agentsMdPath)) {
      const content = fs.readFileSync(p.agentsMdPath, 'utf8');
      const ver = extractArtDockRuleVersion(content);
      if (ver) {
        globalRuleInstalled = true;
        globalRuleVersion = ver;
        const expectedBlock = buildArtDockRuleBlock(this.readRuleTemplate(), LATEST_RULE_VERSION);
        globalRuleOutdated = !content.includes(expectedBlock);
      }
    }

    let hookInstalled = false;
    let hookVersion: string | null = null;
    let hookOutdated = false;
    if (fs.existsSync(p.hooksJsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(p.hooksJsonPath, 'utf8')) as CodexHooksFile;
        const stopGroups = parsed.hooks?.Stop ?? [];
        for (const g of stopGroups) {
          for (const h of g?.hooks ?? []) {
            if (isArtDockHookCommand(h?.command)) {
              hookInstalled = true;
              hookVersion = extractHookVersionFromCommand(h.command!);
              hookOutdated = h.command !== this.buildHookCommand('codex');
            }
          }
        }
      } catch {
        // ignore
      }
    }

    return {
      target: 'codex',
      label: 'Codex (全局 MCP + Skill + 规则/Hook)',
      detected,
      mcpInstalled,
      mcpTransport,
      skillInstalled,
      installedSkillVersion,
      latestSkillVersion,
      skillOutdated,
      globalRuleInstalled,
      globalRuleVersion,
      globalRuleOutdated,
      globalRulePath: p.agentsMdPath,
      hookInstalled,
      hookVersion,
      hookOutdated,
      hookPath: p.hooksJsonPath,
      mcpPath: p.configTomlPath,
      skillPath: p.skillDir,
      notes: '安全合并写入 ~/.codex/config.toml、AGENTS.md 标记块与 hooks.json，同步 Skill 至 ~/.agents/skills/artdock/',
    };
  }

  public getStatusList(): ClientIntegrationStatus[] {
    return [this.detectAntigravityStatus(), this.detectCodexStatus()];
  }

  public async doctor(): Promise<IntegrationDoctorReport> {
    const stdioScriptPath = this.getStdioScriptPath();
    const hookScriptPath = this.getHookScriptPath();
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
      hookScriptExists: fs.existsSync(hookScriptPath),
      hookScriptPath,
      skillSourceExists: fs.existsSync(path.join(skillSourcePath, 'SKILL.md')),
      skillSourcePath,
      latestSkillVersion: this.getLatestSkillVersion(),
      latestRuleVersion: LATEST_RULE_VERSION,
      latestHookVersion: LATEST_HOOK_VERSION,
      httpServerReachable,
      mcpHttpUrl: this.getMcpHttpUrl(),
      clients: this.getStatusList(),
    };
  }

  public install(
    targets: IntegrationTarget[],
    transport: McpTransportMode = 'stdio',
    options?: IntegrationInstallOptions
  ): { installed: ClientIntegrationStatus[]; warnings: string[] } {
    const skillSrc = this.getSkillSourceDir();
    if (!fs.existsSync(path.join(skillSrc, 'SKILL.md'))) {
      throw new Error(`未找到 Skill 源文件: ${skillSrc}`);
    }

    const installRules = options?.installRules ?? true;
    const installHooks = options?.installHooks ?? true;
    const warnings: string[] = [];
    const stdioScript = this.getStdioScriptPath();
    const hookScript = this.getHookScriptPath();

    if (transport === 'stdio' && !fs.existsSync(stdioScript)) {
      warnings.push(`尚未构建 Stdio 入口（${stdioScript}），请先运行 npm run build`);
    }
    if (installHooks && !fs.existsSync(hookScript)) {
      warnings.push(`尚未构建 Hook 脚本（${hookScript}），请先运行 npm run build`);
    }

    const uniqueTargets = Array.from(new Set(targets));
    for (const target of uniqueTargets) {
      if (target === 'antigravity') {
        this.installAntigravity(transport, skillSrc, stdioScript, { installRules, installHooks });
      } else if (target === 'codex') {
        this.installCodex(transport, skillSrc, stdioScript, { installRules, installHooks });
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
    stdioScript: string,
    opts: { installRules: boolean; installHooks: boolean }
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

    // Plugin-scoped global rule (cleanly toggled with the plugin)
    if (opts.installRules) {
      fs.mkdirSync(p.rulesDir, { recursive: true });
      const ruleBlock = buildArtDockRuleBlock(this.readRuleTemplate(), LATEST_RULE_VERSION);
      fs.writeFileSync(p.ruleFilePath, `${ruleBlock}\n`, 'utf8');
    } else if (fs.existsSync(p.ruleFilePath)) {
      fs.rmSync(p.ruleFilePath, { force: true });
    }

    // Plugin-scoped Stop hook
    if (opts.installHooks) {
      const hooksConfig = {
        'artdock-auto-archive-guard': {
          Stop: [
            {
              type: 'command',
              command: this.buildHookCommand('agy'),
              timeout: 5,
            },
          ],
        },
      };
      fs.writeFileSync(p.hooksJsonPath, `${JSON.stringify(hooksConfig, null, 2)}\n`, 'utf8');
    } else if (fs.existsSync(p.hooksJsonPath)) {
      fs.rmSync(p.hooksJsonPath, { force: true });
    }
  }

  private installCodex(
    transport: McpTransportMode,
    skillSrc: string,
    stdioScript: string,
    opts: { installRules: boolean; installHooks: boolean }
  ): void {
    const p = this.getCodexPaths();
    fs.mkdirSync(p.codexRoot, { recursive: true });

    // 1. config.toml (safe block replacement + backup)
    let existingToml = '';
    if (fs.existsSync(p.configTomlPath)) {
      existingToml = fs.readFileSync(p.configTomlPath, 'utf8');
      if (!fs.existsSync(p.backupTomlPath)) {
        fs.writeFileSync(p.backupTomlPath, existingToml, 'utf8');
      }
    }

    const cleanedToml = stripArtDockFromCodexToml(existingToml);
    const block = buildCodexTomlBlock({
      transport,
      nodePath: this.nodeExecPath,
      stdioScriptPath: stdioScript,
      dataDir: this.config.dataDir,
      host: this.config.host,
      port: this.config.port,
    });

    const nextToml = cleanedToml ? `${cleanedToml}\n\n${block}\n` : `${block}\n`;
    fs.writeFileSync(p.configTomlPath, nextToml, 'utf8');

    // 2. Skill sync
    if (fs.existsSync(p.skillDir)) {
      fs.rmSync(p.skillDir, { recursive: true, force: true });
    }
    copyDirRecursive(skillSrc, p.skillDir);

    // 3. ~/.codex/AGENTS.md (safe marker block merge + backup)
    let existingAgents = '';
    if (fs.existsSync(p.agentsMdPath)) {
      existingAgents = fs.readFileSync(p.agentsMdPath, 'utf8');
      if (!fs.existsSync(p.backupAgentsMdPath)) {
        fs.writeFileSync(p.backupAgentsMdPath, existingAgents, 'utf8');
      }
    }
    const cleanedAgents = stripArtDockRuleBlock(existingAgents);
    if (opts.installRules) {
      const ruleBlock = buildArtDockRuleBlock(this.readRuleTemplate(), LATEST_RULE_VERSION);
      const nextAgents = cleanedAgents ? `${cleanedAgents}\n\n${ruleBlock}\n` : `${ruleBlock}\n`;
      fs.writeFileSync(p.agentsMdPath, nextAgents, 'utf8');
    } else if (fs.existsSync(p.agentsMdPath)) {
      fs.writeFileSync(p.agentsMdPath, cleanedAgents ? `${cleanedAgents}\n` : '', 'utf8');
    }

    // 4. ~/.codex/hooks.json (safe JSON entry merge + backup)
    let existingHooks: CodexHooksFile = {};
    if (fs.existsSync(p.hooksJsonPath)) {
      const rawHooks = fs.readFileSync(p.hooksJsonPath, 'utf8');
      if (!fs.existsSync(p.backupHooksJsonPath)) {
        fs.writeFileSync(p.backupHooksJsonPath, rawHooks, 'utf8');
      }
      try {
        existingHooks = JSON.parse(rawHooks) as CodexHooksFile;
      } catch {
        existingHooks = {};
      }
    }
    const cleanedHooks = stripArtDockFromCodexHooks(existingHooks);
    if (opts.installHooks) {
      if (!cleanedHooks.hooks || typeof cleanedHooks.hooks !== 'object') {
        cleanedHooks.hooks = {};
      }
      if (!Array.isArray(cleanedHooks.hooks.Stop)) {
        cleanedHooks.hooks.Stop = [];
      }
      cleanedHooks.hooks.Stop.push({
        hooks: [
          {
            type: 'command',
            command: this.buildHookCommand('codex'),
            timeout: 5,
          },
        ],
      });
      fs.writeFileSync(p.hooksJsonPath, `${JSON.stringify(cleanedHooks, null, 2)}\n`, 'utf8');
    } else if (fs.existsSync(p.hooksJsonPath)) {
      fs.writeFileSync(p.hooksJsonPath, `${JSON.stringify(cleanedHooks, null, 2)}\n`, 'utf8');
    }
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
        if (fs.existsSync(p.agentsMdPath)) {
          const existing = fs.readFileSync(p.agentsMdPath, 'utf8');
          const cleaned = stripArtDockRuleBlock(existing);
          fs.writeFileSync(p.agentsMdPath, cleaned ? `${cleaned}\n` : '', 'utf8');
        }
        if (fs.existsSync(p.hooksJsonPath)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(p.hooksJsonPath, 'utf8')) as CodexHooksFile;
            const cleaned = stripArtDockFromCodexHooks(parsed);
            fs.writeFileSync(p.hooksJsonPath, `${JSON.stringify(cleaned, null, 2)}\n`, 'utf8');
          } catch {
            // preserve broken user file untouched
          }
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
    const client = new Client({ name: 'artdock-doctor', version: '0.2.0' });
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
