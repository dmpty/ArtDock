import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildApp } from '../app.js';
import { runClientHook } from '../cli/clientHook.js';

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d494844520000000200000002080600000072b60d240000001449444154789c63f8cfc0f01f00050001ff0000000000000000000049454e44ae426082',
  'hex'
);

function makeFakePng(tag: string, minSize = 1500): Buffer {
  const pad = Buffer.alloc(Math.max(0, minSize - TINY_PNG.length), tag.charCodeAt(0) & 0xff);
  return Buffer.concat([TINY_PNG, Buffer.from(tag, 'utf8'), pad]);
}

function parseMcpText(res: { content?: Array<{ type: string; text?: string }> }) {
  const first = res.content?.[0];
  assert.ok(first && first.type === 'text' && first.text);
  return JSON.parse(first.text);
}

test('ArtDock Workflow: dedupe, metadata, folder paths, 2x2 showcase, auto-ingest backfill, and client hooks', async (t) => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'artdock-wf-test-'));
  const dataDir = path.join(tmpRoot, 'data');
  const codexHome = path.join(tmpRoot, 'codex-home');
  const sessionId = `session-ground-textures-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const codexGenDir = path.join(codexHome, 'generated_images', sessionId);
  const agyArtifactDir = path.join(tmpRoot, 'agy-artifact');

  fs.mkdirSync(codexGenDir, { recursive: true });
  fs.mkdirSync(agyArtifactDir, { recursive: true });

  // Simulate 4 Codex ImageGen ground textures + 1 excluded debug/tmp file
  const texFiles = ['grass.png', 'mud.png', 'stone.png', 'lava.png'].map((name, idx) => {
    const fp = path.join(codexGenDir, `exec-${idx}-${name}`);
    fs.writeFileSync(fp, makeFakePng(name));
    return fp;
  });
  fs.writeFileSync(path.join(codexGenDir, 'debug_preview.png'), makeFakePng('debug'));
  fs.writeFileSync(path.join(codexGenDir, 'partial.tmp'), makeFakePng('tmp'));

  const { app } = await buildApp(
    { dataDir, host: '127.0.0.1', port: 0 },
    { integrationHomeDir: tmpRoot, startAutoIngest: false }
  );
  const address = await app.listen({ host: '127.0.0.1', port: 0 });

  const mcpClient = new Client({ name: 'wf-test-client', version: '0.2.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${address}/mcp`));
  await mcpClient.connect(transport);

  t.after(async () => {
    await mcpClient.close().catch(() => {});
    await app.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  // 1. Codex Stop Hook detects the 4 unarchived textures (and ignores debug_preview.png & partial.tmp!)
  await t.test('Codex Stop Hook detects unarchived generated_images and prevents loops', async () => {
    const firstTrigger = await runClientHook(
      JSON.stringify({
        session_id: sessionId,
        stop_hook_active: false,
        last_assistant_message: '已为你生成 4 张游戏地面纹理。',
      }),
      { client: 'codex', dataDir, codexHome }
    );
    assert.ok(firstTrigger);
    assert.equal(firstTrigger.decision, 'block');
    assert.ok(String(firstTrigger.reason).includes('共 4 个'));
    assert.ok(!String(firstTrigger.reason).includes('debug_preview.png'));

    // Loop guard: stop_hook_active = true -> never blocks again
    const loopGuard = await runClientHook(
      JSON.stringify({ session_id: sessionId, stop_hook_active: true }),
      { client: 'codex', dataDir, codexHome }
    );
    assert.equal(loopGuard, null);

    // User explicit skip phrase -> does not block
    const skipCheck = await runClientHook(
      JSON.stringify({
        session_id: sessionId,
        stop_hook_active: false,
        last_assistant_message: '按你的要求跳过入库，仅保留本地文件。',
      }),
      { client: 'codex', dataDir, codexHome }
    );
    assert.equal(skipCheck, null);
  });

  // 2. Folder path idempotency + managed import + extended metadata + SHA-256 deduplication
  const importedAssetIds: string[] = [];
  let grassFolderId = '';

  await t.test('MCP: ensure_virtual_folder_path, extended provenance, and SHA-256 deduplication', async () => {
    const folderNames = ['草地', '泥地', '石板', '火山岩'];
    const labels = ['草地地面纹理', '泥地地面纹理', '石板地面纹理', '火山岩地面纹理'];

    for (let i = 0; i < texFiles.length; i++) {
      const ensured = parseMcpText(
        (await mcpClient.callTool({
          name: 'ensure_virtual_folder_path',
          arguments: { path: ['Project001', '地形纹理', folderNames[i]] },
        })) as { content?: Array<{ type: string; text?: string }> }
      );
      assert.equal(ensured.chain.length, 3);
      if (i === 0) grassFolderId = ensured.folder.id;

      // Re-running ensure_virtual_folder_path creates 0 new folders
      const ensuredAgain = parseMcpText(
        (await mcpClient.callTool({
          name: 'ensure_virtual_folder_path',
          arguments: { path: `Project001/地形纹理/${folderNames[i]}` },
        })) as { content?: Array<{ type: string; text?: string }> }
      );
      assert.equal(ensuredAgain.createdCount, 0);
      assert.equal(ensuredAgain.folder.id, ensured.folder.id);

      const imported = parseMcpText(
        (await mcpClient.callTool({
          name: 'import_local_asset',
          arguments: {
            sourcePath: texFiles[i],
            storageMode: 'managed',
            displayName: `Project001-${labels[i]}-方案${String.fromCharCode(65 + i)}`,
            subcategoryId: '2d:texture',
            tags: ['地形纹理', folderNames[i], '候选'],
            folderIds: [ensured.folder.id],
            provenance: {
              sourceType: 'ai_prompt',
              project: 'Project001',
              usage: '关卡地表无缝材质贴图',
              tool: 'Codex ImageGen',
              prompt: `seamless top-down game terrain texture: ${folderNames[i]}`,
              version: 'v1',
              reviewStatus: 'candidate',
              mediaParams: { seamless: true, aspectRatio: '1:1' },
            },
          },
        })) as { content?: Array<{ type: string; text?: string }> }
      );
      assert.equal(imported.deduplicated, false);
      assert.equal(imported.provenance.project, 'Project001');
      assert.equal(imported.provenance.tool, 'Codex ImageGen');
      assert.equal(imported.provenance.reviewStatus, 'candidate');
      assert.equal(imported.provenance.model, undefined);
      assert.equal(imported.provenance.seed, undefined);
      importedAssetIds.push(imported.id);
    }

    // Pre-check & duplicate import of the exact same file -> reuses asset, merges new folder/tag
    const existsRes = parseMcpText(
      (await mcpClient.callTool({
        name: 'check_asset_exists',
        arguments: { sourcePath: texFiles[0] },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    assert.equal(existsRes.exists, true);
    assert.equal(existsRes.asset.id, importedAssetIds[0]);

    const reviewBatchFolder = parseMcpText(
      (await mcpClient.callTool({
        name: 'ensure_virtual_folder_path',
        arguments: { path: ['Project001', '评审候选批次'] },
      })) as { content?: Array<{ type: string; text?: string }> }
    );

    const libFilesBefore = fs.readdirSync(path.join(dataDir, 'library')).length;
    const dupImport = parseMcpText(
      (await mcpClient.callTool({
        name: 'import_local_asset',
        arguments: {
          sourcePath: texFiles[0],
          storageMode: 'managed',
          tags: ['重点推荐'],
          folderIds: [reviewBatchFolder.folder.id],
        },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    const libFilesAfter = fs.readdirSync(path.join(dataDir, 'library')).length;

    assert.equal(dupImport.deduplicated, true);
    assert.equal(dupImport.id, importedAssetIds[0]);
    assert.equal(libFilesAfter, libFilesBefore);
    assert.ok(dupImport.folderIds.includes(grassFolderId));
    assert.ok(dupImport.folderIds.includes(reviewBatchFolder.folder.id));
    assert.ok(dupImport.tags.includes('重点推荐'));
  });

  // 3. Derived asset editing establishes lineage with relationNote
  await t.test('MCP: derived image edit records upstream/downstream lineage with relationNote', async () => {
    const editedPath = path.join(tmpRoot, 'grass_cartoon_v2.png');
    fs.writeFileSync(editedPath, makeFakePng('cartoon-grass-v2'));

    const derived = parseMcpText(
      (await mcpClient.callTool({
        name: 'import_local_asset',
        arguments: {
          sourcePath: editedPath,
          displayName: 'Project001-草地地面纹理-卡通风格v2',
          subcategoryId: '2d:texture',
          folderIds: [grassFolderId],
          tags: ['地形纹理', '草地', '卡通化'],
          provenance: {
            sourceType: 'derived_asset',
            project: 'Project001',
            tool: 'Codex ImageGen',
            version: 'v2',
            reviewStatus: 'candidate',
          },
          sourceReferences: [
            { assetId: importedAssetIds[0], relationNote: '卡通风格转换' },
          ],
        },
      })) as { content?: Array<{ type: string; text?: string }> }
    );

    assert.equal(derived.upstreamAssets.length, 1);
    assert.equal(derived.upstreamAssets[0].id, importedAssetIds[0]);
    assert.equal(derived.upstreamAssets[0].relationNote, '卡通风格转换');

    const parentDetail = parseMcpText(
      (await mcpClient.callTool({
        name: 'get_asset_detail',
        arguments: { assetId: importedAssetIds[0] },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    assert.equal(parentDetail.downstreamAssets.length, 1);
    assert.equal(parentDetail.downstreamAssets[0].id, derived.id);
  });

  // 4. Multi-candidate 2x2 showcase artboard + webUrl + selection status update
  await t.test('MCP: create_candidate_showcase_artboard builds 2x2 board with A/B/C/D and webUrl', async () => {
    const showcase = parseMcpText(
      (await mcpClient.callTool({
        name: 'create_candidate_showcase_artboard',
        arguments: {
          projectName: 'Project001',
          artboardName: '地面纹理四选一方案',
          items: [
            { assetId: importedAssetIds[0], title: '草地', note: '适合新手村与平原地形' },
            { assetId: importedAssetIds[1], title: '泥地', note: '适合雨林与沼泽过渡区' },
            { assetId: importedAssetIds[2], title: '石板', note: '适合主城道路与遗迹' },
            { assetId: importedAssetIds[3], title: '火山岩', note: '适合 Boss 关与熔岩区域' },
          ],
        },
      })) as { content?: Array<{ type: string; text?: string }> }
    );

    assert.ok(showcase.project);
    assert.equal(showcase.project.name, 'Project001');
    assert.ok(showcase.webUrl.endsWith(`/artboards/${showcase.artboard.id}`));
    const listedBoards = parseMcpText(
      (await mcpClient.callTool({
        name: 'list_artboards',
        arguments: { projectId: showcase.project.id },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    assert.ok(listedBoards[0].webUrl.endsWith(`/artboards/${showcase.artboard.id}`));

    // Direct SPA artboard URL resolves cleanly with index.html (HTTP 200)
    const directRes = await app.inject({
      method: 'GET',
      url: `/artboards/${showcase.artboard.id}`,
    });
    assert.equal(directRes.statusCode, 200);
    assert.ok(directRes.body.includes('<div id="root">'));
    const assetLayers = showcase.artboard.layers.filter((l: { type: string }) => l.type === 'asset');
    assert.equal(assetLayers.length, 4);
    assert.deepEqual(
      assetLayers.map((l: { assetId: string }) => l.assetId),
      importedAssetIds
    );

    // User confirms Plan A -> update selected/rejected status
    const selected = parseMcpText(
      (await mcpClient.callTool({
        name: 'update_asset_metadata',
        arguments: {
          assetId: importedAssetIds[0],
          tags: ['地形纹理', '草地', '已选用'],
          provenance: { reviewStatus: 'selected' },
        },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    assert.equal(selected.provenance.reviewStatus, 'selected');
  });

  // 5. Offline missed-asset scan & backfill + Antigravity Stop Hook
  await t.test('Auto-Ingest whitelist scan, backfill, and Antigravity Stop Hook', async () => {
    const missedImg = path.join(agyArtifactDir, 'logo_option_c.png');
    fs.writeFileSync(missedImg, makeFakePng('logo-c'));
    fs.writeFileSync(path.join(agyArtifactDir, 'thumb_ignore.png'), makeFakePng('thumb'));

    // AGY Stop Hook detects unarchived file in artifact dir
    const agyTrigger = await runClientHook(
      JSON.stringify({
        conversationId: 'conv-1',
        artifactDirectoryPath: agyArtifactDir,
        terminationReason: 'NO_TOOL_CALL',
        continuationActive: false,
        lastUserInput: '帮我设计一个游戏 Logo',
      }),
      { client: 'agy', dataDir }
    );
    assert.ok(agyTrigger);
    assert.equal(agyTrigger.decision, 'continue');
    assert.ok(String(agyTrigger.reason).includes('logo_option_c.png'));
    assert.ok(!String(agyTrigger.reason).includes('thumb_ignore.png'));

    // Scan via MCP tool
    const scanned = parseMcpText(
      (await mcpClient.callTool({
        name: 'scan_unarchived_assets',
        arguments: { dirs: [agyArtifactDir] },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    assert.equal(scanned.count, 1);
    assert.equal(scanned.candidates[0].filename, 'logo_option_c.png');

    // Backfill via REST API
    const backfillRes = await app.inject({
      method: 'POST',
      url: '/api/auto-ingest/ingest',
      payload: { filePaths: [missedImg] },
    });
    assert.equal(backfillRes.statusCode, 200);
    assert.equal(backfillRes.json().ingested.length, 1);

    // Second scan finds 0 missed files
    const scannedAgain = parseMcpText(
      (await mcpClient.callTool({
        name: 'scan_unarchived_assets',
        arguments: { dirs: [agyArtifactDir] },
      })) as { content?: Array<{ type: string; text?: string }> }
    );
    assert.equal(scannedAgain.count, 0);
  });
});
