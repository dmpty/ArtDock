import type { FastifyInstance } from 'fastify';
import type { ServiceContainer } from '../services/container.js';

export function registerFolderRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/folders', async () => {
    return services.folders.listFolders();
  });

  app.post('/api/folders', async (req, reply) => {
    const body = req.body as {
      name: string;
      parentId?: string | null;
      color?: string;
      description?: string;
    };
    try {
      const created = services.folders.createFolder(body);
      return reply.code(201).send(created);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/folders/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as {
      name?: string;
      parentId?: string | null;
      color?: string;
      description?: string;
    };
    try {
      return services.folders.updateFolder(id, body);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/folders/:id/move', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body as {
      parentId?: string | null;
      beforeFolderId?: string | null;
      afterFolderId?: string | null;
    }) ?? {};
    try {
      return services.folders.moveFolder(id, {
        parentId: body.parentId ?? null,
        beforeFolderId: body.beforeFolderId,
        afterFolderId: body.afterFolderId,
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/folders/move-asset', async (req, reply) => {
    const body = (req.body as {
      assetId?: string;
      toFolderId?: string;
      fromFolderId?: string | null;
      mode?: 'move' | 'copy';
    }) ?? {};
    if (!body.assetId || !body.toFolderId) {
      return reply.code(400).send({ error: '缺少 assetId 或 toFolderId' });
    }
    try {
      return services.folders.moveAssetFolder({
        assetId: body.assetId,
        toFolderId: body.toFolderId,
        fromFolderId: body.fromFolderId ?? null,
        mode: body.mode,
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/folders/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = (req.query as { cascade?: string }) ?? {};
    const cascade = q.cascade === '1' || q.cascade === 'true';
    try {
      const res = services.folders.deleteFolder(id, 'user', { cascade });
      return { ok: true, deletedIds: res.deletedIds };
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.post('/api/folders/:id/assets', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { assetIds: string[] };
    if (!Array.isArray(body?.assetIds) || body.assetIds.length === 0) {
      return reply.code(400).send({ error: '缺少 assetIds 数组' });
    }
    try {
      return services.folders.addAssetsToFolder(id, body.assetIds);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/folders/:id/assets', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { assetIds: string[] };
    if (!Array.isArray(body?.assetIds) || body.assetIds.length === 0) {
      return reply.code(400).send({ error: '缺少 assetIds 数组' });
    }
    try {
      return services.folders.removeAssetsFromFolder(id, body.assetIds);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
}
