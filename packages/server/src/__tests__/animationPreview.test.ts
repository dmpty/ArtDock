import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildApp } from '../app.js';

test('Animation previews use existing library assets and preserve user metadata', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'artdock-preview-'));
  const { app, config, services } = await buildApp(
    { dataDir: dir, host: '127.0.0.1', port: 0 },
    { integrationHomeDir: dir, startAutoIngest: false }
  );
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  config.port = Number(new URL(address).port);
  const client = new Client({ name: 'preview-test', version: '1' });
  t.after(async () => {
    await client.close().catch(() => {});
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', address)));

  const add = (filename: string, sources?: string[]) => services.assets.importFromBuffer({
    originalFilename: filename, buffer: Buffer.from(filename), sourceAssetIds: sources,
    extra: { keep: 'existing' }, tags: ['demo'],
  });
  const model = add('Robot.glb');
  const action = add('Wave.fbx', [model.id]);
  const texture = add('Palette.tga');
  const sheet = add('Frames.png');
  const video = add('Capture.mp4');
  const args = {
    assetId: action.id, fps: 60,
    layers: [{ modelId: model.id, motionId: action.id, textureId: texture.id, clipIndex: 0 }],
    cover: { assetId: sheet.id, columns: 4, frame: 2 },
    recording: { assetId: video.id, startFrame: 5, endFrame: 24, fps: 24 },
  };
  const call = (params: Record<string, unknown>) =>
    client.callTool({ name: 'configure_animation_preview', arguments: params });
  const get = () => services.assets.getAssetDetail(action.id)!;

  await t.test('MCP configures an external action and returns both web links', async () => {
    const res = await call(args);
    assert.ok(!res.isError);
    const data = JSON.parse((res.content as { text: string }[])[0].text);
    assert.equal(data.webUrl, `${address}/?assetId=${action.id}`);
    assert.equal(data.recordingWebUrl, `${data.webUrl}&preview=recording`);
    const updated = get();
    assert.deepEqual(updated.extra, { keep: 'existing', preview3d: {
      version: 1, fps: args.fps, layers: args.layers, recording: args.recording, cover: args.cover,
    } });
    assert.deepEqual(updated.upstreamIds, [model.id]);
    assert.deepEqual(updated.tags, action.tags);
    assert.equal(updated.filePath, action.filePath);
    assert.equal(updated.sha256, action.sha256);
  });

  await t.test('malformed ranges, wrong asset types and missing members cannot replace a saved setup', async () => {
    const before = get();
    for (const invalid of [
      { recording: { ...args.recording, endFrame: 3 } },
      { recording: { ...args.recording, assetId: texture.id } },
      { cover: { ...args.cover, frame: 5 } },
      { cover: { assetId: model.id } },
      { layers: [{ modelId: video.id, motionId: action.id }] },
      { layers: [{ modelId: 'missing', motionId: action.id }] },
      { layers: [{ modelId: model.id }] },
      { fps: 0 },
    ]) {
      assert.equal((await call({ ...args, ...invalid })).isError, true);
    }
    assert.deepEqual(get().extra, before.extra);
    const invalid = await app.inject({ method: 'PATCH', url: `/api/assets/${action.id}`,
      payload: { extra: { preview3d: { version: 1, layers: [] } } } });
    assert.equal(invalid.statusCode, 400);
    assert.equal(get().updatedAt, before.updatedAt);
  });

  await t.test('recordings can index chapters, direct settings can be reset independently', async () => {
    const chapter = get().extra.preview3d;
    const patch = (assetId: string, extra: object) => app.inject({
      method: 'PATCH', url: `/api/assets/${assetId}`, payload: { extra },
    });
    assert.equal((await patch(video.id, { preview3dScenes: [chapter] })).statusCode, 200);
    assert.equal((await patch(texture.id, { preview3dScenes: [chapter] })).statusCode, 400);
    assert.equal((await patch(action.id, { preview3d: null })).statusCode, 200);
    assert.deepEqual(get().extra, { preview3d: null, keep: 'existing' });
    assert.deepEqual(services.assets.getAssetSummary(video.id)?.extra.preview3dScenes, [chapter]);
    const embedded = await call({ assetId: model.id, layers: [{ modelId: model.id, clipIndex: 1 }] });
    assert.ok(!embedded.isError);
    assert.equal(JSON.parse((embedded.content as { text: string }[])[0].text).recordingWebUrl, undefined);
  });
});
