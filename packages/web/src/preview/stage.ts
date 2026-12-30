import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { AssetSummary, PreviewScene } from '@artdock/shared';
import { bindMotion, sampleRate, sceneFrames, type FrameRange } from './animation';
import { disposeObject, loadLayer, materialsOf, type LoadedLayer } from './loadModel';
import { assetFps } from './scene';

export interface StageInfo extends FrameRange {
  meshes: number;
  triangles: number;
  playingLayers: number;
  clips: string[][];
  warnings: string[];
}

export interface StageOptions {
  wireframe: boolean;
  grid: boolean;
  bright: boolean;
  lightBackground: boolean;
}

export function createStage(container: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.replaceChildren(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  const grid = new THREE.GridHelper(1, 20, 0x635c89, 0x362d52);
  const sky = new THREE.HemisphereLight(0xffffff, 0xe1dbff, 1.45);
  const key = new THREE.DirectionalLight(0xfff8f5, 1.85);
  key.position.set(3, 7, 4);
  const rim = new THREE.DirectionalLight(0xcac4ff, 0.52);
  rim.position.set(-3, 2, -4);
  const root = new THREE.Group();
  scene.add(root, grid, sky, key, rim);
  const controller = new AbortController();
  const { signal } = controller;
  const layers: LoadedLayer[] = [];
  const bindings: ReturnType<typeof bindMotion>[] = [];
  const bounds = new THREE.Box3();
  const center = new THREE.Vector3();
  const extent = new THREE.Vector3();
  let span = 1;
  let ready = false;

  const render = () => {
    if (ready && !signal.aborted) renderer.render(scene, camera);
  };
  controls.addEventListener('change', render);

  const resetCamera = (top = false) => {
    if (!ready) return;
    const flat = extent.y < span * 0.55;
    const direction = top ? new THREE.Vector3(0, 1, 0.0001)
      : flat ? new THREE.Vector3(0.32, 1.35, 1) : new THREE.Vector3(0.6, 0.5, 1);
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const fit = span / (2 * Math.tan(halfFov) * Math.min(1, camera.aspect));
    const distance = fit * 1.24 + span * 0.33;
    camera.position.copy(center).addScaledVector(direction.normalize(), distance);
    camera.near = span / 1000;
    camera.far = distance + span * 80;
    camera.updateProjectionMatrix();
    controls.minDistance = span * 0.025;
    controls.maxDistance = distance * 8;
    controls.target.copy(center);
    controls.update();
    render();
  };

  const resize = () => {
    const { clientWidth, clientHeight } = container;
    if (!clientWidth || !clientHeight || signal.aborted) return;
    const aspect = clientWidth / clientHeight;
    const zoom = Math.min(1, camera.aspect) / Math.min(1, aspect);
    camera.aspect = aspect;
    if (ready) camera.position.sub(controls.target).multiplyScalar(zoom).add(controls.target);
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight);
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function setOptions(options: StageOptions) {
    scene.background = new THREE.Color(options.lightBackground ? '#e7e7ef' : '#100e1c');
    grid.visible = options.grid;
    key.intensity = options.bright ? 2.7 : 1.85;
    sky.intensity = options.bright ? 2.1 : 1.45;
    root.traverse((item) => {
      if (item instanceof THREE.Mesh) {
        for (const mat of materialsOf(item)) {
          if ('wireframe' in mat) mat.wireframe = options.wireframe;
        }
      }
    });
    render();
  }

  function sample(frame: number) {
    for (const binding of bindings) binding.sample(frame);
    root.updateMatrixWorld(true);
  }

  async function load(preset: PreviewScene, assets: AssetSummary[]): Promise<StageInfo> {
    const warnings = new Set<string>();
    const warn = (msg: string) => warnings.add(msg);
    for (const [index, setup] of preset.layers.entries()) {
      try {
        const layer = await loadLayer(setup, assets, signal, warn);
        if (signal.aborted) {
          disposeObject(layer.model);
          if (layer.source !== layer.model) disposeObject(layer.source);
          signal.throwIfAborted();
        }
        layers.push(layer);
        root.add(layer.model);
      } catch (error) {
        if (!index || signal.aborted) throw error;
        warn(`第 ${index + 1} 层未加载，${(error as Error).message}`);
      }
    }

    let meshes = 0;
    let triangles = 0;
    let vertices = 0;
    const timed: { clip?: THREE.AnimationClip; offsetFrames?: number }[] = layers.map(({ source, setup }) => ({
      clip: source.animations[setup.clipIndex ?? 0],
      offsetFrames: setup.offsetFrames,
    }));
    const primary = timed.findIndex(({ clip }) => clip?.tracks.length);
    const fps = preset.fps ?? (primary >= 0
      ? assetFps(layers[primary].motionAsset) ?? sampleRate(timed[primary].clip!)
      : 30);

    for (const [i, { model, source, setup }] of layers.entries()) {
      let hasSurface = false;
      let hasBones = false;
      model.traverse((item) => {
        if (item instanceof THREE.Bone) hasBones = true;
        if (item instanceof THREE.Mesh) {
          hasSurface = true;
          meshes++;
          const geometry = item.geometry;
          vertices += geometry.attributes.position?.count ?? 0;
          triangles += (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3;
        }
      });
      if (!hasSurface) {
        if (hasBones) {
          root.add(new THREE.SkeletonHelper(model));
          warn('当前文件仅含骨架，请在「组合设置」中指定带网格的模型。');
        } else {
          warn('当前文件没有可显示的网格，请选择模型。');
        }
      }
      if (source === model && !source.animations.length) continue;
      try {
        bindings.push(bindMotion(model, source, setup, fps));
      } catch (error) {
        warn((error as Error).message);
        timed[i].clip = undefined;
      }
    }
    const frames = sceneFrames(timed, fps);
    // One union in authored coordinates. Centering each mesh separately breaks layered effects.
    const steps = Math.min(frames, THREE.MathUtils.clamp(Math.floor(400000 / (vertices || 1)), 3, 24));
    for (let i = 0; i < steps; i++) {
      sample(steps > 1 ? Math.round(i * (frames - 1) / (steps - 1)) : 0);
      bounds.expandByObject(root, true);
    }
    bounds.getCenter(center);
    bounds.getSize(extent);
    span = Math.max(extent.x, extent.y, extent.z) || 1;
    if (!Number.isFinite(span)) throw new Error('模型坐标异常，无法确定取景范围。');
    grid.scale.setScalar(span * 3);
    grid.position.set(center.x, center.y - extent.y * 0.5 - span * 0.002, center.z);
    sample(0);
    ready = true;
    resetCamera();
    return {
      fps, frames, meshes, triangles: Math.round(triangles), warnings: [...warnings],
      playingLayers: bindings.length,
      // Keep the settings index even if a missing optional layer wasn't loaded.
      clips: preset.layers.map((setup) => {
        const layer = layers.find((candidate) => candidate.setup === setup);
        return layer?.source.animations.map((c, i) => c.name || `动作 ${i + 1}`) ?? [];
      }),
    };
  }

  return {
    load, resetCamera, setOptions,
    seek(frame: number) {
      sample(frame);
      render();
    },
    dispose() {
      controller.abort();
      observer.disconnect();
      controls.dispose();
      for (const binding of bindings) binding.dispose();
      for (const { model, source } of layers) if (source !== model) disposeObject(source);
      disposeObject(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
