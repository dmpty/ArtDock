import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import type { AssetSummary, PreviewLayer } from '@artdock/shared';
import { assetFileUrl } from '../api/client';
import { dependenciesOf } from './scene';

type Warn = (message: string) => void;

export function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** Includes textures and GPU bone data that WebGLRenderer.dispose() doesn't own. */
export function disposeObject(root: THREE.Object3D) {
  const resources = new Set<{ dispose: () => void }>();
  root.traverse((item) => {
    if (item instanceof THREE.SkinnedMesh) resources.add(item.skeleton);
    if (item instanceof THREE.Mesh || item instanceof THREE.Line || item instanceof THREE.Points) {
      resources.add(item.geometry);
      for (const material of [item.material].flat()) {
        resources.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) resources.add(value);
        }
      }
    }
  });
  for (const resource of resources) resource.dispose();
}

async function loadObject(
  asset: AssetSummary,
  assets: AssetSummary[],
  signal: AbortSignal,
  warn: Warn
): Promise<THREE.Object3D> {
  const response = await fetch(assetFileUrl(asset.id), { signal });
  if (!response.ok) throw new Error(`无法读取「${asset.originalFilename}」，请检查文件是否存在。`);
  const buffer = await response.arrayBuffer();
  signal.throwIfAborted();
  const manager = new THREE.LoadingManager();
  manager.addHandler(/\.tga$/i, new TGALoader(manager));
  const dependencies = dependenciesOf(asset, assets);
  manager.setURLModifier((url) => {
    if (/^(?:data|blob):/i.test(url)) return url;
    // A model may contain arbitrary absolute paths. Only fetch known library assets.
    let name = url.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '';
    try { name = decodeURIComponent(name); } catch { /* literal '%' in a filename */ }
    const linked = dependencies.find(name);
    if (linked) return assetFileUrl(linked.id);
    warn(`找不到唯一的依赖文件「${name}」`);
    return 'data:,';
  });
  manager.onError = () => warn('部分外部资源未能加载');
  const ready = new Promise<void>((resolve) => { manager.onLoad = resolve; });
  // FBX parsing is synchronous but its referenced textures finish later.
  manager.itemStart('model');
  let object: THREE.Object3D;
  switch (asset.ext.toLowerCase()) {
    case '.glb':
    case '.gltf': {
      const gltf = await new GLTFLoader(manager).parseAsync(buffer, '');
      object = gltf.scene;
      object.animations = gltf.animations;
      break;
    }
    case '.fbx':
      object = new FBXLoader(manager).parse(buffer, '');
      break;
    case '.obj':
      object = new OBJLoader(manager).parse(new TextDecoder().decode(buffer));
      break;
    case '.stl': {
      const geometry = new STLLoader(manager).parse(buffer);
      geometry.computeVertexNormals();
      object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
      break;
    }
    default:
      throw new Error(`不支持加载 ${asset.ext} 格式`);
  }
  manager.itemEnd('model');
  await ready;
  if (signal.aborted) {
    disposeObject(object);
    signal.throwIfAborted();
  }
  return object;
}

async function loadMap(asset: AssetSummary | undefined, warn: Warn) {
  if (!asset) return;
  const loader = asset.ext.toLowerCase() === '.tga' ? new TGALoader() : new THREE.TextureLoader();
  try {
    return await loader.loadAsync(assetFileUrl(asset.id));
  } catch {
    warn(`无法读取贴图「${asset.originalFilename}」`);
  }
}

function applyMaps(object: THREE.Object3D, color?: THREE.Texture, ramp?: THREE.Texture) {
  if (color) color.colorSpace = THREE.SRGBColorSpace;
  if (ramp) {
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.generateMipmaps = false;
  }
  const updated = new Map<THREE.Material, THREE.Material>();
  function materialFor(original: THREE.Material) {
    const existing = updated.get(original);
    if (existing) return existing;
    if (!('map' in original)) return original;
    const mat = original as THREE.MeshStandardMaterial;
    if (mat.map && !mat.map.image?.width) {
      mat.map.dispose();
      mat.map = null;
    }
    if (color) {
      if (mat.map) mat.map.dispose();
      mat.map = color;
    }
    if (!ramp) return mat;
    // Use the asset's own UV colors and stepped lighting. No changes to source files.
    const toon = new THREE.MeshToonMaterial({
      name: mat.name,
      map: mat.map,
      color: mat.map ? 0xffffff : mat.color,
      gradientMap: ramp,
      side: THREE.DoubleSide,
      transparent: mat.transparent,
      opacity: mat.opacity,
      alphaTest: mat.alphaTest,
      vertexColors: mat.vertexColors,
    });
    updated.set(mat, toon);
    mat.dispose();
    return toon;
  }
  object.traverse((item) => {
    if (!(item instanceof THREE.Mesh)) return;
    if (item instanceof THREE.SkinnedMesh) item.frustumCulled = false;
    item.material = Array.isArray(item.material) ? item.material.map(materialFor) : materialFor(item.material);
  });
}

export interface LoadedLayer {
  model: THREE.Object3D;
  source: THREE.Object3D;
  motionAsset: AssetSummary;
  setup: PreviewLayer;
}

export async function loadLayer(
  setup: PreviewLayer,
  assets: AssetSummary[],
  signal: AbortSignal,
  warn: Warn
): Promise<LoadedLayer> {
  const find = (id?: string) => assets.find((a) => a.id === id);
  const asset = find(setup.modelId);
  if (!asset) throw new Error('模型已移除或在回收站中，请重新选择模型。');
  const model = await loadObject(asset, assets, signal, warn);
  let source = model;
  let motionAsset = asset;
  try {
    if (setup.motionId && setup.motionId !== setup.modelId) {
      const motion = find(setup.motionId);
      if (!motion) {
        warn('关联动作已移除，请在组合设置中重新选择');
      } else {
        try {
          source = await loadObject(motion, assets, signal, warn);
          motionAsset = motion;
        } catch (error) {
          signal.throwIfAborted();
          warn(`动作读取失败，已显示原模型。 ${(error as Error).message}`);
        }
      }
    }
    const texture = find(setup.textureId);
    const ramp = setup.rampId ? find(setup.rampId) : dependenciesOf(asset, assets).ramp();
    if ((setup.textureId && !texture) || (setup.rampId && !ramp)) warn('关联贴图已移除');
    const [colorMap, rampMap] = await Promise.all([loadMap(texture, warn), loadMap(ramp, warn)]);
    if (colorMap && ['.glb', '.gltf'].includes(asset.ext.toLowerCase())) colorMap.flipY = false;
    applyMaps(model, colorMap, rampMap);
    signal.throwIfAborted();
    return { model, source, motionAsset, setup };
  } catch (error) {
    if (source !== model) disposeObject(source);
    disposeObject(model);
    throw error;
  }
}
