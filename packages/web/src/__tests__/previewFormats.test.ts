import assert from 'node:assert/strict';
import test from 'node:test';
import { isSupportedAssetFilename, type MajorCategory } from '@artdock/shared';
import { isPreviewableFormat } from '../utils/previewFormats';

function asset(majorCategory: MajorCategory, ext: string, mimeType = 'application/octet-stream') {
  return { majorCategory, ext, mimeType };
}

test('3D source files remain importable but only formats with a loader pass the filter', () => {
  const models = ['.BLEND', '.fbx', '.dae', '.GLB', '.ply', '.gltf', '.usd', '.obj', '.usdz', '.stl', '.3ds'];
  const assets = models.map((ext) => asset('3d', ext));
  assert.ok(models.every(isSupportedAssetFilename));
  assert.deepEqual(assets.filter(isPreviewableFormat).map((a) => a.ext), [
    '.fbx', '.GLB', '.gltf', '.obj', '.stl',
  ]);
});

test('mixed folders use the previewer for each asset category', () => {
  const items = [
    asset('2d', '.PNG'), asset('3d', '.blend'), asset('2d', '.tga'), asset('3d', '.FBX'),
    asset('2d', '.psd'), asset('2d', '.webp'), asset('3d', '.png'), asset('3d', '.unknown'),
  ];
  assert.deepEqual(items.filter(isPreviewableFormat).map((a) => a.ext), ['.PNG', '.FBX', '.webp']);
});

test('media formats use browser playback support even when upload MIME types are generic', (t) => {
  const checks: string[] = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: (tag: string) => ({
        canPlayType(type: string) {
          checks.push(`${tag} ${type}`);
          return type === 'video/mp4' ? 'maybe' : type === 'audio/mpeg' ? 'probably' : '';
        },
      }),
    },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, 'document'); });

  const files = [asset('video', '.MP4'), asset('audio', '.mp3'), asset('video', '.avi'), asset('video', '.avi')];
  assert.deepEqual(files.filter(isPreviewableFormat).map((a) => a.ext), ['.MP4', '.mp3']);
  assert.deepEqual(checks, ['video video/mp4', 'audio audio/mpeg', 'video video/x-msvideo']);
});
