import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAJOR_CATEGORIES, type PreviewScene } from '@artdock/shared';
import type { ServiceContainer } from '../services/container.js';

const MajorCategorySchema = z.enum(['2d', '3d', 'video', 'audio']);
const StorageModeSchema = z.enum(['managed', 'linked']);
const SourceTypeSchema = z.enum([
  'original',
  'ai_prompt',
  'derived_asset',
  'external_link',
  'purchased',
  'other',
]);
const ReviewStatusSchema = z.enum([
  'candidate',
  'concept',
  'test',
  'selected',
  'rejected',
  'approved',
  'archived',
]);

const ProvenanceInputSchema = z.object({
  sourceType: SourceTypeSchema.optional(),
  project: z.string().optional().describe('所属项目名称（如 Project001）'),
  usage: z.string().optional().describe('业务用途（如 关卡地表纹理、战斗技能图标）'),
  tool: z.string().optional().describe('生成工具（如 Codex ImageGen / Antigravity image-generator / Seedream API）'),
  generatedAt: z.string().optional().describe('生成时间 ISO8601'),
  prompt: z.string().optional().describe('完整正向提示词'),
  negativePrompt: z.string().optional().describe('负向提示词'),
  model: z.string().optional().describe('生成模型（未知请留空，严禁编造）'),
  seed: z.string().optional().describe('生成 Seed（未知请留空，严禁编造）'),
  version: z.string().optional().describe('版本号（如 v1、v2）'),
  reviewStatus: ReviewStatusSchema.optional().describe('选用状态：candidate/concept/test/selected/rejected/approved/archived'),
  mediaParams: z
    .record(z.union([z.string(), z.number(), z.boolean()]))
    .optional()
    .describe('补充媒体参数（如 seamless、aspectRatio、fps、sampleRate）'),
  sourceUrl: z.string().optional(),
  notes: z.string().optional(),
});

const SourceReferenceInputSchema = z.object({
  assetId: z.string().min(1).describe('上游源资产 ID'),
  relationNote: z.string().optional().describe('引用说明，如 风格转换 / 二次精修 / 图生图垫图'),
});

const ArtboardLayerInputSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['asset', 'text', 'shape', 'note']).default('asset'),
  name: z.string().optional(),
  x: z.number().default(100),
  y: z.number().default(100),
  width: z.number().default(240),
  height: z.number().default(180),
  rotation: z.number().optional(),
  opacity: z.number().min(0).max(1).optional(),
  zIndex: z.number().optional(),
  visible: z.boolean().optional(),
  locked: z.boolean().optional(),
  assetId: z.string().optional(),
  fit: z.enum(['contain', 'cover', 'fill']).optional(),
  borderRadius: z.number().optional(),
  text: z.string().optional(),
  fontSize: z.number().optional(),
  fontWeight: z.string().optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
  color: z.string().optional(),
  shapeKind: z.enum(['rect', 'ellipse', 'line']).optional(),
  backgroundColor: z.string().optional(),
  borderColor: z.string().optional(),
  borderWidth: z.number().optional(),
  metadata: z.record(z.unknown()).optional(),
});

function okJson(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errText(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `错误: ${message}` }],
  };
}

function webOrigin(services: ServiceContainer): string {
  const host = services.config.host === '0.0.0.0' ? '127.0.0.1' : services.config.host;
  return `http://${host}:${services.config.port}`;
}

function buildArtboardWebUrl(services: ServiceContainer, artboardId: string): string {
  return `${webOrigin(services)}/artboards/${encodeURIComponent(artboardId)}`;
}

