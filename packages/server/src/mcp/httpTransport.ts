import type { FastifyInstance } from 'fastify';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { ServiceContainer } from '../services/container.js';
import { createArtDockMcpServer } from './createMcpServer.js';

export function registerMcpHttpRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.post('/mcp', async (req, reply) => {
    const server = createArtDockMcpServer(services);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    reply.hijack();
    reply.raw.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req.raw, reply.raw, req.body);
    } catch (err) {
      if (!reply.raw.headersSent) {
        reply.raw.writeHead(500, { 'Content-Type': 'application/json' });
        reply.raw.end(
          JSON.stringify({
            jsonrpc: '2.0',
            error: { code: -32603, message: (err as Error).message || 'Internal MCP error' },
            id: null,
          })
        );
      }
    }
  });

  app.get('/mcp', async (_req, reply) => {
    return reply.code(405).send({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed. Use POST /mcp for Streamable HTTP.' },
      id: null,
    });
  });

  app.delete('/mcp', async (_req, reply) => {
    return reply.code(405).send({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Stateless MCP endpoint does not use DELETE sessions.' },
      id: null,
    });
  });
}
