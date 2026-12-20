import type { FastifyInstance } from 'fastify';
import { MAJOR_CATEGORIES, type MajorCategory } from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';

export function registerCategoryRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/categories', async (req) => {
    const query = req.query as { includeHidden?: string };
    const includeHidden = query.includeHidden === '1' || query.includeHidden === 'true';
    return {
      majors: MAJOR_CATEGORIES,
      subcategories: services.categories.listSubcategories(includeHidden),
    };
  });

  app.post('/api/categories/subcategories', async (req, reply) => {
    const body = req.body as {
      majorCategory: MajorCategory;
      name: string;
      description?: string;
      sortOrder?: number;
    };
    if (!body?.majorCategory || !body?.name?.trim()) {
      return reply.code(400).send({ error: '缺少 majorCategory 或 name' });
    }
    const created = services.categories.createSubcategory(body);
    return reply.code(201).send(created);
  });

  app.patch('/api/categories/subcategories/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as {
      name?: string;
      description?: string;
      isHidden?: boolean;
      sortOrder?: number;
    };
    try {
      return services.categories.updateSubcategory(decodeURIComponent(id), body);
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/categories/subcategories/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      services.categories.deleteSubcategory(decodeURIComponent(id));
      return { ok: true };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
}
