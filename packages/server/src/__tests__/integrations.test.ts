import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../app.js';

test('ArtDock Integrations: Antigravity plugin & Codex safe install/switch/uninstall', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'artdock-int-test-'));
  const fakeHome = path.join(tmpRoot, 'home');
  const dataDir = path.join(tmpRoot, 'data');

  // Seed realistic pre-existing ~/.gemini/config and ~/.codex/config.toml
  fs.mkdirSync(path.join(fakeHome, '.gemini', 'config'), { recursive: true });
  fs.mkdirSync(path.join(fakeHome, '.codex'), { recursive: true });
  const preExistingToml = `model = "gpt-5"\n\n[mcp_servers.existing_tool]\ncommand = "echo"\nargs = ["hello"]\n`;
  const codexTomlPath = path.join(fakeHome, '.codex', 'config.toml');
  fs.writeFileSync(codexTomlPath, preExistingToml, 'utf8');

  const { app } = await buildApp(
    { dataDir, host: '127.0.0.1', port: 0 },
    { integrationHomeDir: fakeHome }
  );

  t.after(async () => {
    await app.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  // 1. Initial status
  const initialRes = await app.inject({ method: 'GET', url: '/api/integrations/status' });
  assert.equal(initialRes.statusCode, 200);
  const initial = initialRes.json();
  assert.equal(initial.clients.length, 2);
  assert.equal(initial.clients[0].target, 'antigravity');
  assert.equal(initial.clients[0].detected, true);
  assert.equal(initial.clients[0].mcpInstalled, false);
  assert.equal(initial.clients[1].target, 'codex');
  assert.equal(initial.clients[1].detected, true);
  assert.equal(initial.clients[1].mcpInstalled, false);

  // 2. One-click install default Stdio to Antigravity + Codex
  const installRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/install',
    payload: { targets: ['antigravity', 'codex'], transport: 'stdio' },
  });
  assert.equal(installRes.statusCode, 200);
  const afterInstall = installRes.json();
  const agy = afterInstall.report.clients.find((c: { target: string }) => c.target === 'antigravity');
  const codex = afterInstall.report.clients.find((c: { target: string }) => c.target === 'codex');

  assert.equal(agy.mcpInstalled, true);
  assert.equal(agy.mcpTransport, 'stdio');
  assert.equal(agy.skillInstalled, true);
  assert.ok(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock', 'plugin.json')));
  assert.ok(
    fs.existsSync(
      path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock', 'skills', 'artdock', 'references', 'artboard-demo.md')
    )
  );
  // Ensure ~/.gemini/config/config.json was NOT touched
  assert.equal(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'config.json')), false);

  assert.equal(codex.mcpInstalled, true);
  assert.equal(codex.mcpTransport, 'stdio');
  assert.equal(codex.skillInstalled, true);
  // Ensure backup exists & existing_tool preserved
  assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'config.toml.artdock.bak')));
  const tomlAfterStdio = fs.readFileSync(codexTomlPath, 'utf8');
  assert.ok(tomlAfterStdio.includes('[mcp_servers.existing_tool]'));
  assert.ok(tomlAfterStdio.includes('[mcp_servers.artdock]'));
  assert.ok(tomlAfterStdio.includes('stdio.js'));
  assert.ok(fs.existsSync(path.join(fakeHome, '.agents', 'skills', 'artdock', 'SKILL.md')));

  // 3. Switch Codex to HTTP mode -> replaces only ArtDock block cleanly without duplicating
  const switchRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/install',
    payload: { targets: ['codex'], transport: 'http' },
  });
  assert.equal(switchRes.statusCode, 200);
  const tomlAfterHttp = fs.readFileSync(codexTomlPath, 'utf8');
  assert.equal((tomlAfterHttp.match(/\[mcp_servers\.artdock\]/g) ?? []).length, 1);
  assert.ok(tomlAfterHttp.includes('url = "http://127.0.0.1:'));
  assert.ok(tomlAfterHttp.includes('[mcp_servers.existing_tool]'));

  // 4. Test real MCP stdio handshake API
  const testMcpRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/test-mcp',
    payload: { transport: 'stdio' },
  });
  assert.equal(testMcpRes.statusCode, 200);
  const handshake = testMcpRes.json();
  assert.equal(handshake.ok, true);
  assert.ok(handshake.toolCount >= 30);

  // 5. Uninstall both -> leaves pre-existing Codex config intact & removes Antigravity plugin
  const uninstallRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/uninstall',
    payload: { targets: ['antigravity', 'codex'] },
  });
  assert.equal(uninstallRes.statusCode, 200);
  const afterUninstall = uninstallRes.json().report;
  assert.equal(afterUninstall.clients[0].mcpInstalled, false);
  assert.equal(afterUninstall.clients[0].skillInstalled, false);
  assert.equal(afterUninstall.clients[1].mcpInstalled, false);
  assert.equal(afterUninstall.clients[1].skillInstalled, false);
  assert.equal(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock')), false);
  assert.equal(fs.existsSync(path.join(fakeHome, '.agents', 'skills', 'artdock')), false);

  const finalToml = fs.readFileSync(codexTomlPath, 'utf8');
  assert.ok(finalToml.includes('[mcp_servers.existing_tool]'));
  assert.ok(!finalToml.includes('[mcp_servers.artdock]'));
});
