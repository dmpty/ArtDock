import type { AssetSummary } from '@artdock/shared';

export const SUPPORTED_3D_EXTS: ReadonlySet<string> = new Set(['.glb', '.gltf', '.obj', '.fbx', '.stl']);

const IMAGE_EXTS = new Set([
  '.png', '.apng', '.jpg', '.jpeg', '.jfif', '.webp', '.gif', '.svg', '.bmp', '.avif', '.ico',
]);

// Uploads may have a generic MIME type or a platform-specific alias.
const MEDIA_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg',
  '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.opus': 'audio/ogg; codecs=opus', '.wma': 'audio/x-ms-wma',
};
const mediaSupport = new Map<string, boolean>();

// Check format support without fetching files or instantiating any 3D scenes.
export function isPreviewableFormat(asset: Pick<AssetSummary, 'majorCategory' | 'ext' | 'mimeType'>): boolean {
  const ext = asset.ext.toLowerCase();
  if (asset.majorCategory === '3d') return SUPPORTED_3D_EXTS.has(ext);
  if (asset.majorCategory === '2d') return IMAGE_EXTS.has(ext);

  const type = MEDIA_TYPES[ext] ?? asset.mimeType;
  if (!type.startsWith(`${asset.majorCategory}/`)) return false;
  const cached = mediaSupport.get(type);
  if (cached !== undefined) return cached;
  const supported = document.createElement(asset.majorCategory).canPlayType(type) !== '';
  mediaSupport.set(type, supported);
  return supported;
}
