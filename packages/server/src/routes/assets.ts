import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type {
  AssetCopyright,
  AssetProvenance,
  AssetReferenceInput,
  MajorCategory,
  StorageMode,
} from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';
import { PreviewConfigError } from '../services/assetService.js';

export function registerAssetRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/assets', async (req) => {
    const q = req.query as {
      majorCategory?: MajorCategory;
      subcategoryId?: string;
      folderId?: string;
      search?: string;
      tag?: string;
      trashed?: string;
      storageMode?: StorageMode;
    };
    return services.assets.listAssets({
      majorCategory: q.majorCategory || undefined,
      subcategoryId: q.subcategoryId || undefined,
      folderId: q.folderId || undefined,
      search: q.search || undefined,
      tag: q.tag || undefined,
      trashed: q.trashed === '1' || q.trashed === 'true',
      storageMode: q.storageMode || undefined,
    });
  });

  app.get('/api/assets/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = services.assets.getAssetDetail(id);
    if (!detail) return reply.code(404).send({ error: '资产不存在' });
    return detail;
  });

  // Stream asset file with Range support for video/audio preview, plus optional Save-As download
  app.get('/api/assets/:id/file', async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = req.query as { download?: string; useDisplayName?: string };
    const asset = services.assets.getAssetSummary(id);
    if (!asset) return reply.code(404).send({ error: '资产不存在' });

    const absPath = services.assets.resolveAbsolutePath(asset);
    if (!fs.existsSync(absPath)) {
      return reply.code(404).send({ error: `本地文件不存在或已移动: ${absPath}` });
    }

    const stat = fs.statSync(absPath);
    const total = stat.size;
    reply.header('Content-Type', asset.mimeType || 'application/octet-stream');
    reply.header('Accept-Ranges', 'bytes');

    if (q.download === '1' || q.download === 'true') {
      const filename =
        q.useDisplayName === '1' || q.useDisplayName === 'true'
          ? `${asset.displayName.replace(/[<>:"/\\|?*]+/g, '_')}${asset.ext}`
          : asset.originalFilename;
      reply.header(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
      );
    }

    const range = req.headers.range;
    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
        if (start >= total || start > end) {
          return reply.code(416).header('Content-Range', `bytes */${total}`).send();
        }
        reply.code(206);
        reply.header('Content-Range', `bytes ${start}-${end}/${total}`);
        reply.header('Content-Length', String(end - start + 1));
        return reply.send(fs.createReadStream(absPath, { start, end }));
      }
    }

    reply.header('Content-Length', String(total));
    return reply.send(fs.createReadStream(absPath));
  });

  app.post('/api/assets/upload', async (req, reply) => {
    const parts = req.parts();
    const files: Array<{ buffer: Buffer; filename: string; mimetype: string }> = [];
    const fields: Record<string, string> = {};

    for await (const part of parts) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        files.push({
          buffer,
          filename: part.filename || 'unnamed.bin',
          mimetype: part.mimetype,
        });
      } else {
        fields[part.fieldname] = String(part.value ?? '');
      }
    }

    if (files.length === 0) {
      return reply.code(400).send({ error: '请至少上传一个文件' });
    }

    const folderIds = fields.folderIds
      ? fields.folderIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    const tags = fields.tags
      ? fields.tags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    const imported = files.map((file) =>
      services.assets.importFromBuffer({
        buffer: file.buffer,
        originalFilename: file.filename,
        mimeType: file.mimetype,
        displayName: files.length === 1 ? fields.displayName || undefined : undefined,
        majorCategory: (fields.majorCategory as MajorCategory) || undefined,
        subcategoryId: fields.subcategoryId || undefined,
        tags,
        folderIds,
      })
    );

    return reply.code(201).send(imported);
  });

  app.post('/api/assets/import-local', async (req, reply) => {
    const body = req.body as {
      sourcePath?: string;
      sourcePaths?: string[];
      storageMode?: StorageMode;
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
    };

    const paths = body.sourcePaths?.length
      ? body.sourcePaths
      : body.sourcePath
        ? [body.sourcePath]
        : [];
    if (paths.length === 0) {
      return reply.code(400).send({ error: '请提供本地文件路径 sourcePath' });
    }

    try {
      const results = paths.map((p) =>
        services.assets.importFromLocalPath({
          sourcePath: p,
          storageMode: body.storageMode ?? 'managed',
          displayName: paths.length === 1 ? body.displayName : undefined,
          majorCategory: body.majorCategory,
          subcategoryId: body.subcategoryId,
          tags: body.tags,
          provenance: body.provenance,
          copyright: body.copyright,
          extra: body.extra,
          sourceAssetIds: body.sourceAssetIds,
          sourceReferences: body.sourceReferences,
          folderIds: body.folderIds,
          deduplicate: body.deduplicate,
          allowDuplicate: body.allowDuplicate,
        })
      );
      return reply.code(201).send(results.length === 1 && !body.sourcePaths ? results[0] : results);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/assets/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as {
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
    };
    try {
      return services.assets.updateAssetMetadata(id, body);
    } catch (err) {
      return reply.code(err instanceof PreviewConfigError ? 400 : 404).send({ error: (err as Error).message });
    }
  });

  app.post('/api/assets/:id/references', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { sourceAssetId: string; relationNote?: string };
    if (!body?.sourceAssetId) {
      return reply.code(400).send({ error: '缺少 sourceAssetId' });
    }
    try {
      return services.assets.addAssetReference(body.sourceAssetId, id, body.relationNote ?? '');
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/assets/:id/references/:sourceId', async (req, reply) => {
    const { id, sourceId } = req.params as { id: string; sourceId: string };
    try {
      return services.assets.removeAssetReference(sourceId, id);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/assets/:id/export-local', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { destinationPath: string; useDisplayName?: boolean };
    if (!body?.destinationPath?.trim()) {
      return reply.code(400).send({ error: '请提供目标导出路径 destinationPath' });
    }
    try {
      return services.assets.exportToLocalPath(id, body.destinationPath, Boolean(body.useDisplayName));
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/assets/:id/trash', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return services.assets.trashAsset(id);
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.post('/api/assets/:id/restore', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return services.assets.restoreAsset(id);
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/assets/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      services.assets.permanentlyDeleteAsset(id);
      return { ok: true };
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.post('/api/assets/trash/empty', async () => {
    return services.assets.emptyTrash();
  });
}
