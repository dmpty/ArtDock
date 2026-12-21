import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isSupportedAssetFilename,
  type AutoIngestConfig,
  type AutoIngestRecord,
  type AutoIngestStatus,
  type UnarchivedAssetCandidate,
} from '@artdock/shared';
import type { ServerConfig } from '../config.js';
import type { AssetService } from './assetService.js';
import type { FolderService } from './folderService.js';

const DEFAULT_AUTO_INGEST_CONFIG: AutoIngestConfig = {
  enabled: false,
  watchDirs: [],
  excludePatterns: [
    '*.tmp',
    '*.part',
    '*.crdownload',
    'thumb_*',
    '*_thumb.*',
    'debug_*',
    '*_debug.*',
    '*screenshot*',
  ],
  minFileSizeBytes: 1024,
  stabilityThresholdMs: 1200,
  defaultFolderName: '自动归档',
};

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '___DOUBLE_STAR___')
    .replace(/\*/g, '[^/\\\\]*')
    .replace(/\?/g, '.')
    .replace(/___DOUBLE_STAR___/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

function matchesAnyExclude(filePath: string, rootDir: string, patterns: string[]): boolean {
  const base = path.basename(filePath);
  const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
  for (const raw of patterns) {
    const p = raw.trim();
    if (!p) continue;
    const regex = globToRegExp(p);
    if (regex.test(base) || regex.test(rel)) {
      return true;
    }
  }
  return false;
}

function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function inferToolFromPath(filePath: string): string | undefined {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  if (normalized.includes('/.codex/generated_images/')) {
    return 'Codex ImageGen';
  }
  if (normalized.includes('/.gemini/antigravity/')) {
    return 'Antigravity image-generator';
  }
  return undefined;
}

export class AutoIngestService {
  private readonly configPath: string;
  private readonly homeDir: string;
  private config: AutoIngestConfig;
  private watchers = new Map<string, fs.FSWatcher>();
  private pendingTimers = new Map<string, NodeJS.Timeout>();
  private sweepInterval: NodeJS.Timeout | null = null;
  private recentIngested: AutoIngestRecord[] = [];
  private active = false;

  constructor(
    private readonly serverConfig: ServerConfig,
    private readonly assets: AssetService,
    private readonly folders: FolderService,
    options?: { homeDir?: string; startWatcher?: boolean }
  ) {
    this.configPath = path.join(serverConfig.dataDir, 'auto-ingest.json');
    this.homeDir = path.resolve(options?.homeDir ?? os.homedir());
    this.config = this.loadConfigFromDisk();
    if (options?.startWatcher && this.config.enabled) {
      this.start();
    }
  }

  private loadConfigFromDisk(): AutoIngestConfig {
    if (!fs.existsSync(this.configPath)) {
      return { ...DEFAULT_AUTO_INGEST_CONFIG };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as Partial<AutoIngestConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        watchDirs: Array.isArray(parsed.watchDirs)
          ? Array.from(new Set(parsed.watchDirs.map((d) => path.resolve(String(d).trim())).filter(Boolean)))
          : [],
        excludePatterns:
          Array.isArray(parsed.excludePatterns) && parsed.excludePatterns.length > 0
            ? parsed.excludePatterns.map(String)
            : [...DEFAULT_AUTO_INGEST_CONFIG.excludePatterns],
        minFileSizeBytes:
          typeof parsed.minFileSizeBytes === 'number' && parsed.minFileSizeBytes >= 0
            ? parsed.minFileSizeBytes
            : DEFAULT_AUTO_INGEST_CONFIG.minFileSizeBytes,
        stabilityThresholdMs:
          typeof parsed.stabilityThresholdMs === 'number' && parsed.stabilityThresholdMs >= 100
            ? parsed.stabilityThresholdMs
            : DEFAULT_AUTO_INGEST_CONFIG.stabilityThresholdMs,
        defaultFolderName:
          typeof parsed.defaultFolderName === 'string' && parsed.defaultFolderName.trim()
            ? parsed.defaultFolderName.trim()
            : DEFAULT_AUTO_INGEST_CONFIG.defaultFolderName,
      };
    } catch {
      return { ...DEFAULT_AUTO_INGEST_CONFIG };
    }
  }

  private saveConfigToDisk(): void {
    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
    fs.writeFileSync(this.configPath, `${JSON.stringify(this.config, null, 2)}\n`, 'utf8');
  }

  public getConfig(): AutoIngestConfig {
    return {
      ...this.config,
      watchDirs: [...this.config.watchDirs],
      excludePatterns: [...this.config.excludePatterns],
    };
  }

  public getRecommendedDirs(): Array<{ path: string; label: string; exists: boolean }> {
    const codexGenDir = path.join(this.homeDir, '.codex', 'generated_images');
    return [
      {
        path: codexGenDir,
        label: 'Codex 内置生图目录 (~/.codex/generated_images)',
        exists: fs.existsSync(codexGenDir),
      },
    ];
  }

  public getStatus(): AutoIngestStatus {
    return {
      config: this.getConfig(),
      watchingDirs: Array.from(this.watchers.keys()),
      recommendedDirs: this.getRecommendedDirs(),
      recentIngested: [...this.recentIngested],
    };
  }

  public updateConfig(patch: Partial<AutoIngestConfig>, allowWatcherStart = true): AutoIngestStatus {
    const next: AutoIngestConfig = {
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : this.config.enabled,
      watchDirs:
        patch.watchDirs !== undefined
          ? Array.from(
              new Set(
                patch.watchDirs
                  .map((d) => String(d).trim())
                  .filter(Boolean)
                  .map((d) => path.resolve(d))
              )
            )
          : this.config.watchDirs,
      excludePatterns:
        patch.excludePatterns !== undefined
          ? patch.excludePatterns.map((p) => String(p).trim()).filter(Boolean)
          : this.config.excludePatterns,
      minFileSizeBytes:
        patch.minFileSizeBytes !== undefined
          ? Math.max(0, Number(patch.minFileSizeBytes))
          : this.config.minFileSizeBytes,
      stabilityThresholdMs:
        patch.stabilityThresholdMs !== undefined
          ? Math.max(100, Number(patch.stabilityThresholdMs))
          : this.config.stabilityThresholdMs,
      defaultFolderName:
        patch.defaultFolderName !== undefined && patch.defaultFolderName.trim()
          ? patch.defaultFolderName.trim()
          : this.config.defaultFolderName,
    };

    this.config = next;
    this.saveConfigToDisk();

    if (allowWatcherStart) {
      this.stop();
      if (this.config.enabled && this.config.watchDirs.length > 0) {
        this.start();
      }
    }

    return this.getStatus();
  }

  private isInsideManagedLibrary(filePath: string): boolean {
    const resolved = path.resolve(filePath).toLowerCase();
    const dataRoot = path.resolve(this.serverConfig.dataDir).toLowerCase();
    return resolved === dataRoot || resolved.startsWith(`${dataRoot}${path.sep}`);
  }

  private walkDirectory(rootDir: string, currentDir: string, out: string[], depth = 0): void {
    if (depth > 8 || !fs.existsSync(currentDir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(currentDir, entry.name);
      if (this.isInsideManagedLibrary(full)) continue;
      if (entry.isDirectory()) {
        this.walkDirectory(rootDir, full, out, depth + 1);
      } else if (entry.isFile()) {
        if (!isSupportedAssetFilename(entry.name)) continue;
        if (matchesAnyExclude(full, rootDir, this.config.excludePatterns)) continue;
        out.push(full);
      }
    }
  }

  public scanUnarchived(dirs?: string[]): UnarchivedAssetCandidate[] {
    const targetDirs = (dirs && dirs.length > 0 ? dirs : this.config.watchDirs)
      .map((d) => path.resolve(d))
      .filter((d) => fs.existsSync(d) && fs.statSync(d).isDirectory());

    const seenHashes = new Set<string>();
    const candidates: UnarchivedAssetCandidate[] = [];

    for (const rootDir of targetDirs) {
      const files: string[] = [];
      this.walkDirectory(rootDir, rootDir, files);
      for (const filePath of files) {
        try {
          const stat = fs.statSync(filePath);
          if (!stat.isFile() || stat.size < this.config.minFileSizeBytes) continue;
          const sha256 = computeFileSha256(filePath);
          if (seenHashes.has(sha256)) continue;
          seenHashes.add(sha256);

          const existing = this.assets.findAssetBySha256(sha256, false);
          if (existing) continue;

          candidates.push({
            filePath,
            filename: path.basename(filePath),
            ext: path.extname(filePath).toLowerCase(),
            fileSize: stat.size,
            mtime: stat.mtime.toISOString(),
            sha256,
            watchDir: rootDir,
            inferredTool: inferToolFromPath(filePath),
          });
        } catch {
          // skip unreadable files
        }
      }
    }

    candidates.sort((a, b) => b.mtime.localeCompare(a.mtime));
    return candidates;
  }

  public ingestFile(
    filePath: string,
    opts?: { folderPath?: string[]; toolLabel?: string; project?: string; actor?: 'user' | 'mcp' }
  ): AutoIngestRecord {
    const resolved = path.resolve(filePath);
    const stat = fs.statSync(resolved);
    const inferredTool = opts?.toolLabel || inferToolFromPath(resolved) || '本地自动归档';

    const segments = opts?.folderPath?.length
      ? opts.folderPath
      : [this.config.defaultFolderName || '自动归档', inferredTool];
    const { folder } = this.folders.ensureFolderPath({
      path: segments,
      actor: opts?.actor ?? 'user',
    });

    const detail = this.assets.importFromLocalPath({
      sourcePath: resolved,
      storageMode: 'managed',
      tags: ['自动归档', '待整理'],
      folderIds: [folder.id],
      deduplicate: true,
      provenance: {
        sourceType: 'ai_prompt',
        project: opts?.project,
        tool: inferredTool,
        generatedAt: stat.mtime.toISOString(),
        reviewStatus: 'candidate',
        notes: `由 ArtDock 自动归档/补录自 ${resolved}`,
      },
      actor: opts?.actor ?? 'user',
    });

    const record: AutoIngestRecord = {
      filePath: resolved,
      assetId: detail.id,
      displayName: detail.displayName,
      deduplicated: Boolean(detail.deduplicated),
      ingestedAt: new Date().toISOString(),
    };
    this.recentIngested = [record, ...this.recentIngested.slice(0, 49)];
    return record;
  }

  public ingestFiles(
    filePaths: string[],
    opts?: { folderPath?: string[]; toolLabel?: string; project?: string; actor?: 'user' | 'mcp' }
  ): AutoIngestRecord[] {
    const records: AutoIngestRecord[] = [];
    for (const fp of filePaths) {
      try {
        records.push(this.ingestFile(fp, opts));
      } catch {
        // skip individual failing files
      }
    }
    return records;
  }

  private scheduleStabilityCheck(filePath: string, rootDir: string): void {
    const resolved = path.resolve(filePath);
    if (this.isInsideManagedLibrary(resolved)) return;
    if (!isSupportedAssetFilename(resolved)) return;
    if (matchesAnyExclude(resolved, rootDir, this.config.excludePatterns)) return;

    const existingTimer = this.pendingTimers.get(resolved);
    if (existingTimer) clearTimeout(existingTimer);

    const delay = Math.max(300, Math.floor(this.config.stabilityThresholdMs / 2));
    let prevSig: string | null = null;

    const checkOnce = () => {
      try {
        if (!fs.existsSync(resolved)) {
          this.pendingTimers.delete(resolved);
          return;
        }
        const stat = fs.statSync(resolved);
        if (!stat.isFile() || stat.size < this.config.minFileSizeBytes) {
          this.pendingTimers.delete(resolved);
          return;
        }
        const sig = `${stat.size}:${stat.mtimeMs}`;
        if (prevSig && prevSig === sig) {
          this.pendingTimers.delete(resolved);
          // Verify file is readable before ingesting
          const fd = fs.openSync(resolved, 'r');
          fs.closeSync(fd);
          this.ingestFile(resolved);
          return;
        }
        prevSig = sig;
        const nextTimer = setTimeout(checkOnce, delay);
        nextTimer.unref?.();
        this.pendingTimers.set(resolved, nextTimer);
      } catch {
        this.pendingTimers.delete(resolved);
      }
    };

    const timer = setTimeout(checkOnce, delay);
    timer.unref?.();
    this.pendingTimers.set(resolved, timer);
  }

  public start(): void {
    if (this.active || !this.config.enabled) return;
    this.active = true;

    for (const dir of this.config.watchDirs) {
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      try {
        const watcher = fs.watch(dir, { recursive: true }, (_eventType, filename) => {
          if (!filename) return;
          const full = path.join(dir, filename.toString());
          this.scheduleStabilityCheck(full, dir);
        });
        watcher.on('error', () => {
          // fail open on watch error
        });
        this.watchers.set(dir, watcher);
      } catch {
        // platform or permission fallback: periodic sweep still handles this directory
      }
    }

    this.sweepInterval = setInterval(() => {
      if (!this.config.enabled) return;
      const missed = this.scanUnarchived();
      const now = Date.now();
      for (const item of missed) {
        const ageMs = now - Date.parse(item.mtime);
        if (ageMs >= this.config.stabilityThresholdMs) {
          try {
            this.ingestFile(item.filePath);
          } catch {
            // ignore
          }
        }
      }
    }, 30_000);
    this.sweepInterval.unref?.();
  }

  public stop(): void {
    this.active = false;
    for (const watcher of this.watchers.values()) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
    }
    this.watchers.clear();
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    if (this.sweepInterval) {
      clearInterval(this.sweepInterval);
      this.sweepInterval = null;
    }
  }
}
