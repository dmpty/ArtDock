import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { validScene, type AssetSummary, type PreviewScene } from '@artdock/shared';
import { bindMotion, sampleRate, sceneFrames } from '../preview/animation';
import { dependenciesOf, indexPreviews, previewCards, resolveScene } from '../preview/scene';

function asset(name: string, changes: Partial<AssetSummary> = {}): AssetSummary {
  return {
    id: name, originalFilename: name, displayName: name, ext: name.slice(name.lastIndexOf('.')),
    majorCategory: '3d', subcategoryId: '3d:character', upstreamIds: [], folderIds: [],
    provenance: { sourceType: 'original', project: 'Example' }, extra: {}, ...changes,
  } as AssetSummary;
}

test('related model and action resolve in either direction, without matching a different project', () => {
  const model = asset('Robot.FBX', { upstreamIds: ['source'] });
  const wave = asset('Greeting.fbx', { subcategoryId: '3d:animation', upstreamIds: ['source'] });
  const other = asset('Robot_idle.fbx', { provenance: { sourceType: 'original', project: 'Other' } });
  const items = [other, model, wave];
  const expected = [{ modelId: model.id, motionId: wave.id }];
  assert.deepEqual(resolveScene(model, items).scene.layers, expected);
  assert.deepEqual(resolveScene(wave, items).scene.layers, expected);
  assert.equal(resolveScene(other, items).source, 'single');
});

test('several external actions offer choices without mixing competing clips', () => {
  const model = asset('Mech.glb');
  const walk = asset('Mech_Walk.fbx');
  const run = asset('Mech_Run.fbx');
  const items = [model, walk, run];
  const ambiguous = resolveScene(model, items);
  assert.equal(ambiguous.source, 'single');
  assert.equal(ambiguous.choices.length, 2);
  assert.deepEqual(ambiguous.scene.layers, [{ modelId: model.id }]);
  assert.equal(resolveScene(run, items).scene.layers[0].motionId, run.id);
  const preset = { version: 1, layers: [{ modelId: model.id, motionId: walk.id }] };
  model.extra.preview3d = preset;
  assert.equal(resolveScene(model, items).scene, preset);
  assert.equal(resolveScene(model, items).choices.length, 2);
});

test('all layers resolve a recording chapter and cover until an asset-specific override is saved', () => {
  const model = asset('Emitter.glb');
  const motion = asset('Effect.fbx');
  const shadow = asset('Shadow.glb');
  const sheet = asset('Strip.png', { majorCategory: '2d' });
  const scene: PreviewScene = {
    version: 1, fps: 60, layers: [{ modelId: model.id, motionId: motion.id }, { modelId: shadow.id }],
    recording: { assetId: 'video.mp4', startFrame: 11, endFrame: 36, fps: 30 },
    cover: { assetId: sheet.id, columns: 4, frame: 2 },
  };
  const video = asset('video.mp4', { majorCategory: 'video', extra: { preview3dScenes: [scene] } });
  const items = [model, motion, shadow, video, sheet];
  const cards = previewCards(items);
  for (const member of [model, motion, shadow]) {
    assert.equal(resolveScene(member, items).scene, scene);
    assert.equal(indexPreviews(items).get(member.id)?.primary?.recording?.startFrame, 11);
    assert.deepEqual(cards.get(member.id), { recording: true, cover: scene.cover });
  }
  sheet.fileExists = false;
  assert.equal(previewCards(items).get(model.id)?.cover, undefined);
  model.extra.preview3d = { version: 1, layers: [{ modelId: model.id }] };
  assert.equal(resolveScene(model, items).source, 'saved');
  assert.equal(resolveScene(motion, items).scene, scene);
  assert.equal(validScene({ ...scene, recording: { ...scene.recording, endFrame: 10 } }), false);
  assert.equal(validScene({ ...scene, fps: 0 }), false);
  assert.equal(validScene({ ...scene, layers: [{ modelId: model.id, offsetFrames: -1 }] }), false);
});

