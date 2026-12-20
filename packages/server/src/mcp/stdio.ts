import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from '../config.js';
import { createServiceContainer } from '../services/container.js';
import { createArtDockMcpServer } from './createMcpServer.js';

async function main() {
  const config = loadConfig();
  const notifyUrl = `http://${config.host}:${config.port}/api/internal/notify`;
  const services = createServiceContainer(config, { externalNotifyUrl: notifyUrl });
  const server = createArtDockMcpServer(services);
  const transport = new StdioServerTransport();

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      services.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  transport.onclose = shutdown;
  process.stdin.on('end', shutdown);
  process.stdin.on('close', shutdown);
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await server.connect(transport);
}

main().catch((err) => {
  console.error('[ArtDock MCP Stdio] Fatal error:', err);
  process.exit(1);
});
