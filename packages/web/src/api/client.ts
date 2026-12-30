import type {
  AppEvent,
  ArtboardLayer,
  ArtboardProject,
  ArtboardRecord,
  ArtboardSnapshot,
  AssetCopyright,
  AssetDetail,
  AssetProvenance,
  AssetSummary,
  AutoIngestConfig,
  AutoIngestRecord,
  AutoIngestStatus,
  CredentialSummary,
  IntegrationDoctorReport,
  IntegrationInstallOptions,
  IntegrationTarget,
  MajorCategory,
  MajorCategoryMeta,
  McpTransportMode,
  StorageMode,
  SubcategoryRecord,
  UnarchivedAssetCandidate,
  VirtualFolder,
} from '@artdock/shared';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const hasJsonBody = init?.body !== undefined && !(init.body instanceof FormData);
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function assetFileUrl(id: string, opts?: { download?: boolean; useDisplayName?: boolean }): string {
  const params = new URLSearchParams();
  if (opts?.download) params.set('download', '1');
  if (opts?.useDisplayName) params.set('useDisplayName', '1');
  const qs = params.toString();
  return `/api/assets/${encodeURIComponent(id)}/file${qs ? `?${qs}` : ''}`;
}

export const api = {
  health: () =>
    request<{
      ok: boolean;
      name: string;
      version: string;
      mcpHttpUrl: string;
      dataDir: string;
      libraryDir: string;
      trashDir: string;
    }>('/api/health'),

  // Categories
  listCategories: (includeHidden = false) =>
    request<{ majors: MajorCategoryMeta[]; subcategories: SubcategoryRecord[] }>(
      `/api/categories${includeHidden ? '?includeHidden=1' : ''}`
    ),
  createSubcategory: (body: {
    majorCategory: MajorCategory;
    name: string;
    description?: string;
    sortOrder?: number;
  }) => request<SubcategoryRecord>('/api/categories/subcategories', { method: 'POST', body: JSON.stringify(body) }),
  updateSubcategory: (
    id: string,
    body: { name?: string; description?: string; isHidden?: boolean; sortOrder?: number }
  ) =>
    request<SubcategoryRecord>(`/api/categories/subcategories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteSubcategory: (id: string) =>
    request<{ ok: boolean }>(`/api/categories/subcategories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Assets
  listAssets: (params?: {
    majorCategory?: MajorCategory;
    subcategoryId?: string;
    folderId?: string;
    search?: string;
    tag?: string;
    trashed?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.majorCategory) qs.set('majorCategory', params.majorCategory);
    if (params?.subcategoryId) qs.set('subcategoryId', params.subcategoryId);
    if (params?.folderId) qs.set('folderId', params.folderId);
    if (params?.search) qs.set('search', params.search);
    if (params?.tag) qs.set('tag', params.tag);
    if (params?.trashed) qs.set('trashed', '1');
    const query = qs.toString();
    return request<AssetSummary[]>(`/api/assets${query ? `?${query}` : ''}`);
  },
  getAssetDetail: (id: string) => request<AssetDetail>(`/api/assets/${encodeURIComponent(id)}`),
  uploadAssets: (
    files: File[],
    opts?: { majorCategory?: MajorCategory; subcategoryId?: string; folderIds?: string[]; tags?: string[] }
  ) => {
    const form = new FormData();
    if (opts?.majorCategory) form.append('majorCategory', opts.majorCategory);
    if (opts?.subcategoryId) form.append('subcategoryId', opts.subcategoryId);
    if (opts?.folderIds?.length) form.append('folderIds', opts.folderIds.join(','));
    if (opts?.tags?.length) form.append('tags', opts.tags.join(','));
    for (const f of files) {
      form.append('file', f);
    }
    return request<AssetDetail[]>('/api/assets/upload', { method: 'POST', body: form });
  },
  importLocalAssets: (body: {
    sourcePaths: string[];
    storageMode: StorageMode;
    majorCategory?: MajorCategory;
    subcategoryId?: string;
    folderIds?: string[];
    tags?: string[];
  }) => request<AssetDetail[]>('/api/assets/import-local', { method: 'POST', body: JSON.stringify(body) }),
  updateAsset: (
    id: string,
    body: {
      displayName?: string;
      majorCategory?: MajorCategory;
      subcategoryId?: string;
      tags?: string[];
      provenance?: Partial<AssetProvenance>;
      copyright?: Partial<AssetCopyright>;
      extra?: Record<string, unknown>;
      sourceAssetIds?: string[];
    }
  ) => request<AssetDetail>(`/api/assets/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addAssetReference: (derivedAssetId: string, sourceAssetId: string, relationNote = '') =>
    request<AssetDetail>(`/api/assets/${encodeURIComponent(derivedAssetId)}/references`, {
      method: 'POST',
      body: JSON.stringify({ sourceAssetId, relationNote }),
    }),
  removeAssetReference: (derivedAssetId: string, sourceAssetId: string) =>
    request<AssetDetail>(
      `/api/assets/${encodeURIComponent(derivedAssetId)}/references/${encodeURIComponent(sourceAssetId)}`,
      { method: 'DELETE' }
    ),
  exportLocalAsset: (id: string, destinationPath: string, useDisplayName: boolean) =>
    request<{ exportedPath: string; fileSize: number }>(`/api/assets/${encodeURIComponent(id)}/export-local`, {
      method: 'POST',
      body: JSON.stringify({ destinationPath, useDisplayName }),
    }),
  trashAsset: (id: string) => request<AssetSummary>(`/api/assets/${encodeURIComponent(id)}/trash`, { method: 'POST', body: '{}' }),
  restoreAsset: (id: string) =>
    request<AssetSummary>(`/api/assets/${encodeURIComponent(id)}/restore`, { method: 'POST', body: '{}' }),
  permanentlyDeleteAsset: (id: string) =>
    request<{ ok: boolean }>(`/api/assets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  emptyTrash: () => request<{ deletedCount: number }>('/api/assets/trash/empty', { method: 'POST', body: '{}' }),

  // Virtual Folders
  listFolders: () => request<VirtualFolder[]>('/api/folders'),
  createFolder: (body: { name: string; parentId?: string | null; color?: string; description?: string }) =>
    request<VirtualFolder>('/api/folders', { method: 'POST', body: JSON.stringify(body) }),
  updateFolder: (
    id: string,
    body: { name?: string; parentId?: string | null; color?: string; description?: string }
  ) => request<VirtualFolder>(`/api/folders/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  moveFolder: (
    id: string,
    body: { parentId: string | null; beforeFolderId?: string | null; afterFolderId?: string | null }
  ) => request<VirtualFolder[]>(`/api/folders/${encodeURIComponent(id)}/move`, { method: 'POST', body: JSON.stringify(body) }),
  moveAssetFolder: (body: {
    assetId: string;
    toFolderId: string;
    fromFolderId?: string | null;
    mode?: 'move' | 'copy';
  }) =>
    request<{ targetFolder: VirtualFolder; mode: 'move' | 'copy' }>('/api/folders/move-asset', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteFolder: (id: string, opts?: { cascade?: boolean }) =>
    request<{ ok: boolean; deletedIds?: string[] }>(
      `/api/folders/${encodeURIComponent(id)}${opts?.cascade ? '?cascade=1' : ''}`,
      { method: 'DELETE' }
    ),
  addAssetsToFolder: (folderId: string, assetIds: string[]) =>
    request<VirtualFolder>(`/api/folders/${encodeURIComponent(folderId)}/assets`, {
      method: 'POST',
      body: JSON.stringify({ assetIds }),
    }),
  removeAssetsFromFolder: (folderId: string, assetIds: string[]) =>
    request<VirtualFolder>(`/api/folders/${encodeURIComponent(folderId)}/assets`, {
      method: 'DELETE',
      body: JSON.stringify({ assetIds }),
    }),

  // Artboard Projects & Artboards
  listProjects: () => request<ArtboardProject[]>('/api/projects'),
  createProject: (body: { name: string; parentId?: string | null; description?: string }) =>
    request<ArtboardProject>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  updateProject: (id: string, body: { name?: string; parentId?: string | null; description?: string }) =>
    request<ArtboardProject>(`/api/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProject: (id: string) =>
    request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listArtboards: (projectId?: string) =>
    request<ArtboardRecord[]>(`/api/artboards${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}`),
  getArtboard: (id: string) => request<ArtboardRecord>(`/api/artboards/${encodeURIComponent(id)}`),
  createArtboard: (body: {
    name: string;
    projectId?: string | null;
    description?: string;
    width?: number;
    height?: number;
    backgroundColor?: string;
    layers?: Partial<ArtboardLayer>[];
  }) => request<ArtboardRecord>('/api/artboards', { method: 'POST', body: JSON.stringify(body) }),
  updateArtboard: (
    id: string,
    body: {
      name?: string;
      projectId?: string | null;
      description?: string;
      width?: number;
      height?: number;
      backgroundColor?: string;
      layers?: Partial<ArtboardLayer>[];
    }
  ) => request<ArtboardRecord>(`/api/artboards/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteArtboard: (id: string) =>
    request<{ ok: boolean }>(`/api/artboards/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listSnapshots: (artboardId: string) =>
    request<ArtboardSnapshot[]>(`/api/artboards/${encodeURIComponent(artboardId)}/snapshots`),
  createSnapshot: (artboardId: string, label: string) =>
    request<ArtboardSnapshot>(`/api/artboards/${encodeURIComponent(artboardId)}/snapshots`, {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  restoreSnapshot: (artboardId: string, snapshotId: string) =>
    request<ArtboardRecord>(
      `/api/artboards/${encodeURIComponent(artboardId)}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: 'POST', body: '{}' }
    ),
  deleteSnapshot: (artboardId: string, snapshotId: string) =>
    request<{ ok: boolean }>(
      `/api/artboards/${encodeURIComponent(artboardId)}/snapshots/${encodeURIComponent(snapshotId)}`,
      { method: 'DELETE' }
    ),

  // Credentials Vault
  listCredentials: () => request<CredentialSummary[]>('/api/credentials'),
  createCredential: (body: {
    key: string;
    value: string;
    groupName?: string;
    description?: string;
    mcpVisible?: boolean;
  }) => request<CredentialSummary>('/api/credentials', { method: 'POST', body: JSON.stringify(body) }),
  updateCredential: (
    id: string,
    body: {
      key?: string;
      value?: string;
      groupName?: string;
      description?: string;
      mcpVisible?: boolean;
    }
  ) => request<CredentialSummary>(`/api/credentials/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteCredential: (id: string) =>
    request<{ ok: boolean }>(`/api/credentials/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  revealCredential: (id: string) =>
    request<{ key: string; value: string }>(`/api/credentials/${encodeURIComponent(id)}/reveal`),

  // AI Integrations (Antigravity & Codex MCP + Skill + Rules + Hooks)
  getIntegrationStatus: () => request<IntegrationDoctorReport>('/api/integrations/status'),
  installIntegrations: (
    targets: IntegrationTarget[],
    transport: McpTransportMode,
    options?: IntegrationInstallOptions
  ) =>
    request<{ warnings: string[]; report: IntegrationDoctorReport }>('/api/integrations/install', {
      method: 'POST',
      body: JSON.stringify({
        targets,
        transport,
        installRules: options?.installRules,
        installHooks: options?.installHooks,
      }),
    }),
  uninstallIntegrations: (targets: IntegrationTarget[]) =>
    request<{ ok: boolean; report: IntegrationDoctorReport }>('/api/integrations/uninstall', {
      method: 'POST',
      body: JSON.stringify({ targets }),
    }),
  testMcpHandshake: (transport: McpTransportMode) =>
    request<{
      ok: boolean;
      transport: McpTransportMode;
      toolCount: number;
      latencyMs: number;
      error?: string;
    }>('/api/integrations/test-mcp', {
      method: 'POST',
      body: JSON.stringify({ transport }),
    }),

  // Optional Auto-Ingest Whitelist & Missed Asset Backfill
  getAutoIngestStatus: () => request<AutoIngestStatus>('/api/auto-ingest/status'),
  updateAutoIngestConfig: (patch: Partial<AutoIngestConfig>) =>
    request<AutoIngestStatus>('/api/auto-ingest/config', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  scanUnarchivedAssets: (dirs?: string[]) =>
    request<{ candidates: UnarchivedAssetCandidate[] }>('/api/auto-ingest/scan', {
      method: 'POST',
      body: JSON.stringify({ dirs }),
    }),
  ingestUnarchivedAssets: (filePaths: string[]) =>
    request<{ ingested: AutoIngestRecord[]; status: AutoIngestStatus }>('/api/auto-ingest/ingest', {
      method: 'POST',
      body: JSON.stringify({ filePaths }),
    }),
};

export function subscribeAppEvents(onEvent: (event: AppEvent) => void): () => void {
  const es = new EventSource('/api/events');
  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as AppEvent;
      if (parsed?.type) onEvent(parsed);
    } catch {
      // ignore
    }
  };
  return () => es.close();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
