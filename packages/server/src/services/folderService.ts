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
  created_at: string;
  updated_at: string;
  asset_count?: number;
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
    return {
      id: r.id,
      name: r.name,
      parentId: r.parent_id,
      color: r.color,
      description: r.description,
      assetCount: Number(r.asset_count ?? 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listFolders(): VirtualFolder[] {
    const rows = this.db
      .prepare(
        `
        SELECT f.*,
          (SELECT COUNT(*)
           FROM folder_assets fa
           JOIN assets a ON a.id = fa.asset_id
           WHERE fa.folder_id = f.id AND a.is_trashed = 0) AS asset_count
        FROM virtual_folders f
        ORDER BY f.name ASC
      `
      )
      .all() as unknown as FolderRow[];
    return rows.map((r) => this.mapRow(r));
  }

  public getFolder(id: string): VirtualFolder | null {
    const row = this.db
      .prepare(
        `
        SELECT f.*,
          (SELECT COUNT(*)
           FROM folder_assets fa
           JOIN assets a ON a.id = fa.asset_id
           WHERE fa.folder_id = f.id AND a.is_trashed = 0) AS asset_count
        FROM virtual_folders f
        WHERE f.id = ?
      `
      )
      .get(id) as unknown as FolderRow | undefined;
    return row ? this.mapRow(row) : null;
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
    if (input.parentId && !this.getFolder(input.parentId)) {
      throw new Error(`父级文件夹不存在: ${input.parentId}`);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO virtual_folders (id, name, parent_id, color, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        name,
        input.parentId ?? null,
        input.color || '#6366f1',
        input.description?.trim() ?? '',
        now,
        now
      );

    this.eventBus.emit({
      type: 'folder:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `新建虚拟文件夹「${name}」`,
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
    if (parentId && !this.getFolder(parentId)) {
      throw new Error(`父级文件夹不存在: ${parentId}`);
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
      summary: `更新虚拟文件夹「${name}」`,
    });

    return this.getFolder(id)!;
  }

  public deleteFolder(id: string, actor: 'user' | 'mcp' = 'user'): void {
    const existing = this.getFolder(id);
    if (!existing) throw new Error(`文件夹不存在: ${id}`);
    this.db.prepare('DELETE FROM virtual_folders WHERE id = ?').run(id);

    this.eventBus.emit({
      type: 'folder:changed',
      actor,
      targetId: id,
      summary: `删除虚拟文件夹「${existing.name}」`,
    });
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
}
