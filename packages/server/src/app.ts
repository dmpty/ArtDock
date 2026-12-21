import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { loadConfig, type ServerConfig } from './config.js';
import { createServiceContainer, type ServiceContainer } from './services/container.js';
import { registerCategoryRoutes } from './routes/categories.js';
import { registerAssetRoutes } from './routes/assets.js';
import { registerFolderRoutes } from './routes/folders.js';
import { registerArtboardRoutes } from './routes/artboards.js';
import { registerCredentialRoutes } from './routes/credentials.js';
import { registerEventRoutes } from './routes/events.js';
import { registerIntegrationRoutes } from './routes/integrations.js';
import { registerAutoIngestRoutes } from './routes/autoIngest.js';
import { registerMcpHttpRoutes } from './mcp/httpTransport.js';

export interface BuiltApp {
  app: FastifyInstance;
  services: ServiceContainer;
  config: ServerConfig;
}

export async function buildApp(
  configOverrides?: Partial<ServerConfig>,
  options?: { integrationHomeDir?: string; startAutoIngest?: boolean }
): Promise<BuiltApp> {
  const config = loadConfig(configOverrides);
  const services = createServiceContainer(config, {
    integrationHomeDir: options?.integrationHomeDir,
    startAutoIngest: options?.startAutoIngest ?? true,
  });

  const app = Fastify({
    logger: false,
    bodyLimit: 50 * 1024 * 1024,
  });

  // Gracefully allow empty bodies with Content-Type: application/json (e.g. bodyless DELETE/POST)
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const raw = typeof body === 'string' ? body.trim() : '';
    if (!raw) {
      done(null, undefined);
      return;
    }
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(multipart, {
    limits: {
      fileSize: 500 * 1024 * 1024, // 500MB per asset file
      files: 50,
    },
  });

  app.get('/api/health', async () => ({
    ok: true,
    name: 'ArtDock',
    version: '0.1.0',
    mcpHttpUrl: `http://${config.host}:${config.port}/mcp`,
    dataDir: config.dataDir,
    libraryDir: config.libraryDir,
    trashDir: config.trashDir,
  }));

  registerCategoryRoutes(app, services);
  registerAssetRoutes(app, services);
  registerFolderRoutes(app, services);
  registerArtboardRoutes(app, services);
  registerCredentialRoutes(app, services);
  registerEventRoutes(app, services);
  registerIntegrationRoutes(app, services);
  registerAutoIngestRoutes(app, services);
  registerMcpHttpRoutes(app, services);

  // Serve built frontend static assets if present
  if (fs.existsSync(config.webDistDir)) {
    await app.register(fastifyStatic, {
      root: config.webDistDir,
      prefix: '/',
    });

    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/') || req.url.startsWith('/mcp')) {
        return reply.code(404).send({ error: 'Not Found' });
      }
      const indexPath = path.join(config.webDistDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        return reply.type('text/html; charset=utf-8').send(fs.createReadStream(indexPath));
      }
      return reply.code(404).send({ error: 'Web UI not built yet' });
    });
  }

  app.addHook('onClose', async () => {
    services.close();
  });

  return { app, services, config };
}
