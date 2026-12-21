import type { MajorCategory } from './taxonomy.js';

export type StorageMode = 'managed' | 'linked';

export type SourceType =
  | 'original'
  | 'ai_prompt'
  | 'derived_asset'
  | 'external_link'
  | 'purchased'
  | 'other';

export interface SubcategoryRecord {
  id: string;
  majorCategory: MajorCategory;
  name: string;
  description: string;
  isBuiltin: boolean;
  isHidden: boolean;
  sortOrder: number;
  assetCount?: number;
}

export type AssetReviewStatus =
  | 'candidate'
  | 'concept'
  | 'test'
  | 'selected'
  | 'rejected'
  | 'approved'
  | 'archived';

export interface AssetReferenceInput {
  assetId: string;
  relationNote?: string;
}

export interface AssetProvenance {
  sourceType: SourceType;
  project?: string;
  usage?: string;
  tool?: string;
  generatedAt?: string;
  prompt?: string;
  negativePrompt?: string;
  model?: string;
  seed?: string;
  version?: string;
  reviewStatus?: AssetReviewStatus;
  mediaParams?: Record<string, string | number | boolean>;
  sourceUrl?: string;
  notes?: string;
}

export interface AssetCopyright {
  license?: string;
  author?: string;
  sourceOrg?: string;
  commercialUse?: boolean;
  attributionRequired?: boolean;
  expiresAt?: string;
  notes?: string;
}

export interface AssetSummary {
  id: string;
  displayName: string;
  originalFilename: string;
  ext: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  storageMode: StorageMode;
  filePath: string;
  majorCategory: MajorCategory;
  subcategoryId: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  tags: string[];
  provenance: AssetProvenance;
  copyright: AssetCopyright;
  extra: Record<string, unknown>;
  folderIds: string[];
  upstreamIds: string[];
  downstreamCount: number;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
  fileExists?: boolean;
}

export interface AssetBriefRef {
  id: string;
  displayName: string;
  majorCategory: MajorCategory;
  subcategoryId: string;
  ext: string;
  relationNote?: string;
}

export interface ArtboardBriefRef {
  id: string;
  name: string;
  projectId: string | null;
}

export interface AssetDetail extends AssetSummary {
  upstreamAssets: AssetBriefRef[];
  downstreamAssets: AssetBriefRef[];
  artboardRefs: ArtboardBriefRef[];
  deduplicated?: boolean;
}

export interface VirtualFolder {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  description: string;
  sortOrder: number;
  assetCount: number;
  directAssetCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ArtboardProject {
  id: string;
  name: string;
  parentId: string | null;
  description: string;
  artboardCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ArtboardLayerType = 'asset' | 'text' | 'shape' | 'note';

export interface ArtboardLayer {
  id: string;
  type: ArtboardLayerType;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
  visible: boolean;
  locked: boolean;
  // Asset layer
  assetId?: string;
  fit?: 'contain' | 'cover' | 'fill';
  borderRadius?: number;
  // Text / Note layer
  text?: string;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: 'left' | 'center' | 'right';
  color?: string;
  // Shape / Note / Card styling
  shapeKind?: 'rect' | 'ellipse' | 'line';
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  metadata?: Record<string, unknown>;
}

export interface ArtboardRecord {
  id: string;
  projectId: string | null;
  name: string;
  description: string;
  width: number;
  height: number;
  backgroundColor: string;
  layers: ArtboardLayer[];
  createdAt: string;
  updatedAt: string;
}

export interface ArtboardSnapshot {
  id: string;
  artboardId: string;
  label: string;
  width: number;
  height: number;
  backgroundColor: string;
  layers: ArtboardLayer[];
  createdAt: string;
}

export interface CredentialSummary {
  id: string;
  key: string;
  groupName: string;
  description: string;
  mcpVisible: boolean;
  maskedValue: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppEvent {
  type:
    | 'asset:changed'
    | 'folder:changed'
    | 'category:changed'
    | 'artboard:updated'
    | 'artboard:created'
    | 'artboard:deleted'
    | 'project:changed'
    | 'credential:changed';
  actor: 'user' | 'mcp';
  targetId?: string;
  highlightLayerIds?: string[];
  summary?: string;
  timestamp: string;
}

export type IntegrationTarget = 'antigravity' | 'codex';
export type McpTransportMode = 'stdio' | 'http';

export interface IntegrationInstallOptions {
  installRules?: boolean;
  installHooks?: boolean;
}

export interface ClientIntegrationStatus {
  target: IntegrationTarget;
  label: string;
  detected: boolean;
  mcpInstalled: boolean;
  mcpTransport: McpTransportMode | null;
  skillInstalled: boolean;
  installedSkillVersion: string | null;
  latestSkillVersion: string;
  skillOutdated: boolean;
  globalRuleInstalled: boolean;
  globalRuleVersion: string | null;
  globalRuleOutdated: boolean;
  globalRulePath: string;
  hookInstalled: boolean;
  hookVersion: string | null;
  hookOutdated: boolean;
  hookPath: string;
  mcpPath: string;
  skillPath: string;
  notes: string;
}

export interface IntegrationDoctorReport {
  nodeVersion: string;
  stdioScriptExists: boolean;
  stdioScriptPath: string;
  hookScriptExists: boolean;
  hookScriptPath: string;
  skillSourceExists: boolean;
  skillSourcePath: string;
  latestSkillVersion: string;
  latestRuleVersion: string;
  latestHookVersion: string;
  httpServerReachable: boolean;
  mcpHttpUrl: string;
  clients: ClientIntegrationStatus[];
}

export interface AutoIngestConfig {
  enabled: boolean;
  watchDirs: string[];
  excludePatterns: string[];
  minFileSizeBytes: number;
  stabilityThresholdMs: number;
  defaultFolderName: string;
}

export interface UnarchivedAssetCandidate {
  filePath: string;
  filename: string;
  ext: string;
  fileSize: number;
  mtime: string;
  sha256: string;
  watchDir: string;
  inferredTool?: string;
}

export interface AutoIngestRecord {
  filePath: string;
  assetId: string;
  displayName: string;
  deduplicated: boolean;
  ingestedAt: string;
}

export interface AutoIngestStatus {
  config: AutoIngestConfig;
  watchingDirs: string[];
  recommendedDirs: Array<{ path: string; label: string; exists: boolean }>;
  recentIngested: AutoIngestRecord[];
}

