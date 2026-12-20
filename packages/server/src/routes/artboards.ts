import type { FastifyInstance } from 'fastify';
import type { ArtboardLayer } from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';

export function registerArtboardRoutes(app: FastifyInstance, services: ServiceContainer): void {
  // --- Projects ---
  app.get('/api/projects', async () => {
    return services.artboards.listProjects();
  });

  app.post('/api/projects', async (req, reply) => {
    const body = req.body as { name: string; parentId?: string | null; description?: string };
    try {
      return reply.code(201).send(services.artboards.createProject(body));
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/projects/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { name?: string; parentId?: string | null; description?: string };
    try {
      return services.artboards.updateProject(id, body);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/projects/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      services.artboards.deleteProject(id);
      return { ok: true };
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  // --- Artboards ---
  app.get('/api/artboards', async (req) => {
    const q = req.query as { projectId?: string };
    if (q.projectId === '__unassigned__') {
      return services.artboards.listArtboards(null);
    }
    return services.artboards.listArtboards(q.projectId || undefined);
  });

  app.get('/api/artboards/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const ab = services.artboards.getArtboard(id);
    if (!ab) return reply.code(404).send({ error: '画板不存在' });
    return ab;
  });

  app.post('/api/artboards', async (req, reply) => {
    const body = req.body as {
      name: string;
      projectId?: string | null;
      description?: string;
      width?: number;
      height?: number;
      backgroundColor?: string;
      layers?: Partial<ArtboardLayer>[];
    };
    try {
      return reply.code(201).send(services.artboards.createArtboard(body));
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/artboards/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as {
      name?: string;
      projectId?: string | null;
      description?: string;
      width?: number;
      height?: number;
      backgroundColor?: string;
      layers?: Partial<ArtboardLayer>[];
    };
    try {
      return services.artboards.updateArtboard(id, body);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/artboards/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      services.artboards.deleteArtboard(id);
      return { ok: true };
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.post('/api/artboards/:id/layers', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { layers: Partial<ArtboardLayer>[] };
    if (!Array.isArray(body?.layers)) {
      return reply.code(400).send({ error: '缺少 layers 数组' });
    }
    try {
      return services.artboards.addLayers(id, body.layers);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/artboards/:id/layers', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { updates: Array<{ id: string } & Partial<ArtboardLayer>> };
    if (!Array.isArray(body?.updates)) {
      return reply.code(400).send({ error: '缺少 updates 数组' });
    }
    try {
      return services.artboards.updateLayers(id, body.updates);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/artboards/:id/layers', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { layerIds: string[] };
    if (!Array.isArray(body?.layerIds)) {
      return reply.code(400).send({ error: '缺少 layerIds 数组' });
    }
    try {
      return services.artboards.removeLayers(id, body.layerIds);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- Snapshots ---
  app.get('/api/artboards/:id/snapshots', async (req) => {
    const { id } = req.params as { id: string };
    return services.artboards.listSnapshots(id);
  });

  app.post('/api/artboards/:id/snapshots', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body as { label?: string } | undefined) ?? {};
    try {
      return reply.code(201).send(services.artboards.createSnapshot(id, body.label ?? ''));
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/artboards/:id/snapshots/:snapshotId/restore', async (req, reply) => {
    const { id, snapshotId } = req.params as { id: string; snapshotId: string };
    try {
      return services.artboards.restoreSnapshot(id, snapshotId);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/artboards/:id/snapshots/:snapshotId', async (req) => {
    const { snapshotId } = req.params as { snapshotId: string };
    services.artboards.deleteSnapshot(snapshotId);
    return { ok: true };
  });
}
