export const MIME_ASSET = 'application/x-artdock-asset';
export const MIME_FOLDER = 'application/x-artdock-folder';

export type ActiveDragPayload =
  | { kind: 'asset'; assetId: string; sourceFolderId: string | null }
  | { kind: 'folder'; folderId: string }
  | null;

let currentDrag: ActiveDragPayload = null;

export function setActiveDrag(payload: ActiveDragPayload): void {
  currentDrag = payload;
}

export function getActiveDrag(): ActiveDragPayload {
  return currentDrag;
}

export function isInternalDragEvent(e: React.DragEvent): boolean {
  if (currentDrag !== null) return true;
  const types = Array.from(e.dataTransfer?.types ?? []);
  return types.includes(MIME_ASSET) || types.includes(MIME_FOLDER);
}

export function readDraggedAsset(
  e: React.DragEvent
): { assetId: string; sourceFolderId: string | null } | null {
  try {
    const raw = e.dataTransfer.getData(MIME_ASSET);
    if (raw) {
      const parsed = JSON.parse(raw) as { assetId?: string; sourceFolderId?: string | null };
      if (parsed?.assetId) {
        return { assetId: parsed.assetId, sourceFolderId: parsed.sourceFolderId ?? null };
      }
    }
  } catch {
    // fallback below
  }
  if (currentDrag?.kind === 'asset') {
    return { assetId: currentDrag.assetId, sourceFolderId: currentDrag.sourceFolderId };
  }
  return null;
}

export function readDraggedFolder(e: React.DragEvent): { folderId: string } | null {
  try {
    const raw = e.dataTransfer.getData(MIME_FOLDER);
    if (raw) {
      const parsed = JSON.parse(raw) as { folderId?: string };
      if (parsed?.folderId) return { folderId: parsed.folderId };
    }
  } catch {
    // fallback below
  }
  if (currentDrag?.kind === 'folder') {
    return { folderId: currentDrag.folderId };
  }
  return null;
}
