import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { AppEvent } from '@artdock/shared';
import { buildApp } from '../app.js';
import { REPO_ROOT } from '../config.js';

// Minimal valid 2x2 PNG buffer
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d494844520000000200000002080600000072b60d240000001449444154789c63f8cfc0f01f00050001ff0000000000000000000049454e44ae426082',
  'hex'
);

test('ArtDock Backend & MCP end-to-end verification', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'artdock-test-'));
  const dataDir = path.join(tmpDir, 'data');
  const sourceDir = path.join(tmpDir, 'source-files');
  const exportDir = path.join(tmpDir, 'exports');
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.mkdirSync(exportDir, { recursive: true });

  const sampleImg1 = path.join(sourceDir, 'hero_icon.png');
  const sampleImg2 = path.join(sourceDir, 'hero_icon_v2.png');
  const sampleModel = path.join(sourceDir, 'knight.glb');
  fs.writeFileSync(sampleImg1, TINY_PNG);
  // Distinct bytes for v2 so SHA-256 deduplication treats it as a separate derived version
  fs.writeFileSync(sampleImg2, Buffer.concat([TINY_PNG, Buffer.from('v2')]));
  fs.writeFileSync(sampleModel, Buffer.from('glTF-dummy-binary'));

  const { app, services } = await buildApp({
    dataDir,
    host: '127.0.0.1',
    port: 0,
  });

  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const receivedEvents: AppEvent[] = [];
  const unsubscribe = services.eventBus.subscribe((ev) => receivedEvents.push(ev));

  t.after(async () => {
    unsubscribe();
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // 1. Categories seeding & custom subcategory
  await t.test('Categories: default taxonomy seeded and custom subcategory CRUD works', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/categories' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.majors.length, 4);
    assert.ok(body.subcategories.some((s: { id: string }) => s.id === '2d:icon'));
    assert.ok(body.subcategories.some((s: { id: string }) => s.id === '3d:character'));
    assert.ok(body.subcategories.some((s: { id: string }) => s.id === 'video:ui_motion'));
    assert.ok(body.subcategories.some((s: { id: string }) => s.id === 'audio:bgm'));

    const createdRes = await app.inject({
      method: 'POST',
      url: '/api/categories/subcategories',
      payload: { majorCategory: '2d', name: '卡牌边框', description: '卡牌类项目边框素材' },
    });
    assert.equal(createdRes.statusCode, 201);
    const created = createdRes.json();
    assert.equal(created.name, '卡牌边框');
    assert.equal(created.isBuiltin, false);

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/categories/subcategories/${encodeURIComponent(created.id)}`,
    });
    assert.equal(delRes.statusCode, 200);
  });

  // 2. Local file import (managed & linked), export, trash, restore, metadata & lineage
  let asset1Id = '';
  let asset2Id = '';
  let asset3Id = '';

  await t.test('Assets: import managed/linked, non-destructive metadata, lineage, export, trash & restore', async () => {
    const imp1 = await app.inject({
      method: 'POST',
      url: '/api/assets/import-local',
      payload: {
        sourcePath: sampleImg1,
        storageMode: 'managed',
        subcategoryId: '2d:icon',
        displayName: '勇者技能图标-初版',
        tags: ['技能', '火属性'],
        provenance: {
          sourceType: 'ai_prompt',
          prompt: 'fire sword rpg icon, glowing ember',
          model: 'flux-pro',
          seed: '42',
        },
        copyright: {
          license: '内部自研',
          author: '美术组A',
          commercialUse: true,
        },
      },
    });
    assert.equal(imp1.statusCode, 201);
    const a1 = imp1.json();
    asset1Id = a1.id;
    assert.equal(a1.width, 2);
    assert.equal(a1.height, 2);
    assert.equal(a1.originalFilename, 'hero_icon.png');
    assert.equal(a1.displayName, '勇者技能图标-初版');

    // Import asset 2 referencing asset 1
    const imp2 = await app.inject({
      method: 'POST',
      url: '/api/assets/import-local',
      payload: {
        sourcePath: sampleImg2,
        storageMode: 'linked',
        subcategoryId: '2d:icon',
        displayName: '勇者技能图标-精修版',
        sourceAssetIds: [asset1Id],
      },
    });
    assert.equal(imp2.statusCode, 201);
    const a2 = imp2.json();
    asset2Id = a2.id;
    assert.equal(a2.storageMode, 'linked');
    assert.equal(a2.upstreamAssets.length, 1);
    assert.equal(a2.upstreamAssets[0].id, asset1Id);

    // Check reverse downstream reference on asset 1
    const detail1 = (await app.inject({ method: 'GET', url: `/api/assets/${asset1Id}` })).json();
    assert.equal(detail1.downstreamAssets.length, 1);
    assert.equal(detail1.downstreamAssets[0].id, asset2Id);

    // Rename displayName logically -> physical file path MUST remain unchanged!
    const oldFilePath = detail1.filePath;
    const patched = (
      await app.inject({
        method: 'PATCH',
        url: `/api/assets/${asset1Id}`,
        payload: { displayName: '烈焰斩技能图标' },
      })
    ).json();
    assert.equal(patched.displayName, '烈焰斩技能图标');
    assert.equal(patched.filePath, oldFilePath);
    assert.equal(patched.originalFilename, 'hero_icon.png');

    // Export (Save-As) to local directory using displayName
    const expRes = await app.inject({
      method: 'POST',
      url: `/api/assets/${asset1Id}/export-local`,
      payload: { destinationPath: exportDir, useDisplayName: true },
    });
    assert.equal(expRes.statusCode, 200);
    const exp = expRes.json();
    assert.ok(fs.existsSync(exp.exportedPath));
    assert.ok(exp.exportedPath.endsWith('烈焰斩技能图标.png'));

    // Import 3D asset, trash & restore
    const imp3 = (
      await app.inject({
        method: 'POST',
        url: '/api/assets/import-local',
        payload: { sourcePath: sampleModel, storageMode: 'managed', subcategoryId: '3d:character' },
      })
    ).json();
    asset3Id = imp3.id;
    const libPathBeforeTrash = services.assets.resolveAbsolutePath(imp3);
    assert.ok(fs.existsSync(libPathBeforeTrash));

    const trashed = (await app.inject({ method: 'POST', url: `/api/assets/${asset3Id}/trash` })).json();
    assert.equal(trashed.isTrashed, true);
    assert.ok(!fs.existsSync(libPathBeforeTrash));
    assert.ok(fs.existsSync(services.assets.resolveAbsolutePath(trashed)));

    const restored = (await app.inject({ method: 'POST', url: `/api/assets/${asset3Id}/restore` })).json();
    assert.equal(restored.isTrashed, false);
    assert.ok(fs.existsSync(services.assets.resolveAbsolutePath(restored)));
  });

  // 3. Multi-to-many Virtual Folders (never touches local files)
  await t.test('Virtual Folders: one asset in multiple folders simultaneously without modifying files', async () => {
    const f1 = (
      await app.inject({ method: 'POST', url: '/api/folders', payload: { name: '主界面备选' } })
    ).json();
    const f2 = (
      await app.inject({ method: 'POST', url: '/api/folders', payload: { name: '火系主题包' } })
    ).json();

    await app.inject({ method: 'POST', url: `/api/folders/${f1.id}/assets`, payload: { assetIds: [asset1Id] } });
    await app.inject({ method: 'POST', url: `/api/folders/${f2.id}/assets`, payload: { assetIds: [asset1Id, asset2Id] } });

    const asset1 = (await app.inject({ method: 'GET', url: `/api/assets/${asset1Id}` })).json();
    assert.equal(asset1.folderIds.length, 2);

    // Filter by folder
    const inF2 = (await app.inject({ method: 'GET', url: `/api/assets?folderId=${f2.id}` })).json();
    assert.equal(inF2.length, 2);

    // Delete folder 1 (even with Content-Type: application/json + empty body) -> folder removed, asset file untouched
    const delFolderRes = await app.inject({
      method: 'DELETE',
      url: `/api/folders/${f1.id}`,
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(delFolderRes.statusCode, 200);
    const foldersAfterDel = (await app.inject({ method: 'GET', url: '/api/folders' })).json();
    assert.ok(!foldersAfterDel.some((f: { id: string }) => f.id === f1.id));
    const afterDel = (await app.inject({ method: 'GET', url: `/api/assets/${asset1Id}` })).json();
    assert.equal(afterDel.fileExists, true);
    assert.deepEqual(afterDel.folderIds, [f2.id]);

    // Hierarchy: recursive distinct counts, reorder/reparent + cycle guard, asset move, and cascade delete
    const rootP = (
      await app.inject({ method: 'POST', url: '/api/folders', payload: { name: '项目根目录' } })
    ).json();
    const childA = (
      await app.inject({
        method: 'POST',
        url: '/api/folders',
        payload: { name: '子目录A', parentId: rootP.id },
      })
    ).json();
    const childB = (
      await app.inject({
        method: 'POST',
        url: '/api/folders',
        payload: { name: '子目录B', parentId: rootP.id },
      })
    ).json();

    await app.inject({
      method: 'POST',
      url: `/api/folders/${childA.id}/assets`,
      payload: { assetIds: [asset1Id, asset2Id] },
    });
    await app.inject({
      method: 'POST',
      url: `/api/folders/${childB.id}/assets`,
      payload: { assetIds: [asset2Id] },
    });

    // Parent assetCount is distinct total across descendants (2), while directAssetCount is 0
    const listedWithCounts = (await app.inject({ method: 'GET', url: '/api/folders' })).json();
    const rootStats = listedWithCounts.find((f: { id: string }) => f.id === rootP.id);
    assert.equal(rootStats.assetCount, 2);
    assert.equal(rootStats.directAssetCount, 0);

    // Reorder childB before childA
    const reorderRes = await app.inject({
      method: 'POST',
      url: `/api/folders/${childB.id}/move`,
      payload: { parentId: rootP.id, beforeFolderId: childA.id },
    });
    assert.equal(reorderRes.statusCode, 200);
    const orderedChildren = reorderRes
      .json()
      .filter((f: { parentId: string | null }) => f.parentId === rootP.id);
    assert.deepEqual(
      orderedChildren.map((f: { id: string }) => f.id),
      [childB.id, childA.id]
    );

    // Prevent cycle: cannot move rootP inside childA
    const cycleRes = await app.inject({
      method: 'POST',
      url: `/api/folders/${rootP.id}/move`,
      payload: { parentId: childA.id },
    });
    assert.equal(cycleRes.statusCode, 400);

    // Move asset1 from childA to childB
    const moveAssetRes = await app.inject({
      method: 'POST',
      url: '/api/folders/move-asset',
      payload: { assetId: asset1Id, fromFolderId: childA.id, toFolderId: childB.id, mode: 'move' },
    });
    assert.equal(moveAssetRes.statusCode, 200);
    const asset1AfterMove = (await app.inject({ method: 'GET', url: `/api/assets/${asset1Id}` })).json();
    assert.ok(!asset1AfterMove.folderIds.includes(childA.id));
    assert.ok(asset1AfterMove.folderIds.includes(childB.id));

    // Cascade delete rootP -> removes rootP, childA, childB, while assets remain intact
    const cascadeDel = await app.inject({
      method: 'DELETE',
      url: `/api/folders/${rootP.id}?cascade=1`,
    });
    assert.equal(cascadeDel.statusCode, 200);
    assert.equal(cascadeDel.json().deletedIds.length, 3);
    const asset1StillThere = (await app.inject({ method: 'GET', url: `/api/assets/${asset1Id}` })).json();
    assert.equal(asset1StillThere.fileExists, true);
  });

  // 4. Credentials Vault (encrypted KV, mcpVisible guard)
  await t.test('Credentials Vault: AES-256-GCM encryption and MCP visibility controls', async () => {
    const c1 = (
      await app.inject({
        method: 'POST',
        url: '/api/credentials',
        payload: {
          key: 'TRIPO_API_KEY',
          value: 'tsk_super_secret_123456',
          groupName: '3D 生成',
          description: 'Tripo 3D API Key',
          mcpVisible: true,
        },
      })
    ).json();
    const c2 = (
      await app.inject({
        method: 'POST',
        url: '/api/credentials',
        payload: {
          key: 'PRIVATE_ADMIN_TOKEN',
          value: 'priv_9999',
          groupName: '内部',
          mcpVisible: false,
        },
      })
    ).json();

    const list = (await app.inject({ method: 'GET', url: '/api/credentials' })).json();
    assert.equal(list.length, 2);
    assert.ok(!JSON.stringify(list).includes('tsk_super_secret_123456'));

    const revealed = (await app.inject({ method: 'GET', url: `/api/credentials/${c1.id}/reveal` })).json();
    assert.equal(revealed.value, 'tsk_super_secret_123456');

    assert.equal(services.credentials.getForMcp('TRIPO_API_KEY').value, 'tsk_super_secret_123456');
    assert.throws(() => services.credentials.getForMcp('PRIVATE_ADMIN_TOKEN'), /禁止通过 MCP 读取/);
    assert.ok(c2.id);
  });

  // 5. MCP Streamable HTTP Client: full tools, live artboard demo & SSE notification
  await t.test('MCP Streamable HTTP: artboard creation, live layer updates, snapshots, and credentials read', async (st) => {
    const transport = new StreamableHTTPClientTransport(new URL(`${address}/mcp`));
    const client = new Client({ name: 'artdock-test-client', version: '1.0.0' });
    await client.connect(transport);

    st.after(async () => {
      await client.close();
    });

    const toolsRes = await client.listTools();
    const toolNames = toolsRes.tools.map((t) => t.name);
    assert.ok(toolNames.includes('list_assets'));
    assert.ok(toolNames.includes('add_artboard_layers'));
    assert.ok(toolNames.includes('get_credential'));
    // Ensure NO third-party calling tools exist
    assert.ok(!toolNames.some((n) => n.includes('fetch_') || n.includes('call_api') || n.includes('generate_')));

    // Create artboard project via MCP
    const projRes = await client.callTool({
      name: 'create_artboard_project',
      arguments: { name: 'RPG主界面改版', description: 'V2.0 UI 方案评审' },
    });
    const project = JSON.parse((projRes.content as Array<{ text: string }>)[0].text);
    assert.equal(project.name, 'RPG主界面改版');

    // Create artboard via MCP
    const abRes = await client.callTool({
      name: 'create_artboard',
      arguments: {
        name: '战斗HUD演示方案',
        projectId: project.id,
        width: 1920,
        height: 1080,
      },
    });
    const artboard = JSON.parse((abRes.content as Array<{ text: string }>)[0].text);

    // Add asset layer + design note via MCP (should trigger SSE artboard:updated with actor='mcp')
    const beforeEvents = receivedEvents.length;
    const addRes = await client.callTool({
      name: 'add_artboard_layers',
      arguments: {
        artboardId: artboard.id,
        summary: 'AI 摆放了主技能图标与交互说明',
        layers: [
          {
            type: 'asset',
            name: '技能槽1',
            assetId: asset1Id,
            x: 820,
            y: 900,
            width: 128,
            height: 128,
          },
          {
            type: 'note',
            name: '设计批注',
            text: '建议主技能图标尺寸 128x128，右下角配冷却蒙版',
            x: 980,
            y: 880,
            width: 360,
            height: 140,
          },
        ],
      },
    });
    const addData = JSON.parse((addRes.content as Array<{ text: string }>)[0].text);
    assert.equal(addData.artboard.layers.length, 2);

    const mcpEvents = receivedEvents.slice(beforeEvents);
    assert.ok(
      mcpEvents.some(
        (e) => e.type === 'artboard:updated' && e.actor === 'mcp' && e.targetId === artboard.id
      )
    );

    // Save snapshot via MCP
    const snapRes = await client.callTool({
      name: 'save_artboard_snapshot',
      arguments: { artboardId: artboard.id, label: 'AI 方案 V1' },
    });
    const snap = JSON.parse((snapRes.content as Array<{ text: string }>)[0].text);
    assert.equal(snap.label, 'AI 方案 V1');

    // Asset detail should now list this artboard in artboardRefs!
    const detailAfterAb = (await app.inject({ method: 'GET', url: `/api/assets/${asset1Id}` })).json();
    assert.ok(detailAfterAb.artboardRefs.some((r: { id: string }) => r.id === artboard.id));

    // Read allowed credential via MCP
    const credRes = await client.callTool({
      name: 'get_credential',
      arguments: { key: 'TRIPO_API_KEY' },
    });
    const credData = JSON.parse((credRes.content as Array<{ text: string }>)[0].text);
    assert.equal(credData.value, 'tsk_super_secret_123456');

    // Blocked credential via MCP should return isError: true
    const blockedRes = await client.callTool({
      name: 'get_credential',
      arguments: { key: 'PRIVATE_ADMIN_TOKEN' },
    });
    assert.equal(blockedRes.isError, true);
  });

  // 6. MCP Stdio Entrypoint + Live Bridge to HTTP Server
  await t.test('MCP Stdio: built stdio server connects, queries shared DB, and pushes live notify', async (st) => {
    const stdioScript = path.join(REPO_ROOT, 'packages', 'server', 'dist', 'mcp', 'stdio.js');
    assert.ok(fs.existsSync(stdioScript), `Missing built stdio script at ${stdioScript}`);

    const parsedAddr = new URL(address);
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [stdioScript],
      env: {
        ...process.env,
        ARTDOCK_DATA_DIR: dataDir,
        ARTDOCK_HOST: parsedAddr.hostname,
        ARTDOCK_PORT: parsedAddr.port,
      },
    });
    const stdioClient = new Client({ name: 'artdock-stdio-test', version: '1.0.0' });
    await stdioClient.connect(stdioTransport);
    st.after(async () => {
      await stdioClient.close();
      await new Promise((r) => setTimeout(r, 100));
    });

    const listRes = await stdioClient.callTool({ name: 'list_assets', arguments: {} });
    const listData = JSON.parse((listRes.content as Array<{ text: string }>)[0].text);
    assert.ok(Array.isArray(listData) && listData.length >= 3);

    const beforeCount = receivedEvents.length;
    const folderRes = await stdioClient.callTool({
      name: 'create_virtual_folder',
      arguments: { name: 'Stdio MCP 创建的文件夹' },
    });
    const folder = JSON.parse((folderRes.content as Array<{ text: string }>)[0].text);
    assert.equal(folder.name, 'Stdio MCP 创建的文件夹');

    // Wait briefly for fire-and-forget /api/internal/notify bridge to arrive
    await new Promise((r) => setTimeout(r, 150));
    const bridged = receivedEvents.slice(beforeCount);
    assert.ok(bridged.some((e) => e.type === 'folder:changed' && e.actor === 'mcp'));
  });

  // 7. Built Web UI static serving check
  await t.test('Web UI: serves built SPA index.html at root', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.includes('ArtDock'));
  });
});