export function createArtDockMcpServer(services: ServiceContainer): McpServer {
  const server = new McpServer({
    name: 'artdock',
    version: '0.2.0',
  });

  // ===================== 1. Categories =====================

  server.tool(
    'list_categories',
    '列出 ArtDock 的四大资产分类（2D/3D/视频/音频）及所有细分小类（含各小类当前资产数量）',
    {
      includeHidden: z.boolean().optional().describe('是否包含已隐藏的小类'),
    },
    async ({ includeHidden }) => {
      try {
        return okJson({
          majors: MAJOR_CATEGORIES,
          subcategories: services.categories.listSubcategories(Boolean(includeHidden)),
        });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'create_subcategory',
    '在指定大类（2d/3d/video/audio）下创建自定义资产小类',
    {
      majorCategory: MajorCategorySchema,
      name: z.string().min(1),
      description: z.string().optional(),
      sortOrder: z.number().optional(),
    },
    async (args) => {
      try {
        return okJson(services.categories.createSubcategory({ ...args, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  // ===================== 2. Local File Management =====================

  server.tool(
    'check_asset_exists',
    '按本地文件路径或 SHA-256 预检资产是否已入库 ArtDock（用于入库前去重检查）',
    {
      sourcePath: z.string().optional().describe('本地文件绝对路径'),
      sha256: z.string().optional().describe('文件 SHA-256 哈希'),
      includeTrashed: z.boolean().optional().default(false).describe('是否包含回收站中的资产'),
    },
    async (args) => {
      try {
        return okJson(services.assets.checkAssetExists(args));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'import_local_asset',
    '将本地磁盘文件导入 ArtDock 资产库。默认以 managed 模式托管复制并按 SHA-256 自动去重（重复导入同一文件会复用原资产并增量合并文件夹/标签/血缘，不产生重复副本）。支持记录完整生成参数、项目、用途、版本状态与血缘引用。无法获取的参数请留空，禁止编造。',
    {
      sourcePath: z.string().min(1).describe('本地文件绝对路径'),
      storageMode: StorageModeSchema.optional().default('managed'),
      displayName: z.string().optional().describe('应用内显示名（不修改本地文件名）'),
      majorCategory: MajorCategorySchema.optional(),
      subcategoryId: z.string().optional(),
      tags: z.array(z.string()).optional(),
      provenance: ProvenanceInputSchema.optional(),
      copyright: z
        .object({
          license: z.string().optional(),
          author: z.string().optional(),
          sourceOrg: z.string().optional(),
          commercialUse: z.boolean().optional(),
          attributionRequired: z.boolean().optional(),
          expiresAt: z.string().optional(),
          notes: z.string().optional(),
        })
        .optional(),
      extra: z.record(z.unknown()).optional().describe('额外扩展元数据'),
      sourceAssetIds: z.array(z.string()).optional().describe('生成此资产时引用的上游资产 ID 列表'),
      sourceReferences: z
        .array(SourceReferenceInputSchema)
        .optional()
        .describe('带关系说明的上游参考资产列表（优先于 sourceAssetIds）'),
      folderIds: z.array(z.string()).optional().describe('初始加入的虚拟文件夹 ID 列表'),
      allowDuplicate: z
        .boolean()
        .optional()
        .default(false)
        .describe('是否跳过 SHA-256 去重并强制创建副本（默认 false，推荐保持去重）'),
    },
    async (args) => {
      try {
        return okJson(
          services.assets.importFromLocalPath({
            ...args,
            deduplicate: !args.allowDuplicate,
            actor: 'mcp',
          })
        );
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'scan_unarchived_assets',
    '扫描已配置的白名单目录（或指定的本地目录），按 SHA-256 找出尚未入库 ArtDock 的美术资产文件清单，用于漏入库检测与补录',
    {
      dirs: z
        .array(z.string().min(1))
        .optional()
        .describe('可选：显式指定要扫描的目录；省略时仅扫描用户已配置的白名单目录'),
    },
    async ({ dirs }) => {
      try {
        const candidates = services.autoIngest.scanUnarchived(dirs);
        return okJson({
          count: candidates.length,
          configuredWatchDirs: services.autoIngest.getConfig().watchDirs,
          candidates,
        });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'export_asset_to_local',
    '将资产文件另存为/导出到本地指定文件路径或目录',
    {
      assetId: z.string().min(1),
      destinationPath: z.string().min(1).describe('目标文件绝对路径或目标目录路径'),
      useDisplayName: z.boolean().optional().default(false).describe('导出到目录时是否使用应用内显示名作为文件名'),
    },
    async ({ assetId, destinationPath, useDisplayName }) => {
      try {
        return okJson(services.assets.exportToLocalPath(assetId, destinationPath, useDisplayName));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'trash_asset',
    '将资产移入回收站（软删除，托管文件会移至回收站目录，可还原）',
    {
      assetId: z.string().min(1),
    },
    async ({ assetId }) => {
      try {
        return okJson(services.assets.trashAsset(assetId, 'mcp'));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'restore_asset',
    '从回收站还原已软删除的资产',
    {
      assetId: z.string().min(1),
    },
    async ({ assetId }) => {
      try {
        return okJson(services.assets.restoreAsset(assetId, 'mcp'));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'permanently_delete_asset',
    '彻底删除资产（不可恢复；托管模式下同时删除托管副本文件）',
    {
      assetId: z.string().min(1),
    },
    async ({ assetId }) => {
      try {
        services.assets.permanentlyDeleteAsset(assetId, 'mcp');
        return okJson({ ok: true, deletedAssetId: assetId });
      } catch (err) {
        return errText(err);
      }
    }
  );

  // ===================== 3. Logical Asset Metadata & Lineage =====================

  server.tool(
    'list_assets',
    '按大类、小类、虚拟文件夹、关键词、标签或回收站状态检索美术资产',
    {
      majorCategory: MajorCategorySchema.optional(),
      subcategoryId: z.string().optional(),
      folderId: z.string().optional(),
      search: z.string().optional(),
      tag: z.string().optional(),
      trashed: z.boolean().optional().default(false),
    },
    async (args) => {
      try {
        return okJson(services.assets.listAssets(args));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'get_asset_detail',
    '获取资产完整信息：基础文件信息、所属虚拟文件夹、来源（Prompt/链接等）、上游源资产、下游被引用生成的新资产、以及被哪些画板引用',
    {
      assetId: z.string().min(1),
    },
    async ({ assetId }) => {
      try {
        const detail = services.assets.getAssetDetail(assetId);
        if (!detail) return errText(`资产不存在: ${assetId}`);
        return okJson(detail);
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'configure_animation_preview',
    '为完整模型动画配置可播放的 3D 组合，支持内嵌片段、外部动作、同步层、贴图与实机录像。校验资产依赖并返回预览直达链接。仅替换当前资产的 extra.preview3d，播放效果需打开链接验证。',
    {
      assetId: z.string().min(1).describe('组合入口，须为下列模型或动作之一'),
      fps: z.number().positive().max(1000).optional().describe('3D 时间轴帧率，未知时省略'),
      layers: z.array(z.object({
        modelId: z.string().min(1).describe('带网格的 3D 模型资产 ID'),
        motionId: z.string().min(1).optional().describe('外部动作资产 ID，使用内嵌动画时省略'),
        clipIndex: z.number().int().nonnegative().optional().describe('动画片段索引，从 0 开始'),
        offsetFrames: z.number().int().nonnegative().optional().describe('相对时间轴起点的延迟帧数'),
        textureId: z.string().min(1).optional().describe('可选颜色贴图资产 ID'),
        rampId: z.string().min(1).optional().describe('可选卡通光照明暗带资产 ID'),
      }).strict()).min(1).describe('第一层为主模型，后续层按各自骨架同步播放'),
      cover: z.object({
        assetId: z.string().min(1).describe('可选的库内封面图片或横向分帧图 ID'),
        columns: z.number().int().positive().optional().describe('等宽横向帧数，单图省略'),
        frame: z.number().int().positive().optional().describe('默认显示第几帧，从 1 开始'),
      }).strict().optional(),
      recording: z.object({
        assetId: z.string().min(1).describe('真实引擎录像资产 ID'),
        fps: z.number().positive().max(1000).describe('录制文件的帧率'),
        startFrame: z.number().int().positive().describe('起始帧，首帧为 1'),
        endFrame: z.number().int().positive().optional().describe('结束帧，包含该帧，默认至片尾'),
      }).strict().optional(),
    },
    async ({ assetId, ...config }) => {
      try {
        const preview3d: PreviewScene = { version: 1, ...config };
        services.assets.updateAssetMetadata(assetId, { extra: { preview3d }, actor: 'mcp' });
        const webUrl = `${webOrigin(services)}/?assetId=${encodeURIComponent(assetId)}`;
        return okJson({
          assetId, preview3d, webUrl,
          recordingWebUrl: preview3d.recording ? `${webUrl}&preview=recording` : undefined,
        });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'update_asset_metadata',
    '仅更新应用内逻辑属性（显示名、分类、标签、来源、版权、自定义字段、上游源资产），绝不修改本地文件名或物理文件',
    {
      assetId: z.string().min(1),
      displayName: z.string().optional(),
      majorCategory: MajorCategorySchema.optional(),
      subcategoryId: z.string().optional(),
      tags: z.array(z.string()).optional(),
      provenance: ProvenanceInputSchema.optional(),
      copyright: z
        .object({
          license: z.string().optional(),
          author: z.string().optional(),
          sourceOrg: z.string().optional(),
          commercialUse: z.boolean().optional(),
          attributionRequired: z.boolean().optional(),
          expiresAt: z.string().optional(),
          notes: z.string().optional(),
        })
        .optional(),
      extra: z.record(z.unknown()).optional(),
      sourceAssetIds: z.array(z.string()).optional().describe('覆盖设置上游源资产 ID 列表'),
    },
    async ({ assetId, ...patch }) => {
      try {
        return okJson(services.assets.updateAssetMetadata(assetId, { ...patch, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'add_asset_reference',
    '建立资产血缘引用：声明 derivedAssetId 是引用/基于 sourceAssetId 生成的',
    {
      sourceAssetId: z.string().min(1).describe('被用作来源的上游资产 ID'),
      derivedAssetId: z.string().min(1).describe('生成出来的下游新资产 ID'),
      relationNote: z.string().optional().describe('引用说明，如垫图/图生图/重绘/衍生变体'),
    },
    async ({ sourceAssetId, derivedAssetId, relationNote }) => {
      try {
        return okJson(
          services.assets.addAssetReference(sourceAssetId, derivedAssetId, relationNote ?? '', 'mcp')
        );
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'remove_asset_reference',
    '移除两个资产之间的血缘引用关系',
    {
      sourceAssetId: z.string().min(1),
      derivedAssetId: z.string().min(1),
    },
    async ({ sourceAssetId, derivedAssetId }) => {
      try {
        return okJson(services.assets.removeAssetReference(sourceAssetId, derivedAssetId, 'mcp'));
      } catch (err) {
        return errText(err);
      }
    }
  );

  // ===================== 4. Virtual Folders (Non-destructive) =====================

  server.tool(
    'list_virtual_folders',
    '列出所有自定义虚拟文件夹及其资产数量（虚拟文件夹不操作本地文件）',
    {},
    async () => {
      try {
        return okJson(services.folders.listFolders());
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'create_virtual_folder',
    '创建自定义虚拟文件夹（支持多级父子关系，绝不改动本地文件）',
    {
      name: z.string().min(1),
      parentId: z.string().nullable().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
    },
    async (args) => {
      try {
        return okJson(services.folders.createFolder({ ...args, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'ensure_virtual_folder_path',
    '按层级路径幂等复用或创建虚拟文件夹（如 ["Project001","地形纹理","草地"] 或 "Project001/地形纹理/草地"），优先复用同名已有目录避免重复创建',
    {
      path: z
        .union([z.string().min(1), z.array(z.string().min(1)).min(1)])
        .describe('文件夹路径字符串或逐级目录名数组'),
      color: z.string().optional().describe('末级文件夹新建时的颜色'),
      description: z.string().optional().describe('末级文件夹新建时的说明'),
    },
    async (args) => {
      try {
        return okJson(services.folders.ensureFolderPath({ ...args, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'update_virtual_folder',
    '重命名或调整自定义虚拟文件夹属性',
    {
      folderId: z.string().min(1),
      name: z.string().optional(),
      parentId: z.string().nullable().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
    },
    async ({ folderId, ...patch }) => {
      try {
        return okJson(services.folders.updateFolder(folderId, { ...patch, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'delete_virtual_folder',
    '删除虚拟文件夹（仅删除虚拟分组，不影响其中的资产与本地文件）',
    {
      folderId: z.string().min(1),
    },
    async ({ folderId }) => {
      try {
        services.folders.deleteFolder(folderId, 'mcp');
        return okJson({ ok: true, deletedFolderId: folderId });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'add_assets_to_folder',
    '将一个或多个资产添加到指定虚拟文件夹（同一资产可同时加入多个文件夹，不操作本地文件）',
    {
      folderId: z.string().min(1),
      assetIds: z.array(z.string().min(1)).min(1),
    },
    async ({ folderId, assetIds }) => {
      try {
        return okJson(services.folders.addAssetsToFolder(folderId, assetIds, 'mcp'));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'remove_assets_from_folder',
    '从指定虚拟文件夹移除资产归属（不删除资产与本地文件）',
    {
      folderId: z.string().min(1),
      assetIds: z.array(z.string().min(1)).min(1),
    },
    async ({ folderId, assetIds }) => {
      try {
        return okJson(services.folders.removeAssetsFromFolder(folderId, assetIds, 'mcp'));
      } catch (err) {
        return errText(err);
      }
    }
  );

  // ===================== 5. Artboards & Projects (Live AI Demo) =====================

  server.tool(
    'list_artboard_projects',
    '列出用于按项目汇总画板的全部项目文件夹',
    {},
    async () => {
      try {
        return okJson(services.artboards.listProjects());
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'create_artboard_project',
    '创建画板项目文件夹（用于按项目汇总 UI 设计或美术展示方案）',
    {
      name: z.string().min(1),
      parentId: z.string().nullable().optional(),
      description: z.string().optional(),
    },
    async (args) => {
      try {
        return okJson(services.artboards.createProject({ ...args, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'ensure_artboard_project',
    '按项目名称幂等复用或创建画板项目文件夹，避免重复创建同名项目',
    {
      name: z.string().min(1),
      parentId: z.string().nullable().optional(),
      description: z.string().optional(),
    },
    async (args) => {
      try {
        return okJson(services.artboards.ensureProject({ ...args, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'create_candidate_showcase_artboard',
    '一键创建或更新多方案候选展示画板（4 张图自动按 2×2 网格排版），自动引用资产库 assetId、标注 A/B/C/D 与方案名称及设计说明、保存快照并返回画板直达链接 webUrl',
    {
      projectName: z.string().optional().describe('项目名称（自动复用或创建画板项目）'),
      projectId: z.string().nullable().optional().describe('可选：直接指定已有画板项目 ID'),
      artboardName: z.string().min(1).describe('画板名称，如「地面纹理候选方案」'),
      description: z.string().optional().describe('顶部副标题/整体说明'),
      items: z
        .array(
          z.object({
            assetId: z.string().min(1).describe('已入库资产 ID'),
            code: z.string().optional().describe('方案编号，默认自动分配 A/B/C/D'),
            title: z.string().optional().describe('方案名称'),
            note: z.string().optional().describe('简短设计说明'),
          })
        )
        .min(1),
      columns: z.number().int().min(1).max(4).optional().describe('网格列数（4 项默认 2，实现 2×2 布局）'),
      backgroundColor: z.string().optional(),
    },
    async (args) => {
      try {
        const res = services.artboards.createCandidateShowcaseArtboard({ ...args, actor: 'mcp' });
        return okJson({
          ...res,
          webUrl: buildArtboardWebUrl(services, res.artboard.id),
        });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'list_artboards',
    '列出画板方案（可按 projectId 筛选），每个画板均附带独立直达访问链接 webUrl',
    {
      projectId: z.string().optional(),
    },
    async ({ projectId }) => {
      try {
        const list = services.artboards.listArtboards(projectId).map((ab) => ({
          ...ab,
          webUrl: buildArtboardWebUrl(services, ab.id),
        }));
        return okJson(list);
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'get_artboard',
    '读取画板完整信息（含尺寸、背景色、全部图层列表与画板访问链接 webUrl）',
    {
      artboardId: z.string().min(1),
    },
    async ({ artboardId }) => {
      try {
        const ab = services.artboards.getArtboard(artboardId);
        if (!ab) return errText(`画板不存在: ${artboardId}`);
        return okJson({ ...ab, webUrl: buildArtboardWebUrl(services, ab.id) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'create_artboard',
    '新建一个交互画板用于 UI 设计或美术方案演示（创建后浏览器端实时可见，并返回 webUrl 访问链接）',
    {
      name: z.string().min(1),
      projectId: z.string().nullable().optional(),
      description: z.string().optional(),
      width: z.number().optional().default(1920),
      height: z.number().optional().default(1080),
      backgroundColor: z.string().optional().default('#0f172a'),
      layers: z.array(ArtboardLayerInputSchema).optional(),
    },
    async (args) => {
      try {
        const ab = services.artboards.createArtboard({ ...args, actor: 'mcp' });
        return okJson({ ...ab, webUrl: buildArtboardWebUrl(services, ab.id) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'update_artboard_settings',
    '修改画板名称、所属项目、尺寸、背景色或说明，并返回独立访问链接 webUrl',
    {
      artboardId: z.string().min(1),
      name: z.string().optional(),
      projectId: z.string().nullable().optional(),
      description: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      backgroundColor: z.string().optional(),
    },
    async ({ artboardId, ...patch }) => {
      try {
        const updated = services.artboards.updateArtboard(artboardId, { ...patch, actor: 'mcp' });
        return okJson({ ...updated, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'add_artboard_layers',
    '向画板批量添加图层（可引用资产库 assetId 摆放美术资源，或添加文字/形状/设计批注），浏览器端会实时刷新并高亮展示，并返回画板独立直达链接 webUrl（AI 完成画板演示后必须在回复中附上该链接）',
    {
      artboardId: z.string().min(1),
      layers: z.array(ArtboardLayerInputSchema).min(1),
      summary: z.string().optional().describe('本次演示操作的说明文字，会实时提示给用户'),
    },
    async ({ artboardId, layers, summary }) => {
      try {
        const res = services.artboards.addLayers(artboardId, layers, 'mcp', summary);
        return okJson({ ...res, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'update_artboard_layers',
    '批量修改画板中已有图层的位置、尺寸、层级、透明度、旋转或文本样式，浏览器实时更新并返回画板独立直达链接 webUrl（AI 完成演示后必须在回复中附上该链接）',
    {
      artboardId: z.string().min(1),
      updates: z
        .array(
          ArtboardLayerInputSchema.partial().extend({
            id: z.string().min(1),
          })
        )
        .min(1),
      summary: z.string().optional(),
    },
    async ({ artboardId, updates, summary }) => {
      try {
        const updated = services.artboards.updateLayers(artboardId, updates, 'mcp', summary);
        return okJson({ ...updated, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'remove_artboard_layers',
    '从画板中移除指定图层并返回画板独立直达链接 webUrl',
    {
      artboardId: z.string().min(1),
      layerIds: z.array(z.string().min(1)).min(1),
      summary: z.string().optional(),
    },
    async ({ artboardId, layerIds, summary }) => {
      try {
        const updated = services.artboards.removeLayers(artboardId, layerIds, 'mcp', summary);
        return okJson({ ...updated, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'replace_artboard_layers',
    '用全新的图层列表整体替换画板内容（适合 AI 一次性排版整页 UI 方案并推送预览），返回画板独立直达链接 webUrl（AI 完成画板演示后必须在回复中附上该链接）',
    {
      artboardId: z.string().min(1),
      layers: z.array(ArtboardLayerInputSchema),
      summary: z.string().optional(),
    },
    async ({ artboardId, layers, summary }) => {
      try {
        const updated = services.artboards.updateArtboard(artboardId, {
          layers,
          actor: 'mcp',
          summary: summary ?? 'AI 更新了整页画板方案',
        });
        return okJson({ ...updated, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'save_artboard_snapshot',
    '为画板保存一个命名的历史方案快照，方便对比与回退，并返回画板独立直达链接 webUrl',
    {
      artboardId: z.string().min(1),
      label: z.string().min(1).describe('方案快照名称，例如「方案A-扁平风主界面」'),
    },
    async ({ artboardId, label }) => {
      try {
        const snap = services.artboards.createSnapshot(artboardId, label, 'mcp');
        return okJson({ ...snap, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'list_artboard_snapshots',
    '查看某个画板已保存的历史方案快照列表',
    {
      artboardId: z.string().min(1),
    },
    async ({ artboardId }) => {
      try {
        return okJson(services.artboards.listSnapshots(artboardId));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'restore_artboard_snapshot',
    '将画板恢复到指定的历史方案快照，并返回画板独立直达链接 webUrl',
    {
      artboardId: z.string().min(1),
      snapshotId: z.string().min(1),
    },
    async ({ artboardId, snapshotId }) => {
      try {
        const restored = services.artboards.restoreSnapshot(artboardId, snapshotId, 'mcp');
        return okJson({ ...restored, webUrl: buildArtboardWebUrl(services, artboardId) });
      } catch (err) {
        return errText(err);
      }
    }
  );

  // ===================== 6. Third-party Credentials Vault (Read-only KV, NO calling tools) =====================

  server.tool(
    'list_credentials',
    '列出 ArtDock 凭证库中允许 MCP 访问的第三方 API Key / 鉴权配置列表（仅返回 Key 名称、分组和说明，不返回明文值；本服务仅做凭证管理，不提供第三方 API 调用工具）',
    {},
    async () => {
      try {
        return okJson(services.credentials.listCredentialsForMcp());
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'get_credential',
    '按 Key 名称获取 ArtDock 中配置的第三方 API Key 或鉴权值（仅当该凭证允许 MCP 访问时返回；仅作为凭证管理，不提供调用工具）',
    {
      key: z.string().min(1).describe('凭证 Key 名称，例如 OPENAI_API_KEY 或 MESHY_API_KEY'),
    },
    async ({ key }) => {
      try {
        return okJson(services.credentials.getForMcp(key));
      } catch (err) {
        return errText(err);
      }
    }
  );

  return server;
}
