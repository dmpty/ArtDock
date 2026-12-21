import type { FastifyInstance } from 'fastify';
import type { AutoIngestConfig } from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';

export function registerAutoIngestRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/auto-ingest/status', async () => {
    return services.autoIngest.getStatus();
  });

  app.patch('/api/auto-ingest/config', async (req) => {
    const body = (req.body as Partial<AutoIngestConfig>) ?? {};
    return services.autoIngest.updateConfig(body, true);
  });

  app.post('/api/auto-ingest/scan', async (req) => {
    const body = (req.body as { dirs?: string[] }) ?? {};
    const candidates = services.autoIngest.scanUnarchived(body.dirs);
    return { candidates };
  });

  app.post('/api/auto-ingest/ingest', async (req, reply) => {
    const body = (req.body as {
      filePaths?: string[];
      folderPath?: string[];
      toolLabel?: string;
      project?: string;
    }) ?? {};
    if (!Array.isArray(body.filePaths) || body.filePaths.length === 0) {
      return reply.code(400).send({ error: '请提供待补录的文件路径列表 filePaths' });
    }
    const ingested = services.autoIngest.ingestFiles(body.filePaths, {
      folderPath: body.folderPath,
      toolLabel: body.toolLabel,
      project: body.project,
      actor: 'user',
    });
    return { ingested, status: services.autoIngest.getStatus() };
  });
}
