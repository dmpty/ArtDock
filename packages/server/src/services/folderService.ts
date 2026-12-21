import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { VirtualFolder } from '@artdock/shared';
import type { AppEventBus } from './eventBus.js';

interface FolderRow {
  id: string;
  name: string;
  parent_id: string | null;
  color: string;
  description: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  asset_count?: number;
  direct_asset_count?: number;
}

/**
 * Virtual folders NEVER touch local files or break references.
 * One asset can belong to multiple virtual folders simultaneously.
 */
export class FolderService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly eventBus: AppEventBus
  ) {}

  private mapRow(r: FolderRow): VirtualFolder {
    const direct = Number(r.direct_asset_count ?? r.asset_count ?? 0);
    const total = Number(r.asset_count ?? direct);
    return {
      id: r.id,
      name: r.name,
      parentId: r.parent_id,
      color: r.color,
      description: r.description,
      sortOrder: Number(r.sort_order ?? 0),
      assetCount: total,
      directAssetCount: direct,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listFolders(): VirtualFolder[] {
    const rows = this.db
      .prepare(
        `
        WITH RECURSIVE descendants(root_id, folder_id) AS (
          SELECT id, id FROM virtual_folders
          UNION ALL
          SELECT d.root_id, vf.id
          FROM descendants d
          JOIN virtual_folders vf ON vf.parent_id = d.folder_id
        )
        SELECT f.*,
          (SELECT COUNT(DISTINCT fa.asset_id)
           FROM descendants d
           JOIN folder_assets fa ON fa.folder_id = d.folder_id
           JOIN assets a ON a.id = fa.asset_id
           WHERE d.root_id = f.id AND a.is_trashed = 0) AS asset_count,
          (SELECT COUNT(*)
           FROM folder_assets fa
           JOIN assets a ON a.id = fa.asset_id
           WHERE fa.folder_id = f.id AND a.is_trashed = 0) AS direct_asset_count
        FROM virtual_folders f
        ORDER BY f.sort_order ASC, f.name ASC, f.created_at ASC
      `
      )
      .all() as unknown as FolderRow[];
    return rows.map((r) => this.mapRow(r));
  }

  public getFolder(id: string): VirtualFolder | null {
    const row = this.db
      .prepare(
        `
        WITH RECURSIVE descendants(root_id, folder_id) AS (
          SELECT id, id FROM virtual_folders WHERE id = ?
          UNION ALL
          SELECT d.root_id, vf.id
          FROM descendants d
          JOIN virtual_folders vf ON vf.parent_id = d.folder_id
        )
        SELECT f.*,
          (SELECT COUNT(DISTINCT fa.asset_id)
           FROM descendants d
           JOIN folder_assets fa ON fa.folder_id = d.folder_id
           JOIN assets a ON a.id = fa.asset_id
           WHERE d.root_id = f.id AND a.is_trashed = 0) AS asset_count,
          (SELECT COUNT(*)
           FROM folder_assets fa
           JOIN assets a ON a.id = fa.asset_id
           WHERE fa.folder_id = f.id AND a.is_trashed = 0) AS direct_asset_count
        FROM virtual_folders f
        WHERE f.id = ?
      `
      )
      .get(id, id) as unknown as FolderRow | undefined;
    return row ? this.mapRow(row) : null;
  }

  private getDescendantIds(folderId: string): string[] {
    const rows = this.db
      .prepare(
        `
        WITH RECURSIVE descendants(id) AS (
          SELECT id FROM virtual_folders WHERE parent_id = ?
          UNION ALL
          SELECT vf.id FROM virtual_folders vf JOIN descendants d ON vf.parent_id = d.id
        )
        SELECT id FROM descendants
      `
      )
      .all(folderId) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  private nextSortOrder(parentId: string | null): number {
    const row = (
      parentId === null
        ? this.db
            .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM virtual_folders WHERE parent_id IS NULL')
            .get()
        : this.db
            .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM virtual_folders WHERE parent_id = ?')
            .get(parentId)
    ) as { max_order: number } | undefined;
    return Number(row?.max_order ?? 0) + 10;
  }

  public createFolder(input: {
    name: string;
    parentId?: string | null;
    color?: string;
    description?: string;
    actor?: 'user' | 'mcp';
  }): VirtualFolder {
    const name = input.name.trim();
    if (!name) throw new Error('文件夹名称不能为空');
    const parentId = input.parentId ?? null;
    if (parentId && !this.getFolder(parentId)) {
      throw new Error(`父级文件夹不存在: ${parentId}`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const sortOrder = this.nextSortOrder(parentId);
    this.db
      .prepare(
        `INSERT INTO virtual_folders (id, name, parent_id, color, description, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        name,
        parentId,
        input.color || '#6366f1',
        input.description?.trim() ?? '',
        sortOrder,
        now,
        now
      );

    this.eventBus.emit({
      type: 'folder:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `新建用户文件夹「${name}」`,
    });

    return this.getFolder(id)!;
  }

  /**
   * Idempotently resolves or creates a nested virtual folder path such as
   * ["Project001", "地形纹理", "草地"] or "Project001/地形纹理/草地".
   */
  public ensureFolderPath(input: {
    path: string | string[];
    color?: string;
    description?: string;
    actor?: 'user' | 'mcp';
  }): { folder: VirtualFolder; chain: VirtualFolder[]; createdCount: number } {
    const rawSegments = Array.isArray(input.path)
      ? input.path
      : input.path.split(/[\\/]+/);
    const segments = rawSegments.map((s) => s.trim()).filter(Boolean);
    if (segments.length === 0) {
      throw new Error('虚拟文件夹路径不能为空');
    }

    const chain: VirtualFolder[] = [];
    let parentId: string | null = null;
    let createdCount = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const siblings = (
        parentId === null
          ? this.db.prepare('SELECT * FROM virtual_folders WHERE parent_id IS NULL').all()
          : this.db.prepare('SELECT * FROM virtual_folders WHERE parent_id = ?').all(parentId)
      ) as unknown as FolderRow[];

      const match = siblings.find((s) => s.name.trim().toLowerCase() === seg.toLowerCase());
      if (match) {
        const existing = this.getFolder(match.id)!;
        chain.push(existing);
        parentId = existing.id;
      } else {
        const created = this.createFolder({
          name: seg,
          parentId,
          color: i === segments.length - 1 ? input.color : undefined,
          description: i === segments.length - 1 ? input.description : undefined,
          actor: input.actor,
        });
        chain.push(created);
        parentId = created.id;
        createdCount += 1;
      }
    }

    return {
      folder: chain[chain.length - 1],
      chain,
      createdCount,
    };
  }

  public updateFolder(
    id: string,
    patch: {
      name?: string;
      parentId?: string | null;
      color?: string;
      description?: string;
      actor?: 'user' | 'mcp';
    }
  ): VirtualFolder {
    const existing = this.getFolder(id);
    if (!existing) throw new Error(`文件夹不存在: ${id}`);

    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!name) throw new Error('文件夹名称不能为空');
    const parentId = patch.parentId !== undefined ? patch.parentId : existing.parentId;
    if (parentId === id) throw new Error('文件夹不能将自身设为父级');
    if (parentId) {
      if (!this.getFolder(parentId)) {
        throw new Error(`父级文件夹不存在: ${parentId}`);
      }
      const descendants = this.getDescendantIds(id);
      if (descendants.includes(parentId)) {
        throw new Error('不能将文件夹移动到其自身的子文件夹下');
      }
    }
    const color = patch.color ?? existing.color;
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE virtual_folders SET name = ?, parent_id = ?, color = ?, description = ?, updated_at = ? WHERE id = ?`
      )
      .run(name, parentId, color, description, now, id);

    this.eventBus.emit({
      type: 'folder:changed',
      actor: patch.actor ?? 'user',
      targetId: id,
      summary: `更新用户文件夹「${name}」`,
    });

    return this.getFolder(id)!;
  }

  /**
   * Moves a folder to a new parent and/or reorders it relative to siblings.
   * Prevents self-parenting and cycles.
   */
  public moveFolder(
    id: string,
    opts: {
      parentId: string | null;
      beforeFolderId?: string | null;
      afterFolderId?: string | null;
      actor?: 'user' | 'mcp';
    }
  ): VirtualFolder[] {
    const existing = this.getFolder(id);
    if (!existing) throw new Error(`文件夹不存在: ${id}`);

    const targetParentId = opts.parentId ?? null;
    if (targetParentId === id) {
      throw new Error('文件夹不能移动到自身内部');
    }
    if (targetParentId) {
      if (!this.getFolder(targetParentId)) {
        throw new Error(`目标父文件夹不存在: ${targetParentId}`);
      }
      const descendants = this.getDescendantIds(id);
      if (descendants.includes(targetParentId)) {
        throw new Error('不能将文件夹移动到其自身的子文件夹下');
      }
    }

    const now = new Date().toISOString();
    const siblings = (
      targetParentId === null
        ? this.db
            .prepare(
              'SELECT id FROM virtual_folders WHERE parent_id IS NULL AND id != ? ORDER BY sort_order ASC, name ASC, created_at ASC'
            )
            .all(id)
        : this.db
            .prepare(
              'SELECT id FROM virtual_folders WHERE parent_id = ? AND id != ? ORDER BY sort_order ASC, name ASC, created_at ASC'
            )
            .all(targetParentId, id)
    ) as Array<{ id: string }>;

    const orderedIds = siblings.map((s) => s.id);
    let insertIdx = orderedIds.length;
    if (opts.beforeFolderId) {
      const idx = orderedIds.indexOf(opts.beforeFolderId);
      if (idx >= 0) insertIdx = idx;
    } else if (opts.afterFolderId) {
      const idx = orderedIds.indexOf(opts.afterFolderId);
      if (idx >= 0) insertIdx = idx + 1;
    }
    orderedIds.splice(insertIdx, 0, id);

    this.db
      .prepare('UPDATE virtual_folders SET parent_id = ?, updated_at = ? WHERE id = ?')
      .run(targetParentId, now, id);

    const updateOrder = this.db.prepare(
      'UPDATE virtual_folders SET sort_order = ?, updated_at = ? WHERE id = ?'
    );
    orderedIds.forEach((fId, idx) => {
      updateOrder.run((idx + 1) * 10, now, fId);
    });

    this.eventBus.emit({
      type: 'folder:changed',
      actor: opts.actor ?? 'user',
      targetId: id,
      summary: `调整了文件夹「${existing.name}」的层级与顺序`,
    });

    return this.listFolders();
  }

  public deleteFolder(
    id: string,
    actor: 'user' | 'mcp' = 'user',
    options?: { cascade?: boolean }
  ): { deletedIds: string[] } {
    const existing = this.getFolder(id);
    if (!existing) throw new Error(`文件夹不存在: ${id}`);

    const deletedIds = [id];
    if (options?.cascade) {
      const descendants = this.getDescendantIds(id);
      // Delete descendants first, then target folder (assets and physical files are NEVER touched)
      const delStmt = this.db.prepare('DELETE FROM virtual_folders WHERE id = ?');
      for (const descId of [...descendants].reverse()) {
        delStmt.run(descId);
        deletedIds.push(descId);
      }
      delStmt.run(id);
    } else {
      this.db.prepare('DELETE FROM virtual_folders WHERE id = ?').run(id);
    }

    this.eventBus.emit({
      type: 'folder:changed',
      actor,
      targetId: id,
      summary:
        deletedIds.length > 1
          ? `删除用户文件夹「${existing.name}」及 ${deletedIds.length - 1} 个子文件夹`
          : `删除用户文件夹「${existing.name}」`,
    });

    return { deletedIds };
  }

  public addAssetsToFolder(
    folderId: string,
    assetIds: string[],
    actor: 'user' | 'mcp' = 'user'
  ): VirtualFolder {
    const folder = this.getFolder(folderId);
    if (!folder) throw new Error(`文件夹不存在: ${folderId}`);

    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO folder_assets (folder_id, asset_id, added_at) VALUES (?, ?, ?)'
    );
    for (const assetId of assetIds) {
      const exists = this.db.prepare('SELECT id FROM assets WHERE id = ?').get(assetId);
      if (exists) {
        stmt.run(folderId, assetId, now);
      }
    }

    this.eventBus.emit({
      type: 'folder:changed',
      actor,
      targetId: folderId,
      summary: `向文件夹「${folder.name}」添加了 ${assetIds.length} 个资产`,
    });

    return this.getFolder(folderId)!;
  }

  public removeAssetsFromFolder(
    folderId: string,
    assetIds: string[],
    actor: 'user' | 'mcp' = 'user'
  ): VirtualFolder {
    const folder = this.getFolder(folderId);
    if (!folder) throw new Error(`文件夹不存在: ${folderId}`);

    const stmt = this.db.prepare('DELETE FROM folder_assets WHERE folder_id = ? AND asset_id = ?');
    for (const assetId of assetIds) {
      stmt.run(folderId, assetId);
    }

    this.eventBus.emit({
      type: 'folder:changed',
      actor,
      targetId: folderId,
      summary: `从文件夹「${folder.name}」移除了 ${assetIds.length} 个资产`,
    });

    return this.getFolder(folderId)!;
  }

  /**
   * Moves or copies an asset's folder membership (NEVER touches local files).
   */
  public moveAssetFolder(input: {
    assetId: string;
    toFolderId: string;
    fromFolderId?: string | null;
    mode?: 'move' | 'copy';
    actor?: 'user' | 'mcp';
  }): { targetFolder: VirtualFolder; mode: 'move' | 'copy' } {
    const targetFolder = this.getFolder(input.toFolderId);
    if (!targetFolder) throw new Error(`目标文件夹不存在: ${input.toFolderId}`);
    const assetRow = this.db
      .prepare('SELECT id, display_name FROM assets WHERE id = ?')
      .get(input.assetId) as { id: string; display_name: string } | undefined;
    if (!assetRow) throw new Error(`资产不存在: ${input.assetId}`);

    const mode: 'move' | 'copy' = input.mode === 'copy' ? 'copy' : 'move';
    const now = new Date().toISOString();

    this.db
      .prepare('INSERT OR IGNORE INTO folder_assets (folder_id, asset_id, added_at) VALUES (?, ?, ?)')
      .run(input.toFolderId, input.assetId, now);

    if (mode === 'move' && input.fromFolderId && input.fromFolderId !== input.toFolderId) {
      this.db
        .prepare('DELETE FROM folder_assets WHERE folder_id = ? AND asset_id = ?')
        .run(input.fromFolderId, input.assetId);
    }

    this.eventBus.emit({
      type: 'folder:changed',
      actor: input.actor ?? 'user',
      targetId: input.toFolderId,
      summary:
        mode === 'move' && input.fromFolderId && input.fromFolderId !== input.toFolderId
          ? `将「${assetRow.display_name}」移至「${targetFolder.name}」`
          : `将「${assetRow.display_name}」加入「${targetFolder.name}」`,
    });

    return {
      targetFolder: this.getFolder(input.toFolderId)!,
      mode,
    };
  }
}