test('referenced color map and ramp are found through the source, ambiguous filenames are left unresolved', () => {
  const texture = asset('Paint_D.tga', { majorCategory: '2d' });
  const copy = asset('Paint_D.tga', { id: 'copy', majorCategory: '2d' });
  const ramp = asset('Light_Ramp.tga', { majorCategory: '2d' });
  const source = asset('Vehicle.blend', { upstreamIds: [texture.id, ramp.id] });
  const model = asset('Vehicle.fbx', { upstreamIds: [source.id] });
  const deps = dependenciesOf(model, [texture, copy, ramp, source, model]);
  assert.equal(deps.find('paint_D.TGA')?.id, texture.id);
  assert.equal(deps.ramp()?.id, ramp.id);
  assert.equal(dependenciesOf(model, [texture, copy]).find('Paint_D.tga'), undefined);
});

function rig(name = 'Elbow') {
  const root = new THREE.Group();
  const joint = new THREE.Bone();
  joint.name = name;
  root.add(joint);
  return { root, joint };
}

function clip(amplitude: number, first = 1) {
  const times = Array.from({ length: 49 }, (_, i) => (i + first) / 60);
  const track = new THREE.NumberKeyframeTrack('Elbow.position[x]', times, times.map((_, i) => i * amplitude));
  return new THREE.AnimationClip('motion', -1, [track]);
}

test('one-based FBX and zero-based clips sample both endpoints and rewind without blending', () => {
  for (const start of [0, 1]) {
    const { root, joint } = rig();
    root.animations = [clip(10, start), clip(1, start)];
    assert.equal(sampleRate(root.animations[1]), 60);
    assert.equal(sceneFrames([{ clip: root.animations[1] }], 60), 49);
    const player = bindMotion(root, root, { modelId: 'robot', clipIndex: 1 }, 60);
    for (const i of [0, 48, 12, 0, 12, 1]) {
      player.sample(i);
      assert.ok(Math.abs(joint.position.x - i) < 0.0001);
    }
    player.dispose();
    assert.equal(joint.position.x, 0);
  }
});

test('overlapping rigs keep separate mixers, delayed layers hide until their local start', () => {
  const a = rig();
  const b = rig();
  const source = rig();
  source.root.animations = [clip(1), clip(2)];
  const main = bindMotion(a.root, source.root, { modelId: 'a' }, 60);
  const sub = bindMotion(b.root, source.root, { modelId: 'b', clipIndex: 1, offsetFrames: 3 }, 60);
  assert.equal(sceneFrames([{ clip: source.root.animations[0] }, { clip: source.root.animations[1], offsetFrames: 3 }], 60), 52);
  main.sample(12);
  sub.sample(12);
  assert.ok(Math.abs(a.joint.position.x - 12) < 0.0001);
  assert.ok(Math.abs(b.joint.position.x - 18) < 0.0001);
  sub.sample(1);
  assert.equal(b.root.visible, false);
  sub.sample(3);
  assert.equal(b.root.visible, true);
  assert.equal(b.joint.position.x, 0);
  main.dispose();
  sub.dispose();
});

test('an unrelated skeleton, mismatched hierarchy or invalid clip cannot silently play', () => {
  const target = rig();
  const source = rig();
  source.root.animations = [clip(1)];
  const setup = { modelId: 'robot' };
  assert.throws(() => bindMotion(rig('Other').root, source.root, setup, 60), /不兼容/);
  const parent = new THREE.Bone();
  parent.name = 'Shoulder';
  source.root.add(parent);
  parent.add(source.joint);
  assert.throws(() => bindMotion(target.root, source.root, setup, 60), /不兼容/);
  assert.throws(() => bindMotion(target.root, source.root, { ...setup, clipIndex: 3 }, 60), /片段/);
});
