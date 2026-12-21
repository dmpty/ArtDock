import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isSupportedAssetFilename } from '@artdock/shared';

interface HookCliArgs {
  client: 'codex' | 'agy';
  dataDir: string;
  codexHome?: string;
}

const EXCLUDE_NAME_REGEX =
  /(?:\.(?:tmp|part|crdownload)$|^thumb_|_thumb\.|^debug_|_debug\.|screenshot)/i;
const SKIP_INTENT_REGEX =
  /(?:不要入库|不用入库|无需入库|不入库|跳过入库|跳过\s*artdock|skip\s+artdock|暂未入库|MCP\s*(?:暂)?不可用)/i;

function parseArgs(argv: string[]): HookCliArgs {
  let client: 'codex' | 'agy' = 'codex';
  let dataDir = process.env.ARTDOCK_DATA_DIR || '';
  let codexHome = process.env.CODEX_HOME;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--client' && argv[i + 1]) {
      const v = argv[++i].toLowerCase();
      client = v === 'agy' || v === 'antigravity' ? 'agy' : 'codex';
    } else if (a === '--data-dir' && argv[i + 1]) {
      dataDir = argv[++i];
    } else if (a === '--codex-home' && argv[i + 1]) {
      codexHome = argv[++i];
    }
  }

  return { client, dataDir, codexHome };
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    process.stdin.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', () => resolve(''));
    // Safety timeout so hook never hangs if stdin isn't closed
    setTimeout(() => resolve(Buffer.concat(chunks).toString('utf8')), 1500).unref();
  });
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function loadRemindedHashes(statePath: string): Set<string> {
  try {
    if (!fs.existsSync(statePath)) return new Set();
    const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8')) as { hashes?: string[] };
    return new Set(Array.isArray(parsed.hashes) ? parsed.hashes : []);
  } catch {
    return new Set();
  }
}

function saveRemindedHashes(statePath: string, hashes: Set<string>): void {
  try {
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(
      statePath,
      JSON.stringify({ hashes: Array.from(hashes).slice(-200), updatedAt: new Date().toISOString() }),
      'utf8'
    );
  } catch {
    // ignore state persistence failures
  }
}

function listCandidateMediaFiles(dir: string, recursive: boolean): string[] {
  if (!dir || !fs.existsSync(dir)) return [];
  const results: string[] = [];

  const walk = (current: string, depth: number) => {
    if (depth > 3) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (
        entry.name.startsWith('.') ||
        entry.name === 'scratch' ||
        entry.name === 'browser_sandbox' ||
        entry.name === 'node_modules'
      ) {
        continue;
      }
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (recursive) walk(full, depth + 1);
      } else if (entry.isFile()) {
        if (!isSupportedAssetFilename(entry.name)) continue;
        if (EXCLUDE_NAME_REGEX.test(entry.name)) continue;
        try {
          const stat = fs.statSync(full);
          if (stat.size >= 1024) {
            results.push(full);
          }
        } catch {
          // ignore
        }
      }
    }
  };

  walk(dir, 0);
  return results;
}

