import type { FastifyInstance } from 'fastify';
import type { ServiceContainer } from '../services/container.js';

export function registerCredentialRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/credentials', async () => {
    return services.credentials.listCredentials();
  });

  app.post('/api/credentials', async (req, reply) => {
    const body = req.body as {
      key: string;
      value: string;
      groupName?: string;
      description?: string;
      mcpVisible?: boolean;
    };
    if (!body?.key?.trim() || body.value === undefined) {
      return reply.code(400).send({ error: '缺少 key 或 value' });
    }
    try {
      return reply.code(201).send(services.credentials.createCredential(body));
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/credentials/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as {
      key?: string;
      value?: string;
      groupName?: string;
      description?: string;
      mcpVisible?: boolean;
    };
    try {
      return services.credentials.updateCredential(id, body);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/credentials/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      services.credentials.deleteCredential(id);
      return { ok: true };
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.get('/api/credentials/:id/reveal', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return services.credentials.revealById(id);
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });
}
