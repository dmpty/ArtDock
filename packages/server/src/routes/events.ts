import type { FastifyInstance } from 'fastify';
import type { AppEvent } from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';

export function registerEventRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/events', async (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const unsubscribe = services.eventBus.subscribe((event) => {
      try {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
      } catch {
        // Client disconnected
      }
    });

    const heartbeat = setInterval(() => {
      try {
        reply.raw.write(': heartbeat\n\n');
      } catch {
        // Ignore
      }
    }, 25000);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });

    return reply;
  });

  // Internal local-only notification bridge used by standalone Stdio MCP clients
  app.post('/api/internal/notify', async (req) => {
    const body = req.body as AppEvent;
    if (body?.type) {
      services.eventBus.emitRaw(body);
    }
    return { ok: true };
  });
}