function findUnarchivedInDb(
  dbPath: string,
  filePaths: string[],
  alreadyReminded: Set<string>
): Array<{ filePath: string; sha256: string }> {
  if (filePaths.length === 0 || !fs.existsSync(dbPath)) return [];

  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const stmt = db.prepare('SELECT 1 FROM assets WHERE sha256 = ? AND is_trashed = 0 LIMIT 1');
    const unarchived: Array<{ filePath: string; sha256: string }> = [];

    for (const fp of filePaths) {
      try {
        const hash = sha256File(fp);
        if (alreadyReminded.has(hash)) continue;
        const row = stmt.get(hash);
        if (!row) {
          unarchived.push({ filePath: fp, sha256: hash });
        }
      } catch {
        // skip unreadable file
      }
    }
    return unarchived;
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

function buildReminderReason(clientLabel: string, items: Array<{ filePath: string }>): string {
  const listText = items.map((i) => `- ${i.filePath}`).join('\n');
  return [
    `ArtDock 防遗漏检查（${clientLabel}）：检测到本会话生成但尚未入库 ArtDock 的美术资产（共 ${items.length} 个）：`,
    listText,
    '若用户未明确要求跳过入库，请按 artdock Skill 立即完成：',
    '1. 调用 import_local_asset（managed 模式）入库并真实记录项目、用途、工具、Prompt 等元数据（未知模型/Seed/版权留空，严禁编造）；',
    '2. 调用 ensure_virtual_folder_path 按项目归档虚拟文件夹；',
    '3. 若有 ≥2 个候选方案，调用 create_candidate_showcase_artboard 排版展示并向用户提供 webUrl 访问链接。',
    '若用户已明确要求不入库，或 ArtDock MCP 暂不可用，请简要说明情况后直接结束。',
  ].join('\n');
}

export async function runClientHook(
  rawStdin: string,
  args: HookCliArgs
): Promise<Record<string, unknown> | null> {
  if (!args.dataDir) {
    return args.client === 'agy' ? {} : null;
  }
  const dbPath = path.join(path.resolve(args.dataDir), 'artdock.db');
  if (!fs.existsSync(dbPath)) {
    return args.client === 'agy' ? {} : null;
  }

  let payload: Record<string, unknown>;
  try {
    payload = rawStdin.trim() ? (JSON.parse(rawStdin) as Record<string, unknown>) : {};
  } catch {
    return args.client === 'agy' ? {} : null;
  }

  if (args.client === 'codex') {
    if (payload.stop_hook_active === true) return null;
    const lastMsg = typeof payload.last_assistant_message === 'string' ? payload.last_assistant_message : '';
    if (lastMsg && SKIP_INTENT_REGEX.test(lastMsg)) return null;

    const sessionId = typeof payload.session_id === 'string' ? payload.session_id.trim() : '';
    if (!sessionId) return null;

    const codexHome = path.resolve(args.codexHome || path.join(os.homedir(), '.codex'));
    const sessionGenDir = path.join(codexHome, 'generated_images', sessionId);
    const mediaFiles = listCandidateMediaFiles(sessionGenDir, true);
    if (mediaFiles.length === 0) return null;

    const statePath = path.join(os.tmpdir(), 'artdock-hook-state', `codex-${sessionId}.json`);
    const reminded = loadRemindedHashes(statePath);
    const unarchived = findUnarchivedInDb(dbPath, mediaFiles, reminded);
    if (unarchived.length === 0) return null;

    for (const item of unarchived) reminded.add(item.sha256);
    saveRemindedHashes(statePath, reminded);

    return {
      decision: 'block',
      reason: buildReminderReason('Codex', unarchived),
    };
  }

  // Antigravity (Stop event)
  const terminationReason =
    typeof payload.terminationReason === 'string' ? payload.terminationReason : '';
  if (terminationReason && terminationReason !== 'NO_TOOL_CALL') {
    return {};
  }
  if (payload.continuationActive === true) {
    return {};
  }
  const lastUserInput = typeof payload.lastUserInput === 'string' ? payload.lastUserInput : '';
  if (lastUserInput && SKIP_INTENT_REGEX.test(lastUserInput)) {
    return {};
  }

  const artifactDir =
    typeof payload.artifactDirectoryPath === 'string' ? payload.artifactDirectoryPath.trim() : '';
  if (!artifactDir || !fs.existsSync(artifactDir)) {
    return {};
  }

  const mediaFiles = listCandidateMediaFiles(artifactDir, false);
  if (mediaFiles.length === 0) {
    return {};
  }

  const statePath = path.join(artifactDir, 'scratch', '.artdock_hook_state.json');
  const reminded = loadRemindedHashes(statePath);
  const unarchived = findUnarchivedInDb(dbPath, mediaFiles, reminded);
  if (unarchived.length === 0) {
    return {};
  }

  for (const item of unarchived) reminded.add(item.sha256);
  saveRemindedHashes(statePath, reminded);

  return {
    decision: 'continue',
    reason: buildReminderReason('Antigravity', unarchived),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    const raw = await readStdin();
    const out = await runClientHook(raw, args);
    if (out !== null) {
      process.stdout.write(`${JSON.stringify(out)}\n`);
    }
  } catch {
    // Strictly fail-open: never break user conversations
    if (args.client === 'agy') {
      process.stdout.write('{}\n');
    }
  }
}

// Only auto-execute when invoked directly as CLI
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath.endsWith('clientHook.js') || invokedPath.endsWith('clientHook.ts')) {
  main().catch(() => {
    process.exit(0);
  });
}
