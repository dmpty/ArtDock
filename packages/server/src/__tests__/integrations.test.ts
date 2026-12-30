import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../app.js';
import { REPO_ROOT } from '../config.js';

test('ArtDock Integrations: Antigravity plugin & Codex safe install/upgrade/toggle/uninstall', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'artdock-int-test-'));
  const fakeHome = path.join(tmpRoot, 'home');
  const dataDir = path.join(tmpRoot, 'data');

  // Seed realistic pre-existing ~/.gemini/config and ~/.codex files (including CodeGraph & Orca!)
  fs.mkdirSync(path.join(fakeHome, '.gemini', 'config'), { recursive: true });
  fs.mkdirSync(path.join(fakeHome, '.codex'), { recursive: true });
  const preExistingToml = `model = "gpt-5"\n\n[mcp_servers.existing_tool]\ncommand = "echo"\nargs = ["hello"]\n`;
  const preExistingAgents = `<!-- CODEGRAPH_START -->\n## CodeGraph\nKeep me untouched.\n<!-- CODEGRAPH_END -->\n`;
  const preExistingHooks = {
    hooks: {
      SessionStart: [{ hooks: [{ type: 'command', command: 'orca-hook.cmd', timeout: 10 }] }],
      Stop: [{ hooks: [{ type: 'command', command: 'orca-hook.cmd', timeout: 10 }] }],
    },
  };

  const codexTomlPath = path.join(fakeHome, '.codex', 'config.toml');
  const codexAgentsPath = path.join(fakeHome, '.codex', 'AGENTS.md');
  const codexHooksPath = path.join(fakeHome, '.codex', 'hooks.json');
  fs.writeFileSync(codexTomlPath, preExistingToml, 'utf8');
  fs.writeFileSync(codexAgentsPath, preExistingAgents, 'utf8');
  fs.writeFileSync(codexHooksPath, `${JSON.stringify(preExistingHooks, null, 2)}\n`, 'utf8');

  const { app } = await buildApp(
    { dataDir, host: '127.0.0.1', port: 0 },
    { integrationHomeDir: fakeHome, startAutoIngest: false }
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
  assert.equal(initial.latestSkillVersion, '2.2.0');
  assert.equal(initial.clients[0].mcpInstalled, false);
  assert.equal(initial.clients[0].globalRuleInstalled, false);
  assert.equal(initial.clients[1].mcpInstalled, false);
  assert.equal(initial.clients[1].hookInstalled, false);

  // 2. One-click install default Stdio + Skill + Global Rules + Stop Hooks
  const installRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/install',
    payload: {
      targets: ['antigravity', 'codex'],
      transport: 'stdio',
      installRules: true,
      installHooks: true,
    },
  });
  assert.equal(installRes.statusCode, 200);
  const afterInstall = installRes.json();
  const agy = afterInstall.report.clients.find((c: { target: string }) => c.target === 'antigravity');
  const codex = afterInstall.report.clients.find((c: { target: string }) => c.target === 'codex');

  // Verify Antigravity plugin bundle
  assert.equal(agy.mcpInstalled, true);
  assert.equal(agy.mcpTransport, 'stdio');
  assert.equal(agy.skillInstalled, true);
  assert.equal(agy.installedSkillVersion, '2.2.0');
  assert.equal(agy.skillOutdated, false);
  assert.equal(agy.globalRuleInstalled, true);
  assert.equal(agy.globalRuleOutdated, false);
  assert.equal(agy.hookInstalled, true);
  assert.equal(agy.hookOutdated, false);
  assert.ok(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock', 'plugin.json')));
  assert.ok(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock', 'rules', 'AGENTS.md')));
  assert.ok(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock', 'hooks.json')));
  assert.ok(
    fs.existsSync(
      path.join(
        fakeHome,
        '.gemini',
        'config',
        'plugins',
        'artdock',
        'skills',
        'artdock',
        'references',
        'generation-archive.md'
      )
    )
  );
  for (const client of [agy, codex]) {
    const guide = path.join(client.skillPath, 'references', 'animation-preview.md');
    assert.equal(
      fs.readFileSync(guide, 'utf8'),
      fs.readFileSync(path.join(REPO_ROOT, 'integrations', 'skills', 'artdock', 'references', 'animation-preview.md'), 'utf8')
    );
  }
  // Ensure ~/.gemini/config/config.json was NOT touched
  assert.equal(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'config.json')), false);

  // Verify Codex safe merges & backups
  assert.equal(codex.mcpInstalled, true);
  assert.equal(codex.mcpTransport, 'stdio');
  assert.equal(codex.skillInstalled, true);
  assert.equal(codex.installedSkillVersion, '2.2.0');
  assert.equal(codex.skillOutdated, false);
  assert.equal(codex.globalRuleInstalled, true);
  assert.equal(codex.globalRuleOutdated, false);
  assert.equal(codex.hookInstalled, true);
  assert.equal(codex.hookOutdated, false);

  assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'config.toml.artdock.bak')));
  assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'AGENTS.md.artdock.bak')));
  assert.ok(fs.existsSync(path.join(fakeHome, '.codex', 'hooks.json.artdock.bak')));

  const agentsAfterInstall = fs.readFileSync(codexAgentsPath, 'utf8');
  assert.ok(agentsAfterInstall.includes('<!-- CODEGRAPH_START -->'));
  assert.ok(agentsAfterInstall.includes('<!-- artdock-rule:start v2.2.0 -->'));

  const hooksAfterInstall = JSON.parse(fs.readFileSync(codexHooksPath, 'utf8'));
  assert.equal(hooksAfterInstall.hooks.SessionStart.length, 1);
  assert.equal(hooksAfterInstall.hooks.Stop.length, 2);
  assert.ok(JSON.stringify(hooksAfterInstall.hooks.Stop).includes('orca-hook.cmd'));
  assert.ok(JSON.stringify(hooksAfterInstall.hooks.Stop).includes('clientHook.js'));

  // 3. Simulate outdated Skill & verify upgrade detection
  const installedCodexSkill = path.join(fakeHome, '.agents', 'skills', 'artdock', 'SKILL.md');
  fs.writeFileSync(installedCodexSkill, '---\nname: artdock\nmetadata:\n  version: "1.0.0"\n---\nold', 'utf8');
  const outdatedRes = await app.inject({ method: 'GET', url: '/api/integrations/status' });
  const codexOutdated = outdatedRes.json().clients.find((c: { target: string }) => c.target === 'codex');
  assert.equal(codexOutdated.installedSkillVersion, '1.0.0');
  assert.equal(codexOutdated.skillOutdated, true);

  // 4. Switch Codex to HTTP + disable hooks only -> upgrades Skill, preserves CodeGraph & Orca
  const switchRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/install',
    payload: {
      targets: ['codex'],
      transport: 'http',
      installRules: true,
      installHooks: false,
    },
  });
  assert.equal(switchRes.statusCode, 200);
  const codexSwitched = switchRes.json().report.clients.find((c: { target: string }) => c.target === 'codex');
  assert.equal(codexSwitched.mcpTransport, 'http');
  assert.equal(codexSwitched.skillOutdated, false);
  assert.equal(codexSwitched.globalRuleInstalled, true);
  assert.equal(codexSwitched.hookInstalled, false);

  const hooksAfterDisable = JSON.parse(fs.readFileSync(codexHooksPath, 'utf8'));
  assert.equal(hooksAfterDisable.hooks.Stop.length, 1);
  assert.ok(JSON.stringify(hooksAfterDisable.hooks.Stop).includes('orca-hook.cmd'));

  const tomlAfterHttp = fs.readFileSync(codexTomlPath, 'utf8');
  assert.equal((tomlAfterHttp.match(/\[mcp_servers\.artdock\]/g) ?? []).length, 1);
  assert.ok(tomlAfterHttp.includes('[mcp_servers.existing_tool]'));

  // 5. Test real MCP stdio handshake API (now includes new workflow tools!)
  const testMcpRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/test-mcp',
    payload: { transport: 'stdio' },
  });
  assert.equal(testMcpRes.statusCode, 200);
  const handshake = testMcpRes.json();
  assert.equal(handshake.ok, true);
  assert.ok(handshake.toolCount >= 35);

  // 6. Uninstall both -> preserves pre-existing Codex config, CodeGraph rule, and Orca hooks
  const uninstallRes = await app.inject({
    method: 'POST',
    url: '/api/integrations/uninstall',
    payload: { targets: ['antigravity', 'codex'] },
  });
  assert.equal(uninstallRes.statusCode, 200);
  const afterUninstall = uninstallRes.json().report;
  assert.equal(afterUninstall.clients[0].mcpInstalled, false);
  assert.equal(afterUninstall.clients[0].globalRuleInstalled, false);
  assert.equal(afterUninstall.clients[0].hookInstalled, false);
  assert.equal(afterUninstall.clients[1].mcpInstalled, false);
  assert.equal(afterUninstall.clients[1].globalRuleInstalled, false);
  assert.equal(afterUninstall.clients[1].hookInstalled, false);

  assert.equal(fs.existsSync(path.join(fakeHome, '.gemini', 'config', 'plugins', 'artdock')), false);
  assert.equal(fs.existsSync(path.join(fakeHome, '.agents', 'skills', 'artdock')), false);

  const finalToml = fs.readFileSync(codexTomlPath, 'utf8');
  assert.ok(finalToml.includes('[mcp_servers.existing_tool]'));
  assert.ok(!finalToml.includes('[mcp_servers.artdock]'));

  const finalAgents = fs.readFileSync(codexAgentsPath, 'utf8');
  assert.ok(finalAgents.includes('<!-- CODEGRAPH_START -->'));
  assert.ok(!finalAgents.includes('artdock-rule:start'));

  const finalHooks = JSON.parse(fs.readFileSync(codexHooksPath, 'utf8'));
  assert.equal(finalHooks.hooks.Stop.length, 1);
  assert.ok(JSON.stringify(finalHooks.hooks.Stop).includes('orca-hook.cmd'));
});
