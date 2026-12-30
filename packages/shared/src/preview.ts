import type { AssetSummary } from './types.js';

export const SUPPORTED_3D_EXTS: ReadonlySet<string> = new Set(['.glb', '.gltf', '.obj', '.fbx', '.stl']);
export const IMAGE_EXTS: ReadonlySet<string> = new Set([
  '.png', '.apng', '.jpg', '.jpeg', '.jfif', '.webp', '.gif', '.svg', '.bmp', '.avif', '.ico',
]);

export interface PreviewLayer {
  modelId: string;
  motionId?: string;
  clipIndex?: number;
  offsetFrames?: number;
  textureId?: string;
  rampId?: string;
}

export interface Recording {
  assetId: string;
  fps: number;
  /** One-based, inclusive. Omit the end to use the full recording. */
  startFrame: number;
  endFrame?: number;
}

export interface PreviewScene {
  version: 1;
  layers: PreviewLayer[];
  fps?: number;
  recording?: Recording;
  cover?: { assetId: string; columns?: number; frame?: number };
}

export function isPreviewModel(asset: AssetSummary) {
  return asset.majorCategory === '3d' && SUPPORTED_3D_EXTS.has(asset.ext.toLowerCase());
}

export function isMotionFile(asset: AssetSummary) {
  return isPreviewModel(asset) && ['.fbx', '.glb', '.gltf'].includes(asset.ext.toLowerCase());
}

export function validRate(fps: unknown): fps is number {
  return typeof fps === 'number' && Number.isFinite(fps) && fps > 0 && fps <= 1000;
}

const positiveFrame = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1;

// Presets can also arrive via MCP. Never interpret an ID as a URL or path.
export function validScene(input: unknown): input is PreviewScene {
  const value = input as Partial<PreviewScene> | null;
  if (value?.version !== 1 || !Array.isArray(value.layers) || !value.layers.length) return false;
  if (value.fps !== undefined && !validRate(value.fps)) return false;
  const cover = value.cover;
  if (cover !== undefined && !(cover && typeof cover.assetId === 'string' && cover.assetId &&
    positiveFrame(cover.columns ?? 1) && positiveFrame(cover.frame ?? 1) &&
    (cover.frame ?? 1) <= (cover.columns ?? 1))) return false;
  const v = value.recording;
  if (v !== undefined && !(v && typeof v.assetId === 'string' && v.assetId && validRate(v.fps)
    && positiveFrame(v.startFrame)
    && (v.endFrame === undefined || (positiveFrame(v.endFrame) && v.endFrame >= v.startFrame)))) return false;
  return value.layers.every((layer) =>
    layer && typeof layer.modelId === 'string' && layer.modelId &&
    [layer.motionId, layer.textureId, layer.rampId].every((id) => id === undefined || (typeof id === 'string' && id.length > 0)) &&
    [layer.clipIndex, layer.offsetFrames].every((n) => n === undefined || (Number.isSafeInteger(n) && n >= 0))
  );
}

export function isPreviewTexture(asset: AssetSummary) {
  return asset.majorCategory === '2d' && /\.(png|jpe?g|webp|tga|bmp|avif|gif)$/i.test(asset.ext);
}

/** Structural validation is shared by the settings panel, REST and MCP. Rig checks require decoded tracks. */
export function previewIssue(
  scene: PreviewScene,
  ownerId: string,
  lookup: (id: string) => AssetSummary | null | undefined,
  chapter = false
): string | undefined {
  if (chapter) {
    if (scene.recording?.assetId !== ownerId) return '录像分段必须引用当前录像。';
  } else if (!scene.layers.some((l) => l.modelId === ownerId || l.motionId === ownerId)) {
    return '请在至少一层中保留当前资产作为模型或动作。';
  }
  function check(id: string, label: string, accept: (a: AssetSummary) => boolean) {
    const asset = lookup(id);
    if (!asset || asset.isTrashed || asset.fileExists === false) return `${label}已移除或文件缺失，请重新选择。`;
    if (!accept(asset)) return `「${asset.originalFilename}」无法用作${label}。`;
  }
  for (const [i, layer] of scene.layers.entries()) {
    const issue = check(layer.modelId, '模型', isPreviewModel)
      || (layer.motionId && check(layer.motionId, '动作', isMotionFile))
      || (layer.textureId && check(layer.textureId, '颜色贴图', isPreviewTexture))
      || (layer.rampId && check(layer.rampId, '明暗带', isPreviewTexture));
    if (issue) return `第 ${i + 1} 层的${issue}`;
  }
  if (scene.cover) {
    const issue = check(scene.cover.assetId, '预览封面', (a) => a.majorCategory === '2d' && IMAGE_EXTS.has(a.ext.toLowerCase()));
    if (issue) return issue;
  }
  if (scene.recording) return check(scene.recording.assetId, '实机录像', (a) => a.majorCategory === 'video');
}
