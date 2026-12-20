import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import mime from 'mime-types';
import {
  defaultSubcategoryForMajor,
  detectMajorCategory,
  type ArtboardBriefRef,
  type AssetBriefRef,
  type AssetCopyright,
  type AssetDetail,
  type AssetProvenance,
  type AssetSummary,
  type MajorCategory,
  type StorageMode,
} from '@artdock/shared';
import type { ServerConfig } from '../config.js';
import type { AppEventBus } from './eventBus.js';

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
  folderIds?: string[];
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
    const id = crypto.randomUUID();
    const safeOrigName = path.basename(input.originalFilename || 'unnamed.bin');
    const ext = path.extname(safeOrigName).toLowerCase() || '.bin';
    const managedFilename = `${id}${ext}`;
    const relPath = path.posix.join('library', managedFilename);
    const absPath = path.join(this.config.libraryDir, managedFilename);

    fs.writeFileSync(absPath, input.buffer);

    const sha256 = crypto.createHash('sha256').update(input.buffer).digest('hex');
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

    const provenance: AssetProvenance = {
      sourceType: input.provenance?.sourceType ?? (input.sourceAssetIds?.length ? 'derived_asset' : 'original'),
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

    this.applyInitialRelations(id, input.sourceAssetIds, input.folderIds, now);

    this.eventBus.emit({
      type: 'asset:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `导入资产「${displayName}」`,
    });

    return this.getAssetDetail(id)!;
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

    const sha256 = computeFileSha256(
      storageMode === 'managed' ? path.join(this.config.libraryDir, managedFilename!) : resolvedSource
    );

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
    const provenance: AssetProvenance = {
      sourceType: input.provenance?.sourceType ?? (input.sourceAssetIds?.length ? 'derived_asset' : 'original'),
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

    this.applyInitialRelations(id, input.sourceAssetIds, input.folderIds, now);

    this.eventBus.emit({
      type: 'asset:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `导入本地资产「${displayName}」（${storageMode === 'managed' ? '托管副本' : '外部链接'}）`,
    });

    return this.getAssetDetail(id)!;
  }

  private applyInitialRelations(
    assetId: string,
    sourceAssetIds?: string[],
    folderIds?: string[],
    now?: string
  ): void {
    const ts = now ?? new Date().toISOString();
    if (sourceAssetIds?.length) {
      const insertRef = this.db.prepare(
        `INSERT OR IGNORE INTO asset_references (source_asset_id, derived_asset_id, relation_note, created_at)
         VALUES (?, ?, '', ?)`
      );
      for (const srcId of sourceAssetIds) {
        if (srcId && srcId !== assetId && this.getAssetSummary(srcId)) {
          insertRef.run(srcId, assetId, ts);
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
