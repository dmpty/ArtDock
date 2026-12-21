import type { FastifyInstance } from 'fastify';
import type { IntegrationTarget, McpTransportMode } from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';

const VALID_TARGETS = new Set<IntegrationTarget>(['antigravity', 'codex']);

function parseTargets(input: unknown): IntegrationTarget[] {
  if (!Array.isArray(input) || input.length === 0) return ['antigravity', 'codex'];
  return input.filter((t): t is IntegrationTarget => VALID_TARGETS.has(t as IntegrationTarget));
}

export function registerIntegrationRoutes(app: FastifyInstance, services: ServiceContainer): void {
  app.get('/api/integrations/status', async () => {
    return services.integrations.doctor();
  });

  app.post('/api/integrations/install', async (req, reply) => {
    const body = (req.body as {
      targets?: IntegrationTarget[];
      transport?: McpTransportMode;
      installRules?: boolean;
      installHooks?: boolean;
    }) ?? {};
    const targets = parseTargets(body.targets);
    const transport: McpTransportMode = body.transport === 'http' ? 'http' : 'stdio';
    if (targets.length === 0) {
      return reply.code(400).send({ error: '仅支持 antigravity 或 codex 目标客户端' });
    }
    try {
      const result = services.integrations.install(targets, transport, {
        installRules: body.installRules,
        installHooks: body.installHooks,
      });
      const report = await services.integrations.doctor();
      return { ...result, report };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/integrations/uninstall', async (req, reply) => {
    const body = (req.body as { targets?: IntegrationTarget[] }) ?? {};
    const targets = parseTargets(body.targets);
    if (targets.length === 0) {
      return reply.code(400).send({ error: '请指定要卸载的目标客户端（antigravity 或 codex）' });
    }
    services.integrations.uninstall(targets);
    const report = await services.integrations.doctor();
    return { ok: true, report };
  });

  app.post('/api/integrations/test-mcp', async (req) => {
    const body = (req.body as { transport?: McpTransportMode }) ?? {};
    const transport: McpTransportMode = body.transport === 'http' ? 'http' : 'stdio';
    return services.integrations.testMcpHandshake(transport);
  });
}
