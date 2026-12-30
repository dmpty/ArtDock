import * as THREE from 'three';
import type { PreviewLayer } from '@artdock/shared';

export interface FrameRange {
  fps: number;
  frames: number;
}

export function sampleRate(clip: THREE.AnimationClip) {
  // A regularly baked track is better evidence than gaps between sparse key poses.
  const track = clip.tracks.reduce<THREE.KeyframeTrack | undefined>(
    (best, next) => !best || next.times.length > best.times.length ? next : best, undefined
  );
  if (track && track.times.length >= 3) {
    const t = track.times;
    const rate = (t.length - 1) / (t[t.length - 1] - t[0]);
    if (rate >= 10 && rate <= 240 && t.every((x, i) => Math.abs((x - t[0]) * rate - i) < 0.01)) {
      return Math.round(rate * 1000) / 1000;
    }
  }
  return 30;
}

export function clipSpan(clip: THREE.AnimationClip) {
  const first = clip.tracks.reduce((t, track) => Math.min(t, track.times[0] ?? t), clip.duration);
  return { first, seconds: clip.duration - first };
}

export function sceneFrames(layers: { clip?: THREE.AnimationClip; offsetFrames?: number }[], fps: number) {
  return layers.reduce((end, { clip, offsetFrames = 0 }) => {
    if (!clip) return end;
    // Include both the first and last key. Some FBX exports begin at frame 1, not time 0.
    return Math.max(end, offsetFrames + Math.ceil(clipSpan(clip).seconds * fps - 1e-4) + 1);
  }, 1);
}

function incompatibleTracks(target: THREE.Object3D, source: THREE.Object3D, clip: THREE.AnimationClip) {
  return clip.tracks.filter((track) => {
    const { nodeName, propertyName, objectName, objectIndex } = THREE.PropertyBinding.parseTrackName(track.name);
    const node = THREE.PropertyBinding.findNode(target, nodeName) as THREE.Object3D | null;
    if (!node) return true;
    if (objectName === 'bones') return !(node as THREE.SkinnedMesh).skeleton?.getBoneByName(objectIndex);
    if (!(objectName || propertyName in node)) return true;
    const origin = THREE.PropertyBinding.findNode(source, nodeName) as THREE.Object3D | null;
    if (!(origin instanceof THREE.Bone)) return false;
    if (!(node instanceof THREE.Bone)) return true;
    const parentBone = (n: THREE.Object3D) => n.parent instanceof THREE.Bone ? n.parent.name : null;
    return parentBone(origin) !== parentBone(node);
  });
}

/** Keep each mixer local to one rig. A shared scene root can contain repeated bone names. */
export function bindMotion(
  model: THREE.Object3D,
  source: THREE.Object3D,
  setup: PreviewLayer,
  fps: number
) {
  const clip = source.animations[setup.clipIndex ?? 0];
  if (!clip?.tracks.length) throw new Error('没有找到指定的动画片段，请重新选择动作。');
  if (source !== model) {
    const missing = incompatibleTracks(model, source, clip);
    if (missing.length) {
      throw new Error(`动作与模型不兼容，${missing.length}/${clip.tracks.length} 条轨道无法绑定（${missing[0].name}）。请选择同骨架的动作。`);
    }
  }
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1).play();
  action.clampWhenFinished = true;
  action.paused = true;
  const { first, seconds } = clipSpan(clip);
  const offset = setup.offsetFrames ?? 0;
  return {
    sample(frame: number) {
      // Zero-based local frame. Set the absolute pose, including on rewind and while paused.
      const elapsed = (frame - offset) / fps;
      model.visible = elapsed >= 0;
      action.time = first + THREE.MathUtils.clamp(elapsed, 0, seconds);
      mixer.update(0);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    },
  };
}
