import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAJOR_CATEGORIES } from '@artdock/shared';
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

export function createArtDockMcpServer(services: ServiceContainer): McpServer {
  const server = new McpServer({
    name: 'artdock',
    version: '0.1.0',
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
    'import_local_asset',
    '将本地磁盘文件导入 ArtDock 资产库。支持托管复制（managed，默认）或外部路径引用（linked，不复制）。可同时设置显示名、分类、标签、来源、版权、上游源资产和虚拟文件夹。',
    {
      sourcePath: z.string().min(1).describe('本地文件绝对路径'),
      storageMode: StorageModeSchema.optional().default('managed'),
      displayName: z.string().optional().describe('应用内显示名（不修改本地文件名）'),
      majorCategory: MajorCategorySchema.optional(),
      subcategoryId: z.string().optional(),
      tags: z.array(z.string()).optional(),
      provenance: z
        .object({
          sourceType: SourceTypeSchema.optional(),
          prompt: z.string().optional(),
          negativePrompt: z.string().optional(),
          model: z.string().optional(),
          seed: z.string().optional(),
          sourceUrl: z.string().optional(),
          notes: z.string().optional(),
        })
        .optional(),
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
      sourceAssetIds: z.array(z.string()).optional().describe('生成此资产时引用的上游资产 ID 列表'),
      folderIds: z.array(z.string()).optional().describe('初始加入的虚拟文件夹 ID 列表'),
    },
    async (args) => {
      try {
        return okJson(services.assets.importFromLocalPath({ ...args, actor: 'mcp' }));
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
    'update_asset_metadata',
    '仅更新应用内逻辑属性（显示名、分类、标签、来源、版权、自定义字段、上游源资产），绝不修改本地文件名或物理文件',
    {
      assetId: z.string().min(1),
      displayName: z.string().optional(),
      majorCategory: MajorCategorySchema.optional(),
      subcategoryId: z.string().optional(),
      tags: z.array(z.string()).optional(),
      provenance: z
        .object({
          sourceType: SourceTypeSchema.optional(),
          prompt: z.string().optional(),
          negativePrompt: z.string().optional(),
          model: z.string().optional(),
          seed: z.string().optional(),
          sourceUrl: z.string().optional(),
          notes: z.string().optional(),
        })
        .optional(),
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
    'list_artboards',
    '列出画板方案（可按 projectId 筛选）',
    {
      projectId: z.string().optional(),
    },
    async ({ projectId }) => {
      try {
        return okJson(services.artboards.listArtboards(projectId));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'get_artboard',
    '读取画板完整信息（含尺寸、背景色与全部图层列表）',
    {
      artboardId: z.string().min(1),
    },
    async ({ artboardId }) => {
      try {
        const ab = services.artboards.getArtboard(artboardId);
        if (!ab) return errText(`画板不存在: ${artboardId}`);
        return okJson(ab);
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'create_artboard',
    '新建一个交互画板用于 UI 设计或美术方案演示（创建后浏览器端实时可见）',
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
        return okJson(services.artboards.createArtboard({ ...args, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'update_artboard_settings',
    '修改画板名称、所属项目、尺寸、背景色或说明',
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
        return okJson(services.artboards.updateArtboard(artboardId, { ...patch, actor: 'mcp' }));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'add_artboard_layers',
    '向画板批量添加图层（可引用资产库 assetId 摆放美术资源，或添加文字/形状/设计批注），浏览器端会实时刷新并高亮展示供用户确认效果',
    {
      artboardId: z.string().min(1),
      layers: z.array(ArtboardLayerInputSchema).min(1),
      summary: z.string().optional().describe('本次演示操作的说明文字，会实时提示给用户'),
    },
    async ({ artboardId, layers, summary }) => {
      try {
        return okJson(services.artboards.addLayers(artboardId, layers, 'mcp', summary));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'update_artboard_layers',
    '批量修改画板中已有图层的位置、尺寸、层级、透明度、旋转或文本样式，浏览器实时更新',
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
        return okJson(services.artboards.updateLayers(artboardId, updates, 'mcp', summary));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'remove_artboard_layers',
    '从画板中移除指定图层',
    {
      artboardId: z.string().min(1),
      layerIds: z.array(z.string().min(1)).min(1),
      summary: z.string().optional(),
    },
    async ({ artboardId, layerIds, summary }) => {
      try {
        return okJson(services.artboards.removeLayers(artboardId, layerIds, 'mcp', summary));
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'replace_artboard_layers',
    '用全新的图层列表整体替换画板内容（适合 AI 一次性排版整页 UI 方案并推送预览）',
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
        return okJson(updated);
      } catch (err) {
        return errText(err);
      }
    }
  );

  server.tool(
    'save_artboard_snapshot',
    '为画板保存一个命名的历史方案快照，方便对比与回退',
    {
      artboardId: z.string().min(1),
      label: z.string().min(1).describe('方案快照名称，例如「方案A-扁平风主界面」'),
    },
    async ({ artboardId, label }) => {
      try {
        return okJson(services.artboards.createSnapshot(artboardId, label, 'mcp'));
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
    '将画板恢复到指定的历史方案快照',
    {
      artboardId: z.string().min(1),
      snapshotId: z.string().min(1),
    },
    async ({ artboardId, snapshotId }) => {
      try {
        return okJson(services.artboards.restoreSnapshot(artboardId, snapshotId, 'mcp'));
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
