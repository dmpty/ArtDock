import { buildApp } from './app.js';

async function main() {
  const { app, config } = await buildApp();
  await app.listen({ host: config.host, port: config.port });
  console.log(`ArtDock server listening on http://${config.host}:${config.port}`);
  console.log(`ArtDock MCP Streamable HTTP endpoint: http://${config.host}:${config.port}/mcp`);
  console.log(`ArtDock data directory: ${config.dataDir}`);
}

main().catch((err) => {
  console.error('[ArtDock] Failed to start server:', err);
  process.exit(1);
});
