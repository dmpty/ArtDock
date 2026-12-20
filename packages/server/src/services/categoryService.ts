import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  defaultSubcategoryForMajor,
  type MajorCategory,
  type SubcategoryRecord,
} from '@artdock/shared';
import type { AppEventBus } from './eventBus.js';

interface SubcategoryRow {
  id: string;
  major_category: MajorCategory;
  name: string;
  description: string;
  is_builtin: number;
  is_hidden: number;
  sort_order: number;
  asset_count?: number;
}

export class CategoryService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly eventBus: AppEventBus
  ) {}

  public listSubcategories(includeHidden = false): SubcategoryRecord[] {
    const whereClause = includeHidden ? '' : 'WHERE s.is_hidden = 0';
    const rows = this.db
      .prepare(
        `
        SELECT s.*,
          (SELECT COUNT(*) FROM assets a WHERE a.subcategory_id = s.id AND a.is_trashed = 0) AS asset_count
        FROM subcategories s
        ${whereClause}
        ORDER BY s.major_category ASC, s.sort_order ASC, s.name ASC
      `
      )
      .all() as unknown as SubcategoryRow[];

    return rows.map((r) => ({
      id: r.id,
      majorCategory: r.major_category,
      name: r.name,
      description: r.description,
      isBuiltin: Boolean(r.is_builtin),
      isHidden: Boolean(r.is_hidden),
      sortOrder: r.sort_order,
      assetCount: Number(r.asset_count ?? 0),
    }));
  }

  public getSubcategory(id: string): SubcategoryRecord | null {
    const row = this.db
      .prepare('SELECT * FROM subcategories WHERE id = ?')
      .get(id) as unknown as SubcategoryRow | undefined;
    if (!row) return null;
    return {
      id: row.id,
      majorCategory: row.major_category,
      name: row.name,
      description: row.description,
      isBuiltin: Boolean(row.is_builtin),
      isHidden: Boolean(row.is_hidden),
      sortOrder: row.sort_order,
    };
  }

  public createSubcategory(input: {
    majorCategory: MajorCategory;
    name: string;
    description?: string;
    sortOrder?: number;
    actor?: 'user' | 'mcp';
  }): SubcategoryRecord {
    const slug = input.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const suffix = slug || crypto.randomUUID().slice(0, 8);
    let id = `${input.majorCategory}:${suffix}`;
    if (this.getSubcategory(id)) {
      id = `${input.majorCategory}:${suffix}_${crypto.randomUUID().slice(0, 6)}`;
    }
    const sortOrder = input.sortOrder ?? 500;
    this.db
      .prepare(
        `INSERT INTO subcategories (id, major_category, name, description, is_builtin, is_hidden, sort_order)
         VALUES (?, ?, ?, ?, 0, 0, ?)`
      )
      .run(id, input.majorCategory, input.name.trim(), input.description?.trim() ?? '', sortOrder);

    this.eventBus.emit({
      type: 'category:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `新建小类「${input.name.trim()}」`,
    });

    return this.getSubcategory(id)!;
  }

  public updateSubcategory(
    id: string,
    patch: {
      name?: string;
      description?: string;
      isHidden?: boolean;
      sortOrder?: number;
      actor?: 'user' | 'mcp';
    }
  ): SubcategoryRecord {
    const existing = this.getSubcategory(id);
    if (!existing) {
      throw new Error(`Subcategory not found: ${id}`);
    }
    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const isHidden = patch.isHidden !== undefined ? (patch.isHidden ? 1 : 0) : existing.isHidden ? 1 : 0;
    const sortOrder = patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder;

    this.db
      .prepare(
        `UPDATE subcategories SET name = ?, description = ?, is_hidden = ?, sort_order = ? WHERE id = ?`
      )
      .run(name, description, isHidden, sortOrder, id);

    this.eventBus.emit({
      type: 'category:changed',
      actor: patch.actor ?? 'user',
      targetId: id,
      summary: `更新小类「${name}」`,
    });

    return this.getSubcategory(id)!;
  }

  public deleteSubcategory(id: string, actor: 'user' | 'mcp' = 'user'): void {
    const existing = this.getSubcategory(id);
    if (!existing) {
      throw new Error(`Subcategory not found: ${id}`);
    }
    if (existing.isBuiltin) {
      throw new Error('内置分类不可删除，可选择隐藏');
    }
    const fallbackId = defaultSubcategoryForMajor(existing.majorCategory);
    this.db
      .prepare('UPDATE assets SET subcategory_id = ? WHERE subcategory_id = ?')
      .run(fallbackId, id);
    this.db.prepare('DELETE FROM subcategories WHERE id = ?').run(id);

    this.eventBus.emit({
      type: 'category:changed',
      actor,
      targetId: id,
      summary: `删除自定义小类「${existing.name}」`,
    });
  }
}
