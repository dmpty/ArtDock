import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import mime from 'mime-types';
import {
  defaultSubcategoryForMajor,
  detectMajorCategory,
  previewIssue,
  validScene,
  type ArtboardBriefRef,
  type AssetBriefRef,
  type AssetCopyright,
  type AssetDetail,
  type AssetProvenance,
  type AssetReferenceInput,
  type AssetSummary,
  type MajorCategory,
  type StorageMode,
} from '@artdock/shared';
import type { ServerConfig } from '../config.js';
import type { AppEventBus } from './eventBus.js';

export class PreviewConfigError extends Error {}

interface AssetRow {
  id: string;
  display_name: string;
  original_filename: string;
  ext: string;
  mime_type: string;
  file_size: number;
  sha256: string;
  storage_mode: StorageMode;
  file_path: string;
  managed_filename: string | null;
  major_category: MajorCategory;
  subcategory_id: string;
  width: number | null;
  height: number | null;
  duration_sec: number | null;
  tags_json: string;
  provenance_json: string;
  copyright_json: string;
  extra_json: string;
  is_trashed: number;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseImageDimensions(buffer: Buffer, ext: string): { width: number; height: number } | null {
  try {
    const lower = ext.toLowerCase();
    // PNG
    if (lower === '.png' && buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    }
    // GIF
    if (lower === '.gif' && buffer.length >= 10 && buffer.subarray(0, 3).toString('ascii') === 'GIF') {
      return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
    }
    // BMP
    if (lower === '.bmp' && buffer.length >= 26 && buffer.subarray(0, 2).toString('ascii') === 'BM') {
      return { width: Math.abs(buffer.readInt32LE(18)), height: Math.abs(buffer.readInt32LE(22)) };
    }
    // JPEG
    if ((lower === '.jpg' || lower === '.jpeg') && buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2;
      while (offset + 8 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          };
        }
        const len = buffer.readUInt16BE(offset + 2);
        if (len < 2) break;
        offset += 2 + len;
      }
    }
    // WebP
    if (lower === '.webp' && buffer.length >= 30 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
      const chunk = buffer.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X' && buffer.length >= 30) {
        const w = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
        const h = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && buffer.length >= 30) {
        const w = buffer.readUInt16LE(26) & 0x3fff;
        const h = buffer.readUInt16LE(28) & 0x3fff;
        return { width: w, height: h };
      }
      if (chunk === 'VP8L' && buffer.length >= 25) {
        const bits = buffer.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
    // SVG
    if (lower === '.svg') {
      const head = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('utf8');
      const vb = head.match(/viewBox\s*=\s*["'][\s,]*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      if (vb) {
        return { width: Math.round(Number(vb[1])), height: Math.round(Number(vb[2])) };
      }
      const w = head.match(/\bwidth\s*=\s*["']([\d.]+)/i);
      const h = head.match(/\bheight\s*=\s*["']([\d.]+)/i);
      if (w && h) {
        return { width: Math.round(Number(w[1])), height: Math.round(Number(h[1])) };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function computeFileSha256(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return hash.digest('hex');
}

export interface ImportCommonOptions {
  displayName?: string;
  majorCategory?: MajorCategory;
  subcategoryId?: string;
  tags?: string[];
  provenance?: Partial<AssetProvenance>;
  copyright?: Partial<AssetCopyright>;
  extra?: Record<string, unknown>;
  sourceAssetIds?: string[];
  sourceReferences?: AssetReferenceInput[];
  folderIds?: string[];
  deduplicate?: boolean;
  allowDuplicate?: boolean;
  actor?: 'user' | 'mcp';
}

export class AssetService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly config: ServerConfig,
    private readonly eventBus: AppEventBus
  ) {}

  public resolveAbsolutePath(asset: Pick<AssetSummary, 'storageMode' | 'filePath' | 'isTrashed'>): string {
    if (asset.storageMode === 'linked') {
      return asset.filePath;
    }
    return path.resolve(this.config.dataDir, asset.filePath);
  }

  private hydrateRow(row: AssetRow): AssetSummary {
    const folderRows = this.db
      .prepare('SELECT folder_id FROM folder_assets WHERE asset_id = ?')
      .all(row.id) as Array<{ folder_id: string }>;
    const upstreamRows = this.db
      .prepare('SELECT source_asset_id FROM asset_references WHERE derived_asset_id = ?')
      .all(row.id) as Array<{ source_asset_id: string }>;
    const downstreamCountRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM asset_references WHERE source_asset_id = ?')
      .get(row.id) as { cnt: number } | undefined;

    const absPath =
      row.storage_mode === 'linked'
        ? row.file_path
        : path.resolve(this.config.dataDir, row.file_path);

    const parsedProv = safeJsonParse<Partial<AssetProvenance>>(row.provenance_json, {});
    const provenance: AssetProvenance = {
      sourceType: parsedProv.sourceType ?? 'original',
      ...parsedProv,
    };

    return {
      id: row.id,
      displayName: row.display_name,
      originalFilename: row.original_filename,
      ext: row.ext,
      mimeType: row.mime_type,
      fileSize: row.file_size,
      sha256: row.sha256,
      storageMode: row.storage_mode,
      filePath: row.file_path,
      majorCategory: row.major_category,
      subcategoryId: row.subcategory_id,
      width: row.width,
      height: row.height,
      durationSec: row.duration_sec,
      tags: safeJsonParse<string[]>(row.tags_json, []),
      provenance,
      copyright: safeJsonParse<AssetCopyright>(row.copyright_json, {}),
      extra: safeJsonParse<Record<string, unknown>>(row.extra_json, {}),
      folderIds: folderRows.map((r) => r.folder_id),
      upstreamIds: upstreamRows.map((r) => r.source_asset_id),
      downstreamCount: Number(downstreamCountRow?.cnt ?? 0),
      isTrashed: Boolean(row.is_trashed),
      trashedAt: row.trashed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      fileExists: fs.existsSync(absPath),
    };
  }

  public listAssets(filter?: {
    majorCategory?: MajorCategory;
    subcategoryId?: string;
    folderId?: string;
    search?: string;
    tag?: string;
    trashed?: boolean;
    storageMode?: StorageMode;
  }): AssetSummary[] {
    const conditions: string[] = [];
    const params: Array<string | number> = [];

    const trashed = filter?.trashed ? 1 : 0;
    conditions.push('a.is_trashed = ?');
    params.push(trashed);

    if (filter?.majorCategory) {
      conditions.push('a.major_category = ?');
      params.push(filter.majorCategory);
    }
    if (filter?.subcategoryId) {
      conditions.push('a.subcategory_id = ?');
      params.push(filter.subcategoryId);
    }
    if (filter?.storageMode) {
      conditions.push('a.storage_mode = ?');
      params.push(filter.storageMode);
    }
    if (filter?.folderId) {
      conditions.push(
        'EXISTS (SELECT 1 FROM folder_assets fa WHERE fa.asset_id = a.id AND fa.folder_id = ?)'
      );
      params.push(filter.folderId);
    }
    if (filter?.search && filter.search.trim()) {
      const q = `%${filter.search.trim()}%`;
      conditions.push(
        '(a.display_name LIKE ? OR a.original_filename LIKE ? OR a.tags_json LIKE ? OR a.provenance_json LIKE ? OR a.copyright_json LIKE ?)'
      );
      params.push(q, q, q, q, q);
    }

    const sql = `
      SELECT a.* FROM assets a
      WHERE ${conditions.join(' AND ')}
      ORDER BY a.updated_at DESC, a.created_at DESC
    `;
    const rows = this.db.prepare(sql).all(...params) as unknown as AssetRow[];
    let results = rows.map((r) => this.hydrateRow(r));
    if (filter?.tag && filter.tag.trim()) {
      const targetTag = filter.tag.trim().toLowerCase();
      results = results.filter((a) => a.tags.some((t) => t.toLowerCase() === targetTag));
    }
    return results;
  }

  public getAssetSummary(id: string): AssetSummary | null {
    const row = this.db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as unknown as
      | AssetRow
      | undefined;
    if (!row) return null;
    return this.hydrateRow(row);
  }

  public findAssetBySha256(sha256: string, includeTrashed = false): AssetDetail | null {
    const clean = sha256.trim().toLowerCase();
    if (!clean) return null;
    const row = (
      includeTrashed
        ? this.db
            .prepare('SELECT id FROM assets WHERE sha256 = ? ORDER BY is_trashed ASC, created_at ASC LIMIT 1')
            .get(clean)
        : this.db
            .prepare('SELECT id FROM assets WHERE sha256 = ? AND is_trashed = 0 ORDER BY created_at ASC LIMIT 1')
            .get(clean)
    ) as { id: string } | undefined;
    if (!row) return null;
    return this.getAssetDetail(row.id);
  }

  public checkAssetExists(input: {
    sourcePath?: string;
    sha256?: string;
    includeTrashed?: boolean;
  }): { exists: boolean; sha256: string; asset: AssetDetail | null } {
    let sha256 = input.sha256?.trim().toLowerCase() ?? '';
    if (!sha256 && input.sourcePath) {
      const resolved = path.resolve(input.sourcePath);
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        throw new Error(`本地文件不存在或不是有效文件: ${resolved}`);
      }
      sha256 = computeFileSha256(resolved);
    }
    if (!sha256) {
      throw new Error('请提供 sourcePath 或 sha256');
    }
    const asset = this.findAssetBySha256(sha256, Boolean(input.includeTrashed));
    return {
      exists: Boolean(asset),
      sha256,
      asset,
    };
  }

  private mergeDuplicateAsset(existing: AssetDetail, input: ImportCommonOptions): AssetDetail {
    const now = new Date().toISOString();
    let changed = false;

    // 1. Merge folderIds (non-destructive)
    if (input.folderIds?.length) {
      const insertFolder = this.db.prepare(
        'INSERT OR IGNORE INTO folder_assets (folder_id, asset_id, added_at) VALUES (?, ?, ?)'
      );
      for (const fId of input.folderIds) {
        if (!existing.folderIds.includes(fId)) {
          const exists = this.db.prepare('SELECT id FROM virtual_folders WHERE id = ?').get(fId);
          if (exists) {
            insertFolder.run(fId, existing.id, now);
            changed = true;
          }
        }
      }
    }

    // 2. Merge upstream references
    const refPairs = this.collectReferenceInputs(input.sourceAssetIds, input.sourceReferences);
    if (refPairs.length > 0) {
      const upsertRef = this.db.prepare(
        `INSERT INTO asset_references (source_asset_id, derived_asset_id, relation_note, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(source_asset_id, derived_asset_id) DO UPDATE SET
           relation_note = CASE
             WHEN asset_references.relation_note = '' AND excluded.relation_note != '' THEN excluded.relation_note
             ELSE asset_references.relation_note
           END`
      );
      for (const ref of refPairs) {
        if (ref.assetId && ref.assetId !== existing.id && this.getAssetSummary(ref.assetId)) {
          upsertRef.run(ref.assetId, existing.id, ref.relationNote ?? '', now);
          changed = true;
        }
      }
    }

    // 3. Merge tags (case-insensitive dedupe)
    let nextTags = existing.tags;
    if (input.tags?.length) {
      const seen = new Set(existing.tags.map((t) => t.toLowerCase()));
      const additions: string[] = [];
      for (const rawTag of input.tags) {
        const t = rawTag.trim();
        if (t && !seen.has(t.toLowerCase())) {
          seen.add(t.toLowerCase());
          additions.push(t);
        }
      }
      if (additions.length > 0) {
        nextTags = [...existing.tags, ...additions];
        changed = true;
      }
    }

    // 4. Fill only missing fields in provenance, copyright, and extra
    let nextProvenance = existing.provenance;
    if (input.provenance) {
      const mergedProv: AssetProvenance = { ...existing.provenance };
      let provChanged = false;
      for (const [k, v] of Object.entries(input.provenance)) {
        if (v === undefined || v === null || v === '') continue;
        const cur = (mergedProv as unknown as Record<string, unknown>)[k];
        if (cur === undefined || cur === null || cur === '' || (k === 'sourceType' && cur === 'original' && v !== 'original')) {
          (mergedProv as unknown as Record<string, unknown>)[k] = v;
          provChanged = true;
        }
      }
      if (provChanged) {
        nextProvenance = mergedProv;
        changed = true;
      }
    }

    let nextCopyright = existing.copyright;
    if (input.copyright) {
      const mergedCopy: AssetCopyright = { ...existing.copyright };
      let copyChanged = false;
      for (const [k, v] of Object.entries(input.copyright)) {
        if (v === undefined || v === null || v === '') continue;
        const cur = (mergedCopy as unknown as Record<string, unknown>)[k];
        if (cur === undefined || cur === null || cur === '') {
          (mergedCopy as unknown as Record<string, unknown>)[k] = v;
          copyChanged = true;
        }
      }
      if (copyChanged) {
        nextCopyright = mergedCopy;
        changed = true;
      }
    }

    let nextExtra = existing.extra;
    if (input.extra && Object.keys(input.extra).length > 0) {
      const mergedExtra = { ...existing.extra };
      let extraChanged = false;
      for (const [k, v] of Object.entries(input.extra)) {
        if (v !== undefined && !(k in mergedExtra)) {
          mergedExtra[k] = v;
          extraChanged = true;
        }
      }
      if (extraChanged) {
        nextExtra = mergedExtra;
        changed = true;
      }
    }

    if (changed) {
      this.db
        .prepare(
          `UPDATE assets
           SET tags_json = ?, provenance_json = ?, copyright_json = ?, extra_json = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          JSON.stringify(nextTags),
          JSON.stringify(nextProvenance),
          JSON.stringify(nextCopyright),
          JSON.stringify(nextExtra),
          now,
          existing.id
        );

      this.eventBus.emit({
        type: 'asset:changed',
        actor: input.actor ?? 'user',
        targetId: existing.id,
        summary: `复用已存在资产「${existing.displayName}」（哈希去重并合并元数据）`,
      });
    }

    const refreshed = this.getAssetDetail(existing.id)!;
    return { ...refreshed, deduplicated: true };
  }

  private collectReferenceInputs(
    sourceAssetIds?: string[],
    sourceReferences?: AssetReferenceInput[]
  ): AssetReferenceInput[] {
    const map = new Map<string, string>();
    for (const id of sourceAssetIds ?? []) {
      if (id) map.set(id, map.get(id) ?? '');
    }
    for (const ref of sourceReferences ?? []) {
      if (ref?.assetId) {
        map.set(ref.assetId, ref.relationNote?.trim() ?? map.get(ref.assetId) ?? '');
      }
    }
    return Array.from(map.entries()).map(([assetId, relationNote]) => ({ assetId, relationNote }));
  }

  public getAssetDetail(id: string): AssetDetail | null {
    const summary = this.getAssetSummary(id);
    if (!summary) return null;

    const upstreamRows = this.db
      .prepare(
        `SELECT a.id, a.display_name, a.major_category, a.subcategory_id, a.ext, r.relation_note
         FROM asset_references r
         JOIN assets a ON a.id = r.source_asset_id
         WHERE r.derived_asset_id = ?
         ORDER BY r.created_at ASC`
      )
      .all(id) as Array<{
      id: string;
      display_name: string;
      major_category: MajorCategory;
      subcategory_id: string;
      ext: string;
      relation_note: string;
    }>;

    const downstreamRows = this.db
      .prepare(
        `SELECT a.id, a.display_name, a.major_category, a.subcategory_id, a.ext, r.relation_note
         FROM asset_references r
         JOIN assets a ON a.id = r.derived_asset_id
         WHERE r.source_asset_id = ?
         ORDER BY r.created_at ASC`
      )
      .all(id) as Array<{
      id: string;
      display_name: string;
      major_category: MajorCategory;
      subcategory_id: string;
      ext: string;
      relation_note: string;
    }>;

    const artboardRows = this.db
      .prepare('SELECT id, name, project_id, layers_json FROM artboards')
      .all() as Array<{ id: string; name: string; project_id: string | null; layers_json: string }>;

    const artboardRefs: ArtboardBriefRef[] = [];
    for (const ab of artboardRows) {
      if (ab.layers_json.includes(id)) {
        const layers = safeJsonParse<Array<{ assetId?: string }>>(ab.layers_json, []);
        if (layers.some((l) => l.assetId === id)) {
          artboardRefs.push({ id: ab.id, name: ab.name, projectId: ab.project_id });
        }
      }
    }

    const mapRef = (r: {
      id: string;
      display_name: string;
      major_category: MajorCategory;
      subcategory_id: string;
      ext: string;
      relation_note: string;
    }): AssetBriefRef => ({
      id: r.id,
      displayName: r.display_name,
      majorCategory: r.major_category,
      subcategoryId: r.subcategory_id,
      ext: r.ext,
      relationNote: r.relation_note || undefined,
    });

    return {
      ...summary,
      upstreamAssets: upstreamRows.map(mapRef),
      downstreamAssets: downstreamRows.map(mapRef),
      artboardRefs,
    };
  }

  private resolveCategoryPair(
    originalFilename: string,
    majorCategory?: MajorCategory,
    subcategoryId?: string
  ): { majorCategory: MajorCategory; subcategoryId: string } {
    if (subcategoryId) {
      const sub = this.db
        .prepare('SELECT id, major_category FROM subcategories WHERE id = ?')
        .get(subcategoryId) as { id: string; major_category: MajorCategory } | undefined;
      if (sub) {
        return { majorCategory: sub.major_category, subcategoryId: sub.id };
      }
    }
    const major = majorCategory ?? detectMajorCategory(originalFilename);
    return { majorCategory: major, subcategoryId: defaultSubcategoryForMajor(major) };
  }

  public importFromBuffer(
    input: ImportCommonOptions & {
      buffer: Buffer;
      originalFilename: string;
      mimeType?: string;
    }
  ): AssetDetail {
    const sha256 = crypto.createHash('sha256').update(input.buffer).digest('hex');
    const shouldDeduplicate = input.allowDuplicate ? false : (input.deduplicate ?? true);
    if (shouldDeduplicate) {
      const existing = this.findAssetBySha256(sha256, false);
      if (existing) {
        return this.mergeDuplicateAsset(existing, input);
      }
    }

    const id = crypto.randomUUID();
    const safeOrigName = path.basename(input.originalFilename || 'unnamed.bin');
    const ext = path.extname(safeOrigName).toLowerCase() || '.bin';
    const managedFilename = `${id}${ext}`;
    const relPath = path.posix.join('library', managedFilename);
    const absPath = path.join(this.config.libraryDir, managedFilename);

    fs.writeFileSync(absPath, input.buffer);

    const mimeType =
      input.mimeType || (mime.lookup(safeOrigName) as string) || 'application/octet-stream';
    const { majorCategory, subcategoryId } = this.resolveCategoryPair(
      safeOrigName,
      input.majorCategory,
      input.subcategoryId
    );
    const dims = majorCategory === '2d' ? parseImageDimensions(input.buffer, ext) : null;
    const now = new Date().toISOString();
    const displayName =
      input.displayName?.trim() || path.basename(safeOrigName, path.extname(safeOrigName)) || safeOrigName;

    const hasRefs = Boolean(input.sourceAssetIds?.length || input.sourceReferences?.length);
    const provenance: AssetProvenance = {
      sourceType: input.provenance?.sourceType ?? (hasRefs ? 'derived_asset' : 'original'),
      ...input.provenance,
    };

    this.db
      .prepare(
        `INSERT INTO assets (
          id, display_name, original_filename, ext, mime_type, file_size, sha256,
          storage_mode, file_path, managed_filename, major_category, subcategory_id,
          width, height, duration_sec, tags_json, provenance_json, copyright_json, extra_json,
          is_trashed, trashed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'managed', ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, NULL, ?, ?)`
      )
      .run(
        id,
        displayName,
        safeOrigName,
        ext,
        mimeType,
        input.buffer.length,
        sha256,
        relPath,
        managedFilename,
        majorCategory,
        subcategoryId,
        dims?.width ?? null,
        dims?.height ?? null,
        JSON.stringify(input.tags ?? []),
        JSON.stringify(provenance),
        JSON.stringify(input.copyright ?? {}),
        JSON.stringify(input.extra ?? {}),
        now,
        now
      );

    this.applyInitialRelations(id, input.sourceAssetIds, input.sourceReferences, input.folderIds, now);

    this.eventBus.emit({
      type: 'asset:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `导入资产「${displayName}」`,
    });

    return { ...this.getAssetDetail(id)!, deduplicated: false };
  }

  public importFromLocalPath(
    input: ImportCommonOptions & {
      sourcePath: string;
      storageMode?: StorageMode;
    }
  ): AssetDetail {
    const resolvedSource = path.resolve(input.sourcePath);
    if (!fs.existsSync(resolvedSource)) {
      throw new Error(`本地文件不存在: ${resolvedSource}`);
    }
    const stat = fs.statSync(resolvedSource);
    if (!stat.isFile()) {
      throw new Error(`目标不是有效文件: ${resolvedSource}`);
    }

    const sha256 = computeFileSha256(resolvedSource);
    const shouldDeduplicate = input.allowDuplicate ? false : (input.deduplicate ?? true);
    if (shouldDeduplicate) {
      const existing = this.findAssetBySha256(sha256, false);
      if (existing) {
        return this.mergeDuplicateAsset(existing, input);
      }
    }

    const storageMode: StorageMode = input.storageMode ?? 'managed';
    const safeOrigName = path.basename(resolvedSource);
    const ext = path.extname(safeOrigName).toLowerCase() || '.bin';
    const id = crypto.randomUUID();
    const mimeType = (mime.lookup(safeOrigName) as string) || 'application/octet-stream';
    const { majorCategory, subcategoryId } = this.resolveCategoryPair(
      safeOrigName,
      input.majorCategory,
      input.subcategoryId
    );

    let filePath: string;
    let managedFilename: string | null = null;
    if (storageMode === 'managed') {
      managedFilename = `${id}${ext}`;
      const destPath = path.join(this.config.libraryDir, managedFilename);
      fs.copyFileSync(resolvedSource, destPath);
      filePath = path.posix.join('library', managedFilename);
    } else {
      filePath = resolvedSource;
    }

    let dims: { width: number; height: number } | null = null;
    if (majorCategory === '2d' && stat.size <= 50 * 1024 * 1024) {
      const headSize = Math.min(stat.size, 65536);
      const fd = fs.openSync(resolvedSource, 'r');
      try {
        const buf = Buffer.alloc(headSize);
        fs.readSync(fd, buf, 0, headSize, 0);
        dims = parseImageDimensions(buf, ext);
      } finally {
        fs.closeSync(fd);
      }
    }

    const now = new Date().toISOString();
    const displayName =
      input.displayName?.trim() || path.basename(safeOrigName, path.extname(safeOrigName)) || safeOrigName;
    const hasRefs = Boolean(input.sourceAssetIds?.length || input.sourceReferences?.length);
    const provenance: AssetProvenance = {
      sourceType: input.provenance?.sourceType ?? (hasRefs ? 'derived_asset' : 'original'),
      ...input.provenance,
    };

    this.db
      .prepare(
        `INSERT INTO assets (
          id, display_name, original_filename, ext, mime_type, file_size, sha256,
          storage_mode, file_path, managed_filename, major_category, subcategory_id,
          width, height, duration_sec, tags_json, provenance_json, copyright_json, extra_json,
          is_trashed, trashed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, NULL, ?, ?)`
      )
      .run(
        id,
        displayName,
        safeOrigName,
        ext,
        mimeType,
        stat.size,
        sha256,
        storageMode,
        filePath,
        managedFilename,
        majorCategory,
        subcategoryId,
        dims?.width ?? null,
        dims?.height ?? null,
        JSON.stringify(input.tags ?? []),
        JSON.stringify(provenance),
        JSON.stringify(input.copyright ?? {}),
        JSON.stringify(input.extra ?? {}),
        now,
        now
      );

    this.applyInitialRelations(id, input.sourceAssetIds, input.sourceReferences, input.folderIds, now);

    this.eventBus.emit({
      type: 'asset:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `导入本地资产「${displayName}」（${storageMode === 'managed' ? '托管副本' : '外部链接'}）`,
    });

    return { ...this.getAssetDetail(id)!, deduplicated: false };
  }

  private applyInitialRelations(
    assetId: string,
    sourceAssetIds?: string[],
    sourceReferences?: AssetReferenceInput[],
    folderIds?: string[],
    now?: string
  ): void {
    const ts = now ?? new Date().toISOString();
    const refPairs = this.collectReferenceInputs(sourceAssetIds, sourceReferences);
    if (refPairs.length > 0) {
      const insertRef = this.db.prepare(
        `INSERT OR IGNORE INTO asset_references (source_asset_id, derived_asset_id, relation_note, created_at)
         VALUES (?, ?, ?, ?)`
      );
      for (const ref of refPairs) {
        if (ref.assetId && ref.assetId !== assetId && this.getAssetSummary(ref.assetId)) {
          insertRef.run(ref.assetId, assetId, ref.relationNote ?? '', ts);
        }
      }
    }
    if (folderIds?.length) {
      const insertFolder = this.db.prepare(
        `INSERT OR IGNORE INTO folder_assets (folder_id, asset_id, added_at) VALUES (?, ?, ?)`
      );
      for (const fId of folderIds) {
        const exists = this.db.prepare('SELECT id FROM virtual_folders WHERE id = ?').get(fId);
        if (exists) {
          insertFolder.run(fId, assetId, ts);
        }
      }
    }
  }

  /**
   * Logical metadata update only. NEVER modifies local physical files or file paths.
   */
  public updateAssetMetadata(
    id: string,
    patch: {
      displayName?: string;
      majorCategory?: MajorCategory;
      subcategoryId?: string;
      tags?: string[];
      provenance?: Partial<AssetProvenance>;
      copyright?: Partial<AssetCopyright>;
      extra?: Record<string, unknown>;
      sourceAssetIds?: string[];
      width?: number | null;
      height?: number | null;
      durationSec?: number | null;
      actor?: 'user' | 'mcp';
    }
  ): AssetDetail {
    const existing = this.getAssetSummary(id);
    if (!existing) {
      throw new Error(`资产不存在: ${id}`);
    }

    const { preview3d, preview3dScenes } = patch.extra ?? {};
    if (preview3d != null || preview3dScenes != null) {
      const references = new Map<string, AssetSummary | null>();
      const lookup = (assetId: string) => {
        if (!references.has(assetId)) references.set(assetId, this.getAssetSummary(assetId));
        return references.get(assetId);
      };
      const validate = (value: unknown, chapter: boolean) => {
        if (!validScene(value)) throw new PreviewConfigError('预览组合无效，请检查版本、模型、帧率和起止帧。');
        const issue = previewIssue(value, id, lookup, chapter);
        if (issue) throw new PreviewConfigError(issue);
      };
      if (preview3d != null) validate(preview3d, false);
      if (preview3dScenes != null) {
        if (!Array.isArray(preview3dScenes)) throw new PreviewConfigError('录像分段必须是数组。');
        for (const chapter of preview3dScenes) validate(chapter, true);
      }
    }

    let majorCategory = patch.majorCategory ?? existing.majorCategory;
    let subcategoryId = patch.subcategoryId ?? existing.subcategoryId;
    if (patch.subcategoryId) {
      const sub = this.db
        .prepare('SELECT id, major_category FROM subcategories WHERE id = ?')
        .get(patch.subcategoryId) as { id: string; major_category: MajorCategory } | undefined;
      if (sub) {
        majorCategory = sub.major_category;
        subcategoryId = sub.id;
      }
    } else if (patch.majorCategory && patch.majorCategory !== existing.majorCategory) {
      subcategoryId = defaultSubcategoryForMajor(patch.majorCategory);
    }

    const displayName =
      patch.displayName !== undefined && patch.displayName.trim()
        ? patch.displayName.trim()
        : existing.displayName;
    const tags = patch.tags !== undefined ? patch.tags.map((t) => t.trim()).filter(Boolean) : existing.tags;
    const provenance: AssetProvenance =
      patch.provenance !== undefined
        ? { ...existing.provenance, ...patch.provenance }
        : existing.provenance;
    const copyright: AssetCopyright =
      patch.copyright !== undefined
        ? { ...existing.copyright, ...patch.copyright }
        : existing.copyright;
    const extra = patch.extra !== undefined ? { ...existing.extra, ...patch.extra } : existing.extra;
    const width = patch.width !== undefined ? patch.width : existing.width;
    const height = patch.height !== undefined ? patch.height : existing.height;
    const durationSec = patch.durationSec !== undefined ? patch.durationSec : existing.durationSec;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE assets
         SET display_name = ?, major_category = ?, subcategory_id = ?,
             tags_json = ?, provenance_json = ?, copyright_json = ?, extra_json = ?,
             width = ?, height = ?, duration_sec = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        displayName,
        majorCategory,
        subcategoryId,
        JSON.stringify(tags),
        JSON.stringify(provenance),
        JSON.stringify(copyright),
        JSON.stringify(extra),
        width,
        height,
        durationSec,
        now,
        id
      );

    if (patch.sourceAssetIds !== undefined) {
      this.db.prepare('DELETE FROM asset_references WHERE derived_asset_id = ?').run(id);
      const insertRef = this.db.prepare(
        `INSERT OR IGNORE INTO asset_references (source_asset_id, derived_asset_id, relation_note, created_at)
         VALUES (?, ?, '', ?)`
      );
      for (const srcId of patch.sourceAssetIds) {
        if (srcId && srcId !== id && this.getAssetSummary(srcId)) {
          insertRef.run(srcId, id, now);
        }
      }
    }

    this.eventBus.emit({
      type: 'asset:changed',
      actor: patch.actor ?? 'user',
      targetId: id,
      summary: `更新资产「${displayName}」属性`,
    });

    return this.getAssetDetail(id)!;
  }

  public addAssetReference(
    sourceAssetId: string,
    derivedAssetId: string,
    relationNote = '',
    actor: 'user' | 'mcp' = 'user'
  ): AssetDetail {
    if (sourceAssetId === derivedAssetId) {
      throw new Error('资产不能引用自身');
    }
    if (!this.getAssetSummary(sourceAssetId)) {
      throw new Error(`源资产不存在: ${sourceAssetId}`);
    }
    if (!this.getAssetSummary(derivedAssetId)) {
      throw new Error(`派生资产不存在: ${derivedAssetId}`);
    }
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO asset_references (source_asset_id, derived_asset_id, relation_note, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(source_asset_id, derived_asset_id) DO UPDATE SET relation_note = excluded.relation_note`
      )
      .run(sourceAssetId, derivedAssetId, relationNote, now);

    this.eventBus.emit({
      type: 'asset:changed',
      actor,
      targetId: derivedAssetId,
      summary: `关联资产血缘引用`,
    });
    return this.getAssetDetail(derivedAssetId)!;
  }

  public removeAssetReference(
    sourceAssetId: string,
    derivedAssetId: string,
    actor: 'user' | 'mcp' = 'user'
  ): AssetDetail {
    this.db
      .prepare('DELETE FROM asset_references WHERE source_asset_id = ? AND derived_asset_id = ?')
      .run(sourceAssetId, derivedAssetId);

    this.eventBus.emit({
      type: 'asset:changed',
      actor,
      targetId: derivedAssetId,
      summary: `移除资产血缘引用`,
    });
    return this.getAssetDetail(derivedAssetId)!;
  }

  public exportToLocalPath(
    assetId: string,
    destinationPath: string,
    useDisplayName = false
  ): { exportedPath: string; fileSize: number } {
    const asset = this.getAssetSummary(assetId);
    if (!asset) {
      throw new Error(`资产不存在: ${assetId}`);
    }
    const srcAbs = this.resolveAbsolutePath(asset);
    if (!fs.existsSync(srcAbs)) {
      throw new Error(`源文件丢失，无法导出: ${srcAbs}`);
    }

    let targetAbs = path.resolve(destinationPath);
    const defaultName = useDisplayName
      ? `${asset.displayName.replace(/[<>:"/\\|?*]+/g, '_')}${asset.ext}`
      : asset.originalFilename;

    if (fs.existsSync(targetAbs) && fs.statSync(targetAbs).isDirectory()) {
      targetAbs = path.join(targetAbs, defaultName);
    } else if (destinationPath.endsWith('/') || destinationPath.endsWith('\\')) {
      fs.mkdirSync(targetAbs, { recursive: true });
      targetAbs = path.join(targetAbs, defaultName);
    } else {
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
    }

    fs.copyFileSync(srcAbs, targetAbs);
    const stat = fs.statSync(targetAbs);
    return { exportedPath: targetAbs, fileSize: stat.size };
  }

  public trashAsset(assetId: string, actor: 'user' | 'mcp' = 'user'): AssetSummary {
    const row = this.db.prepare('SELECT * FROM assets WHERE id = ?').get(assetId) as unknown as
      | AssetRow
      | undefined;
    if (!row) {
      throw new Error(`资产不存在: ${assetId}`);
    }
    if (row.is_trashed) {
      return this.hydrateRow(row);
    }

    let nextFilePath = row.file_path;
    if (row.storage_mode === 'managed') {
      const currentAbs = path.resolve(this.config.dataDir, row.file_path);
      const managedName = row.managed_filename || path.basename(row.file_path);
      const trashAbs = path.join(this.config.trashDir, managedName);
      if (fs.existsSync(currentAbs)) {
        fs.renameSync(currentAbs, trashAbs);
      }
      nextFilePath = path.posix.join('trash', managedName);
    }

    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE assets SET is_trashed = 1, trashed_at = ?, file_path = ?, updated_at = ? WHERE id = ?')
      .run(now, nextFilePath, now, assetId);

    this.eventBus.emit({
      type: 'asset:changed',
      actor,
      targetId: assetId,
      summary: `将资产「${row.display_name}」移入回收站`,
    });

    return this.getAssetSummary(assetId)!;
  }

  public restoreAsset(assetId: string, actor: 'user' | 'mcp' = 'user'): AssetSummary {
    const row = this.db.prepare('SELECT * FROM assets WHERE id = ?').get(assetId) as unknown as
      | AssetRow
      | undefined;
    if (!row) {
      throw new Error(`资产不存在: ${assetId}`);
    }
    if (!row.is_trashed) {
      return this.hydrateRow(row);
    }

    let nextFilePath = row.file_path;
    if (row.storage_mode === 'managed') {
      const currentAbs = path.resolve(this.config.dataDir, row.file_path);
      const managedName = row.managed_filename || path.basename(row.file_path);
      const libraryAbs = path.join(this.config.libraryDir, managedName);
      if (fs.existsSync(currentAbs)) {
        fs.renameSync(currentAbs, libraryAbs);
      }
      nextFilePath = path.posix.join('library', managedName);
    }

    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE assets SET is_trashed = 0, trashed_at = NULL, file_path = ?, updated_at = ? WHERE id = ?')
      .run(nextFilePath, now, assetId);

    this.eventBus.emit({
      type: 'asset:changed',
      actor,
      targetId: assetId,
      summary: `从回收站还原资产「${row.display_name}」`,
    });

    return this.getAssetSummary(assetId)!;
  }

  public permanentlyDeleteAsset(assetId: string, actor: 'user' | 'mcp' = 'user'): void {
    const row = this.db.prepare('SELECT * FROM assets WHERE id = ?').get(assetId) as unknown as
      | AssetRow
      | undefined;
    if (!row) {
      throw new Error(`资产不存在: ${assetId}`);
    }

    if (row.storage_mode === 'managed') {
      const absPath = path.resolve(this.config.dataDir, row.file_path);
      if (fs.existsSync(absPath)) {
        fs.unlinkSync(absPath);
      }
    }

    this.db.prepare('DELETE FROM assets WHERE id = ?').run(assetId);

    this.eventBus.emit({
      type: 'asset:changed',
      actor,
      targetId: assetId,
      summary: `彻底删除资产「${row.display_name}」`,
    });
  }

  public emptyTrash(actor: 'user' | 'mcp' = 'user'): { deletedCount: number } {
    const trashed = this.db
      .prepare('SELECT id FROM assets WHERE is_trashed = 1')
      .all() as Array<{ id: string }>;
    for (const row of trashed) {
      this.permanentlyDeleteAsset(row.id, actor);
    }
    return { deletedCount: trashed.length };
  }
}
