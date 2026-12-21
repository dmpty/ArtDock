import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  ArtboardLayer,
  ArtboardProject,
  ArtboardRecord,
  ArtboardSnapshot,
} from '@artdock/shared';
import type { AppEventBus } from './eventBus.js';

interface ProjectRow {
  id: string;
  name: string;
  parent_id: string | null;
  description: string;
  created_at: string;
  updated_at: string;
  artboard_count?: number;
}

interface ArtboardRow {
  id: string;
  project_id: string | null;
  name: string;
  description: string;
  width: number;
  height: number;
  background_color: string;
  layers_json: string;
  created_at: string;
  updated_at: string;
}

interface SnapshotRow {
  id: string;
  artboard_id: string;
  label: string;
  width: number;
  height: number;
  background_color: string;
  layers_json: string;
  created_at: string;
}

function parseLayers(raw: string): ArtboardLayer[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeLayer(input: Partial<ArtboardLayer>, fallbackZ: number): ArtboardLayer {
  return {
    id: input.id || crypto.randomUUID(),
    type: input.type ?? (input.assetId ? 'asset' : 'shape'),
    name: input.name?.trim() || (input.assetId ? '资产图层' : '未命名图层'),
    x: Number(input.x ?? 100),
    y: Number(input.y ?? 100),
    width: Math.max(16, Number(input.width ?? 240)),
    height: Math.max(16, Number(input.height ?? 180)),
    rotation: Number(input.rotation ?? 0),
    opacity: input.opacity !== undefined ? Math.max(0, Math.min(1, Number(input.opacity))) : 1,
    zIndex: input.zIndex !== undefined ? Number(input.zIndex) : fallbackZ,
    visible: input.visible !== undefined ? Boolean(input.visible) : true,
    locked: input.locked !== undefined ? Boolean(input.locked) : false,
    assetId: input.assetId,
    fit: input.fit ?? 'contain',
    borderRadius: input.borderRadius !== undefined ? Number(input.borderRadius) : 0,
    text: input.text,
    fontSize: input.fontSize !== undefined ? Number(input.fontSize) : undefined,
    fontWeight: input.fontWeight,
    textAlign: input.textAlign,
    color: input.color,
    shapeKind: input.shapeKind,
    backgroundColor: input.backgroundColor,
    borderColor: input.borderColor,
    borderWidth: input.borderWidth !== undefined ? Number(input.borderWidth) : undefined,
    metadata: input.metadata,
  };
}

export class ArtboardService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly eventBus: AppEventBus
  ) {}

  // --- Project Folders ---

  private mapProject(r: ProjectRow): ArtboardProject {
    return {
      id: r.id,
      name: r.name,
      parentId: r.parent_id,
      description: r.description,
      artboardCount: Number(r.artboard_count ?? 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listProjects(): ArtboardProject[] {
    const rows = this.db
      .prepare(
        `
        SELECT p.*,
          (SELECT COUNT(*) FROM artboards a WHERE a.project_id = p.id) AS artboard_count
        FROM artboard_projects p
        ORDER BY p.name ASC
      `
      )
      .all() as unknown as ProjectRow[];
    return rows.map((r) => this.mapProject(r));
  }

  public getProject(id: string): ArtboardProject | null {
    const row = this.db
      .prepare(
        `
        SELECT p.*,
          (SELECT COUNT(*) FROM artboards a WHERE a.project_id = p.id) AS artboard_count
        FROM artboard_projects p
        WHERE p.id = ?
      `
      )
      .get(id) as unknown as ProjectRow | undefined;
    return row ? this.mapProject(row) : null;
  }

  public createProject(input: {
    name: string;
    parentId?: string | null;
    description?: string;
    actor?: 'user' | 'mcp';
  }): ArtboardProject {
    const name = input.name.trim();
    if (!name) throw new Error('项目文件夹名称不能为空');
    if (input.parentId && !this.getProject(input.parentId)) {
      throw new Error(`父级项目不存在: ${input.parentId}`);
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO artboard_projects (id, name, parent_id, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, name, input.parentId ?? null, input.description?.trim() ?? '', now, now);

    this.eventBus.emit({
      type: 'project:changed',
      actor: input.actor ?? 'user',
      targetId: id,
      summary: `新建项目文件夹「${name}」`,
    });
    return this.getProject(id)!;
  }

  public ensureProject(input: {
    name: string;
    parentId?: string | null;
    description?: string;
    actor?: 'user' | 'mcp';
  }): { project: ArtboardProject; created: boolean } {
    const cleanName = input.name.trim();
    if (!cleanName) throw new Error('项目名称不能为空');
    const parentId = input.parentId ?? null;
    const rows = (
      parentId === null
        ? this.db.prepare('SELECT * FROM artboard_projects WHERE parent_id IS NULL').all()
        : this.db.prepare('SELECT * FROM artboard_projects WHERE parent_id = ?').all(parentId)
    ) as unknown as ProjectRow[];

    const match = rows.find((r) => r.name.trim().toLowerCase() === cleanName.toLowerCase());
    if (match) {
      return { project: this.getProject(match.id)!, created: false };
    }
    const created = this.createProject({
      name: cleanName,
      parentId,
      description: input.description,
      actor: input.actor,
    });
    return { project: created, created: true };
  }

  public createCandidateShowcaseArtboard(input: {
    projectName?: string;
    projectId?: string | null;
    artboardName: string;
    description?: string;
    items: Array<{
      assetId: string;
      code?: string;
      title?: string;
      note?: string;
    }>;
    columns?: number;
    backgroundColor?: string;
    actor?: 'user' | 'mcp';
  }): { artboard: ArtboardRecord; project: ArtboardProject | null; snapshotLabel: string } {
    const artboardName = input.artboardName.trim();
    if (!artboardName) throw new Error('画板名称不能为空');
    if (!input.items || input.items.length === 0) {
      throw new Error('至少需要 1 个候选资产');
    }

    let project: ArtboardProject | null = null;
    let resolvedProjectId: string | null = input.projectId ?? null;
    if (!resolvedProjectId && input.projectName?.trim()) {
      project = this.ensureProject({
        name: input.projectName.trim(),
        actor: input.actor,
      }).project;
      resolvedProjectId = project.id;
    } else if (resolvedProjectId) {
      project = this.getProject(resolvedProjectId);
    }

    const count = input.items.length;
    const cols = Math.max(1, Math.min(4, input.columns ?? (count <= 1 ? 1 : count <= 4 ? 2 : 3)));
    const rows = Math.ceil(count / cols);

    const pad = 56;
    const headerH = 104;
    const gap = 36;
    const cardW = 640;
    const imgH = 440;
    const footerH = 128;
    const cardH = imgH + footerH;

    const canvasW = pad * 2 + cols * cardW + (cols - 1) * gap;
    const canvasH = pad + headerH + rows * cardH + (rows - 1) * gap + pad;

    const layers: Partial<ArtboardLayer>[] = [
      {
        type: 'text',
        name: '方案总标题',
        x: pad,
        y: 36,
        width: canvasW - pad * 2,
        height: 44,
        text: artboardName,
        fontSize: 32,
        fontWeight: '700',
        textAlign: 'left',
        color: '#f8fafc',
        zIndex: 70,
      },
      {
        type: 'text',
        name: '方案副标题',
        x: pad,
        y: 84,
        width: canvasW - pad * 2,
        height: 30,
        text:
          input.description?.trim() ||
          `共 ${count} 个候选方案 · 请确认偏好的方案编号（A/B/C/D）以便定稿与后续迭代`,
        fontSize: 16,
        fontWeight: '400',
        textAlign: 'left',
        color: '#94a3b8',
        zIndex: 71,
      },
    ];

    input.items.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cardX = pad + col * (cardW + gap);
      const cardY = pad + headerH + row * (cardH + gap);
      const code = item.code?.trim() || String.fromCharCode(65 + (idx % 26));
      const title = item.title?.trim() || `方案 ${code}`;

      // Card container
      layers.push({
        type: 'shape',
        shapeKind: 'rect',
        name: `卡片底框-${code}`,
        x: cardX,
        y: cardY,
        width: cardW,
        height: cardH,
        backgroundColor: '#111827',
        borderColor: '#334155',
        borderWidth: 2,
        borderRadius: 16,
        zIndex: 10 + idx,
      });

      // Asset image layer (references ArtDock asset library directly)
      layers.push({
        type: 'asset',
        name: `方案${code}-${title}`,
        assetId: item.assetId,
        fit: 'contain',
        x: cardX + 16,
        y: cardY + 16,
        width: cardW - 32,
        height: imgH - 24,
        borderRadius: 10,
        zIndex: 30 + idx,
        metadata: { candidateCode: code },
      });

      // Code badge
      layers.push({
        type: 'shape',
        shapeKind: 'rect',
        name: `编号徽标-${code}`,
        x: cardX + 20,
        y: cardY + imgH + 8,
        width: 44,
        height: 34,
        backgroundColor: '#6366f1',
        borderRadius: 8,
        zIndex: 72,
      });
      layers.push({
        type: 'text',
        name: `编号文字-${code}`,
        x: cardX + 20,
        y: cardY + imgH + 12,
        width: 44,
        height: 28,
        text: code,
        fontSize: 18,
        fontWeight: '700',
        textAlign: 'center',
        color: '#ffffff',
        zIndex: 75,
      });

      // Candidate title
      layers.push({
        type: 'text',
        name: `方案名称-${code}`,
        x: cardX + 76,
        y: cardY + imgH + 10,
        width: cardW - 96,
        height: 32,
        text: title,
        fontSize: 20,
        fontWeight: '600',
        textAlign: 'left',
        color: '#f1f5f9',
        zIndex: 76,
      });

      // Optional short design note
      if (item.note?.trim()) {
        layers.push({
          type: 'note',
          name: `设计说明-${code}`,
          x: cardX + 20,
          y: cardY + imgH + 50,
          width: cardW - 40,
          height: 64,
          text: item.note.trim(),
          fontSize: 14,
          color: '#cbd5e1',
          backgroundColor: '#1e293b',
          borderColor: '#334155',
          borderWidth: 1,
          borderRadius: 8,
          zIndex: 80,
        });
      }
    });

    // Reuse existing artboard of same name inside the same project if present
    const existingBoards = this.listArtboards(resolvedProjectId);
    const matchedBoard = existingBoards.find(
      (b) => b.name.trim().toLowerCase() === artboardName.toLowerCase()
    );

    const summary = `排版了「${artboardName}」（${cols}×${rows} 网格，共 ${count} 个候选方案）`;
    let artboard: ArtboardRecord;
    if (matchedBoard) {
      if (matchedBoard.layers.length > 0) {
        this.createSnapshot(matchedBoard.id, `更新前备份`, input.actor);
      }
      artboard = this.updateArtboard(matchedBoard.id, {
        description: input.description ?? matchedBoard.description,
        width: canvasW,
        height: canvasH,
        backgroundColor: input.backgroundColor ?? matchedBoard.backgroundColor,
        layers,
        actor: input.actor,
        summary,
      });
    } else {
      artboard = this.createArtboard({
        name: artboardName,
        projectId: resolvedProjectId,
        description: input.description ?? '',
        width: canvasW,
        height: canvasH,
        backgroundColor: input.backgroundColor ?? '#0f172a',
        layers,
        actor: input.actor,
      });
    }

    const snapshotLabel = `候选方案-${count}选（${new Date().toISOString().slice(0, 16).replace('T', ' ')}）`;
    this.createSnapshot(artboard.id, snapshotLabel, input.actor);

    return { artboard, project, snapshotLabel };
  }

  public updateProject(
    id: string,
    patch: { name?: string; parentId?: string | null; description?: string; actor?: 'user' | 'mcp' }
  ): ArtboardProject {
    const existing = this.getProject(id);
    if (!existing) throw new Error(`项目文件夹不存在: ${id}`);
    const name = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!name) throw new Error('项目文件夹名称不能为空');
    const parentId = patch.parentId !== undefined ? patch.parentId : existing.parentId;
    if (parentId === id) throw new Error('项目不能设为自己的父级');
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE artboard_projects SET name = ?, parent_id = ?, description = ?, updated_at = ? WHERE id = ?`
      )
      .run(name, parentId, description, now, id);

    this.eventBus.emit({
      type: 'project:changed',
      actor: patch.actor ?? 'user',
      targetId: id,
      summary: `更新项目文件夹「${name}」`,
    });
    return this.getProject(id)!;
  }

  public deleteProject(id: string, actor: 'user' | 'mcp' = 'user'): void {
    const existing = this.getProject(id);
    if (!existing) throw new Error(`项目文件夹不存在: ${id}`);
    this.db.prepare('DELETE FROM artboard_projects WHERE id = ?').run(id);
    this.eventBus.emit({
      type: 'project:changed',
      actor,
      targetId: id,
      summary: `删除项目文件夹「${existing.name}」`,
    });
  }

  // --- Artboards ---

  private mapArtboard(r: ArtboardRow): ArtboardRecord {
    return {
      id: r.id,
      projectId: r.project_id,
      name: r.name,
      description: r.description,
      width: r.width,
      height: r.height,
      backgroundColor: r.background_color,
      layers: parseLayers(r.layers_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listArtboards(projectId?: string | null): ArtboardRecord[] {
    let rows: ArtboardRow[];
    if (projectId === undefined) {
      rows = this.db
        .prepare('SELECT * FROM artboards ORDER BY updated_at DESC')
        .all() as unknown as ArtboardRow[];
    } else if (projectId === null) {
      rows = this.db
        .prepare('SELECT * FROM artboards WHERE project_id IS NULL ORDER BY updated_at DESC')
        .all() as unknown as ArtboardRow[];
    } else {
      rows = this.db
        .prepare('SELECT * FROM artboards WHERE project_id = ? ORDER BY updated_at DESC')
        .all(projectId) as unknown as ArtboardRow[];
    }
    return rows.map((r) => this.mapArtboard(r));
  }

  public getArtboard(id: string): ArtboardRecord | null {
    const row = this.db.prepare('SELECT * FROM artboards WHERE id = ?').get(id) as unknown as
      | ArtboardRow
      | undefined;
    return row ? this.mapArtboard(row) : null;
  }

  public createArtboard(input: {
    name: string;
    projectId?: string | null;
    description?: string;
    width?: number;
    height?: number;
    backgroundColor?: string;
    layers?: Partial<ArtboardLayer>[];
    actor?: 'user' | 'mcp';
  }): ArtboardRecord {
    const name = input.name.trim();
    if (!name) throw new Error('画板名称不能为空');
    if (input.projectId && !this.getProject(input.projectId)) {
      throw new Error(`项目文件夹不存在: ${input.projectId}`);
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const layers = (input.layers ?? []).map((l, idx) => normalizeLayer(l, idx + 1));

    this.db
      .prepare(
        `INSERT INTO artboards (id, project_id, name, description, width, height, background_color, layers_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.projectId ?? null,
        name,
        input.description?.trim() ?? '',
        Math.max(200, Number(input.width ?? 1920)),
        Math.max(200, Number(input.height ?? 1080)),
        input.backgroundColor || '#0f172a',
        JSON.stringify(layers),
        now,
        now
      );

    this.eventBus.emit({
      type: 'artboard:created',
      actor: input.actor ?? 'user',
      targetId: id,
      highlightLayerIds: layers.map((l) => l.id),
      summary: `创建画板「${name}」`,
    });

    return this.getArtboard(id)!;
  }

  public updateArtboard(
    id: string,
    patch: {
      name?: string;
      projectId?: string | null;
      description?: string;
      width?: number;
      height?: number;
      backgroundColor?: string;
      layers?: Partial<ArtboardLayer>[];
      actor?: 'user' | 'mcp';
      highlightLayerIds?: string[];
      summary?: string;
    }
  ): ArtboardRecord {
    const existing = this.getArtboard(id);
    if (!existing) throw new Error(`画板不存在: ${id}`);

    const name = patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
    const projectId = patch.projectId !== undefined ? patch.projectId : existing.projectId;
    if (projectId && !this.getProject(projectId)) {
      throw new Error(`项目文件夹不存在: ${projectId}`);
    }
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const width = patch.width !== undefined ? Math.max(200, Number(patch.width)) : existing.width;
    const height =
      patch.height !== undefined ? Math.max(200, Number(patch.height)) : existing.height;
    const backgroundColor = patch.backgroundColor ?? existing.backgroundColor;
    const layers =
      patch.layers !== undefined
        ? patch.layers.map((l, idx) => normalizeLayer(l, idx + 1))
        : existing.layers;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE artboards
         SET name = ?, project_id = ?, description = ?, width = ?, height = ?, background_color = ?, layers_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(name, projectId, description, width, height, backgroundColor, JSON.stringify(layers), now, id);

    this.eventBus.emit({
      type: 'artboard:updated',
      actor: patch.actor ?? 'user',
      targetId: id,
      highlightLayerIds: patch.highlightLayerIds,
      summary: patch.summary ?? `更新画板「${name}」`,
    });

    return this.getArtboard(id)!;
  }

  public addLayers(
    artboardId: string,
    newLayers: Partial<ArtboardLayer>[],
    actor: 'user' | 'mcp' = 'user',
    summary?: string
  ): { artboard: ArtboardRecord; addedLayers: ArtboardLayer[] } {
    const existing = this.getArtboard(artboardId);
    if (!existing) throw new Error(`画板不存在: ${artboardId}`);

    let maxZ = existing.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
    const addedLayers = newLayers.map((l) => {
      maxZ += 1;
      return normalizeLayer(l, maxZ);
    });
    const combined = [...existing.layers, ...addedLayers];

    const updated = this.updateArtboard(artboardId, {
      layers: combined,
      actor,
      highlightLayerIds: addedLayers.map((l) => l.id),
      summary: summary ?? `向画板「${existing.name}」添加了 ${addedLayers.length} 个图层`,
    });
    return { artboard: updated, addedLayers };
  }

  public updateLayers(
    artboardId: string,
    updates: Array<{ id: string } & Partial<ArtboardLayer>>,
    actor: 'user' | 'mcp' = 'user',
    summary?: string
  ): ArtboardRecord {
    const existing = this.getArtboard(artboardId);
    if (!existing) throw new Error(`画板不存在: ${artboardId}`);

    const updateMap = new Map(updates.map((u) => [u.id, u]));
    const touchedIds: string[] = [];
    const nextLayers = existing.layers.map((layer) => {
      const patch = updateMap.get(layer.id);
      if (!patch) return layer;
      touchedIds.push(layer.id);
      return normalizeLayer({ ...layer, ...patch, id: layer.id }, layer.zIndex);
    });

    return this.updateArtboard(artboardId, {
      layers: nextLayers,
      actor,
      highlightLayerIds: touchedIds,
      summary: summary ?? `更新了画板「${existing.name}」中的 ${touchedIds.length} 个图层`,
    });
  }

  public removeLayers(
    artboardId: string,
    layerIds: string[],
    actor: 'user' | 'mcp' = 'user',
    summary?: string
  ): ArtboardRecord {
    const existing = this.getArtboard(artboardId);
    if (!existing) throw new Error(`画板不存在: ${artboardId}`);
    const removeSet = new Set(layerIds);
    const nextLayers = existing.layers.filter((l) => !removeSet.has(l.id));
    return this.updateArtboard(artboardId, {
      layers: nextLayers,
      actor,
      summary: summary ?? `从画板「${existing.name}」移除了 ${layerIds.length} 个图层`,
    });
  }

  public deleteArtboard(id: string, actor: 'user' | 'mcp' = 'user'): void {
    const existing = this.getArtboard(id);
    if (!existing) throw new Error(`画板不存在: ${id}`);
    this.db.prepare('DELETE FROM artboards WHERE id = ?').run(id);
    this.eventBus.emit({
      type: 'artboard:deleted',
      actor,
      targetId: id,
      summary: `删除画板「${existing.name}」`,
    });
  }

  // --- Snapshots ---

  public listSnapshots(artboardId: string): ArtboardSnapshot[] {
    const rows = this.db
      .prepare('SELECT * FROM artboard_snapshots WHERE artboard_id = ? ORDER BY created_at DESC')
      .all(artboardId) as unknown as SnapshotRow[];
    return rows.map((r) => ({
      id: r.id,
      artboardId: r.artboard_id,
      label: r.label,
      width: r.width,
      height: r.height,
      backgroundColor: r.background_color,
      layers: parseLayers(r.layers_json),
      createdAt: r.created_at,
    }));
  }

  public createSnapshot(
    artboardId: string,
    label: string,
    actor: 'user' | 'mcp' = 'user'
  ): ArtboardSnapshot {
    const ab = this.getArtboard(artboardId);
    if (!ab) throw new Error(`画板不存在: ${artboardId}`);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cleanLabel = label.trim() || `方案快照 ${now.slice(0, 16).replace('T', ' ')}`;
    this.db
      .prepare(
        `INSERT INTO artboard_snapshots (id, artboard_id, label, width, height, background_color, layers_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, artboardId, cleanLabel, ab.width, ab.height, ab.backgroundColor, JSON.stringify(ab.layers), now);

    this.eventBus.emit({
      type: 'artboard:updated',
      actor,
      targetId: artboardId,
      summary: `为画板「${ab.name}」保存了快照「${cleanLabel}」`,
    });

    return {
      id,
      artboardId,
      label: cleanLabel,
      width: ab.width,
      height: ab.height,
      backgroundColor: ab.backgroundColor,
      layers: ab.layers,
      createdAt: now,
    };
  }

  public restoreSnapshot(
    artboardId: string,
    snapshotId: string,
    actor: 'user' | 'mcp' = 'user'
  ): ArtboardRecord {
    const snap = this.db
      .prepare('SELECT * FROM artboard_snapshots WHERE id = ? AND artboard_id = ?')
      .get(snapshotId, artboardId) as unknown as SnapshotRow | undefined;
    if (!snap) throw new Error(`快照不存在: ${snapshotId}`);

    return this.updateArtboard(artboardId, {
      width: snap.width,
      height: snap.height,
      backgroundColor: snap.background_color,
      layers: parseLayers(snap.layers_json),
      actor,
      summary: `还原了画板快照「${snap.label}」`,
    });
  }

  public deleteSnapshot(snapshotId: string): void {
    this.db.prepare('DELETE FROM artboard_snapshots WHERE id = ?').run(snapshotId);
  }
}
