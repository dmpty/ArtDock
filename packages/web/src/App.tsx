import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  MAJOR_CATEGORIES,
  type AppEvent,
  type AssetSummary,
  type SubcategoryRecord,
  type VirtualFolder,
} from '@artdock/shared';
import { api, subscribeAppEvents } from './api/client';
import { previewCards } from './preview/scene';
import { Sidebar, type LibraryFilter, type NavSection } from './components/Sidebar';
import { AssetGrid } from './components/AssetGrid';
import { ContextMenu } from './components/ContextMenu';
import { ImportModal } from './components/ImportModal';
import { ExportModal } from './components/ExportModal';
import { AssetPreviewModal } from './components/AssetPreviewModal';
import { CategoryManagerModal } from './components/CategoryManagerModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { TrashView } from './components/TrashView';
import { VaultView } from './components/VaultView';
import { IntegrationsView } from './components/IntegrationsView';
import { ArtboardWorkspace } from './components/ArtboardWorkspace';

function readInitialRoute(): {
  section: NavSection;
  artboardId: string | null;
  assetId: string | null;
  recording?: boolean;
} {
  if (typeof window === 'undefined') {
    return { section: 'library', artboardId: null, assetId: null };
  }
  const pathMatch = window.location.pathname.match(/^\/artboards\/([^/]+)\/?$/i);
  const pathArtboardId = pathMatch ? decodeURIComponent(pathMatch[1]) : null;

  const params = new URLSearchParams(window.location.search);
  const artboardId = pathArtboardId || params.get('artboardId') || params.get('artboard') || null;
  const assetId = params.get('assetId') || null;
  const rawSection = params.get('section') as NavSection | null;
  const validSections: NavSection[] = ['library', 'artboard', 'vault', 'integrations', 'trash'];
  let section: NavSection =
    rawSection && validSections.includes(rawSection) ? rawSection : 'library';
  if (artboardId) {
    section = 'artboard';
  }
  return { section, artboardId, assetId, recording: params.get('preview') === 'recording' };
}

export function App() {
  const initialRoute = useMemo(() => readInitialRoute(), []);
  const [section, setSection] = useState<NavSection>(initialRoute.section);
  const [filter, setFilter] = useState<LibraryFilter>({});
  const [search, setSearch] = useState('');

  const [subcategories, setSubcategories] = useState<SubcategoryRecord[]>([]);
  const [folders, setFolders] = useState<VirtualFolder[]>([]);
  const [allAssets, setAllAssets] = useState<AssetSummary[]>([]);
  const cards = useMemo(() => previewCards(allAssets), [allAssets]);
  const [filteredAssets, setFilteredAssets] = useState<AssetSummary[]>([]);
  const listRequest = useRef(0);
  const [trashedAssets, setTrashedAssets] = useState<AssetSummary[]>([]);

  // Modals & Menus
  const [showImport, setShowImport] = useState(false);
  const [showCatManager, setShowCatManager] = useState(false);
  const [deletingFolder, setDeletingFolder] = useState<VirtualFolder | null>(null);
  const [deletingFolderCascade, setDeletingFolderCascade] = useState(false);
  const [deletingFolderBusy, setDeletingFolderBusy] = useState(false);
  const [deletingFolderError, setDeletingFolderError] = useState<string | null>(null);
  const [previewAssetId, setAssetId] = useState<string | null>(initialRoute.assetId);
  const [previewRecording, setPreviewRecording] = useState(Boolean(initialRoute.recording));
  const setPreviewAssetId = useCallback((id: string | null, recording = false) => {
    setAssetId(id);
    setPreviewRecording(recording);
  }, []);
  const [exportAsset, setExportAsset] = useState<AssetSummary | null>(null);
  const [openArtboardId, setOpenArtboardId] = useState<string | null>(initialRoute.artboardId);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    asset: AssetSummary;
  } | null>(null);

  const [lastEvent, setLastEvent] = useState<AppEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const reloadMeta = useCallback(async () => {
    const [catRes, folderList, all, trashed] = await Promise.all([
      api.listCategories(false),
      api.listFolders(),
      api.listAssets({ trashed: false }),
      api.listAssets({ trashed: true }),
    ]);
    setSubcategories(catRes.subcategories);
    setFolders(folderList);
    setAllAssets(all);
    setTrashedAssets(trashed);
  }, []);

  const reloadFilteredAssets = useCallback(async () => {
    const request = ++listRequest.current;
    const list = await api.listAssets({
      majorCategory: filter.majorCategory,
      subcategoryId: filter.subcategoryId,
      folderId: filter.folderId,
      search: search.trim() || undefined,
      trashed: false,
    });
    // A slow full-library response can arrive after the user selects a 3D category.
    if (request === listRequest.current) setFilteredAssets(list);
  }, [filter.majorCategory, filter.subcategoryId, filter.folderId, search]);

  const reloadAll = useCallback(async () => {
    await Promise.all([reloadMeta(), reloadFilteredAssets()]);
  }, [reloadMeta, reloadFilteredAssets]);

  useEffect(() => {
    reloadMeta().catch(() => {});
  }, [reloadMeta]);

  useEffect(() => {
    reloadFilteredAssets().catch(() => {});
  }, [reloadFilteredAssets]);

  // Keep URL in sync: dedicated /artboards/:id path for artboards, query params for other views
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    let pathname = '/';
    if (section === 'artboard' && openArtboardId) {
      pathname = `/artboards/${encodeURIComponent(openArtboardId)}`;
    } else if (section !== 'library') {
      params.set('section', section);
    }
    if (previewAssetId) params.set('assetId', previewAssetId);
    if (previewAssetId && previewRecording) params.set('preview', 'recording');
    const qs = params.toString();
    const nextUrl = `${pathname}${qs ? `?${qs}` : ''}`;
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [section, openArtboardId, previewAssetId, previewRecording]);

  useEffect(() => {
    const onPopState = () => {
      const route = readInitialRoute();
      setSection(route.section);
      setOpenArtboardId(route.artboardId);
      setPreviewAssetId(route.assetId, route.recording);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [setPreviewAssetId]);

  // Subscribe to real-time SSE events (including AI MCP changes!)
  useEffect(() => {
    return subscribeAppEvents((ev) => {
      setLastEvent(ev);
      if (ev.type === 'asset:changed' || ev.type === 'folder:changed' || ev.type === 'category:changed') {
        reloadAll().catch(() => {});
      }
      if (ev.actor === 'mcp' && ev.summary) {
        showToast(`AI MCP：${ev.summary}`);
      }
    });
  }, [reloadAll, showToast]);

  const headerInfo = useMemo(() => {
    if (filter.folderId) {
      const f = folders.find((x) => x.id === filter.folderId);
      return {
        title: f ? `用户文件夹：${f.name}` : '用户文件夹',
        subtitle: '逻辑分组，不改动本地文件与引用；右键资产可调整所属文件夹',
      };
    }
    if (filter.subcategoryId) {
      const sub = subcategories.find((s) => s.id === filter.subcategoryId);
      const major = MAJOR_CATEGORIES.find((m) => m.id === filter.majorCategory);
      return {
        title: `${major?.name ?? ''} / ${sub?.name ?? ''}`,
        subtitle: sub?.description,
      };
    }
    if (filter.majorCategory) {
      const major = MAJOR_CATEGORIES.find((m) => m.id === filter.majorCategory);
      return {
        title: major?.name ?? '资产库',
        subtitle: major?.description,
      };
    }
    return {
      title: '全部美术资产',
      subtitle: '支持 2D / 3D / 视频 / 音频预览、虚拟文件夹多归属、血缘引用与 MCP 协作',
    };
  }, [filter, folders, subcategories]);

  const handleCreateFolder = async (name: string, color: string, parentId?: string | null) => {
    await api.createFolder({ name, color, parentId: parentId ?? null });
    await reloadMeta();
    showToast(`已新建用户文件夹「${name}」`);
  };

  const countDescendantFolders = useCallback(
    (folderId: string): number => {
      let total = 0;
      const stack = [folderId];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        for (const f of folders) {
          if (f.parentId === cur) {
            total += 1;
            stack.push(f.id);
          }
        }
      }
      return total;
    },
    [folders]
  );

  const handleRequestDeleteFolder = (folder: VirtualFolder) => {
    setDeletingFolderError(null);
    setDeletingFolderCascade(false);
    setDeletingFolder(folder);
  };

  const handleConfirmDeleteFolder = async () => {
    if (!deletingFolder) return;
    setDeletingFolderBusy(true);
    setDeletingFolderError(null);
    try {
      const target = deletingFolder;
      const res = await api.deleteFolder(target.id, { cascade: deletingFolderCascade });
      const deletedSet = new Set(res.deletedIds ?? [target.id]);
      setDeletingFolder(null);
      if (filter.folderId && deletedSet.has(filter.folderId)) setFilter({});
      await reloadAll();
      showToast(
        deletedSet.size > 1
          ? `已删除用户文件夹「${target.name}」及 ${deletedSet.size - 1} 个子文件夹`
          : `已删除用户文件夹「${target.name}」`
      );
    } catch (err) {
      setDeletingFolderError((err as Error).message || '删除失败，请重试');
    } finally {
      setDeletingFolderBusy(false);
    }
  };

  const handleMoveFolder = async (
    folderId: string,
    opts: { parentId: string | null; beforeFolderId?: string | null; afterFolderId?: string | null }
  ) => {
    try {
      const moving = folders.find((f) => f.id === folderId);
      const targetParent = opts.parentId ? folders.find((f) => f.id === opts.parentId) : null;
      await api.moveFolder(folderId, opts);
      await reloadAll();
      if (moving) {
        showToast(
          opts.beforeFolderId || opts.afterFolderId
            ? `已调整「${moving.name}」的排序`
            : targetParent
              ? `已将「${moving.name}」移入「${targetParent.name}」`
              : `已将「${moving.name}」移回顶层`
        );
      }
    } catch (err) {
      showToast(`移动失败：${(err as Error).message}`);
    }
  };

  const handleDropAssetOnFolder = async (
    assetId: string,
    targetFolderId: string,
    sourceFolderId: string | null,
    mode: 'move' | 'copy'
  ) => {
    if (sourceFolderId && sourceFolderId === targetFolderId) return;
    try {
      const asset = allAssets.find((a) => a.id === assetId);
      const target = folders.find((f) => f.id === targetFolderId);
      await api.moveAssetFolder({
        assetId,
        toFolderId: targetFolderId,
        fromFolderId: sourceFolderId,
        mode,
      });
      await reloadAll();
      if (asset && target) {
        const isMove = mode === 'move' && Boolean(sourceFolderId);
        showToast(
          isMove
            ? `已将「${asset.displayName}」移至「${target.name}」`
            : `已将「${asset.displayName}」加入「${target.name}」`
        );
      }
    } catch (err) {
      showToast(`调整归属失败：${(err as Error).message}`);
    }
  };

  const handleToggleAssetFolder = async (folderId: string, asset: AssetSummary) => {
    const inside = asset.folderIds.includes(folderId);
    if (inside) {
      await api.removeAssetsFromFolder(folderId, [asset.id]);
    } else {
      await api.addAssetsToFolder(folderId, [asset.id]);
    }
    await reloadAll();
    // Refresh context menu asset state if still open
    setContextMenu((prev) => {
      if (!prev || prev.asset.id !== asset.id) return prev;
      const nextIds = inside
        ? prev.asset.folderIds.filter((id) => id !== folderId)
        : [...prev.asset.folderIds, folderId];
      return { ...prev, asset: { ...prev.asset, folderIds: nextIds } };
    });
  };

  const handleCreateFolderAndAdd = async (folderName: string, asset: AssetSummary) => {
    const created = await api.createFolder({ name: folderName });
    await api.addAssetsToFolder(created.id, [asset.id]);
    await reloadAll();
    showToast(`已新建「${folderName}」并将「${asset.displayName}」加入其中`);
  };

  const handleTrashAsset = async (asset: AssetSummary) => {
    await api.trashAsset(asset.id);
    await reloadAll();
    showToast(`已将「${asset.displayName}」移入回收站`);
  };

  const handleDropFiles = async (files: File[]) => {
    await api.uploadAssets(files, {
      majorCategory: filter.majorCategory,
      subcategoryId: filter.subcategoryId,
      folderIds: filter.folderId ? [filter.folderId] : undefined,
    });
    await reloadAll();
    showToast(`成功导入 ${files.length} 个美术资产`);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden text-slate-100">
      <Sidebar
        section={section}
        onSelectSection={setSection}
        filter={filter}
        onSelectFilter={setFilter}
        subcategories={subcategories}
        folders={folders}
        totalAssetCount={allAssets.length}
        trashCount={trashedAssets.length}
        onCreateFolder={handleCreateFolder}
        onDeleteFolder={handleRequestDeleteFolder}
        onMoveFolder={handleMoveFolder}
        onDropAssetOnFolder={handleDropAssetOnFolder}
        onOpenCategoryManager={() => setShowCatManager(true)}
      />

      <main className="relative min-w-0 flex-1 overflow-hidden">
        {section === 'library' && (
          <AssetGrid
            title={headerInfo.title}
            subtitle={headerInfo.subtitle}
            assets={filteredAssets}
            previewCards={cards}
            subcategories={subcategories}
            folders={folders}
            activeFolderId={filter.folderId ?? null}
            search={search}
            onSearchChange={setSearch}
            onOpenImport={() => setShowImport(true)}
            onOpenFolder={(folderId) => {
              setSection('library');
              setFilter(folderId ? { folderId } : {});
            }}
            onDropFiles={handleDropFiles}
            onDropAssetOnFolder={handleDropAssetOnFolder}
            onMoveFolder={handleMoveFolder}
            onSelectAsset={(asset, recording) => setPreviewAssetId(asset.id, recording)}
            onContextMenuAsset={(e, asset) =>
              setContextMenu({ x: e.clientX, y: e.clientY, asset })
            }
            onExportAsset={(asset) => setExportAsset(asset)}
            onTrashAsset={handleTrashAsset}
          />
        )}

        {section === 'artboard' && (
          <ArtboardWorkspace
            assets={allAssets}
            initialArtboardId={openArtboardId}
            lastMcpEvent={lastEvent}
            onActiveArtboardChange={(id) => setOpenArtboardId(id)}
            onInspectAsset={(id) => setPreviewAssetId(id)}
          />
        )}

        {section === 'vault' && <VaultView />}

        {section === 'integrations' && <IntegrationsView />}

        {section === 'trash' && (
          <TrashView trashedAssets={trashedAssets} onRefresh={() => reloadAll().catch(() => {})} />
        )}

        {toast && (
          <div
            key={toast}
            className="animate-toast-in pointer-events-none fixed right-6 bottom-6 z-50 flex max-w-md items-center gap-2.5 rounded-xl border border-brand-500/40 bg-slate-900/90 px-4 py-3 text-xs font-medium text-slate-100 shadow-2xl shadow-black/40 backdrop-blur-xl"
          >
            <Sparkles className="h-4 w-4 text-brand-300" />
            {toast}
          </div>
        )}
      </main>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          asset={contextMenu.asset}
          folders={folders}
          activeFolderId={filter.folderId ?? null}
          onClose={() => setContextMenu(null)}
          onPreview={(asset) => setPreviewAssetId(asset.id)}
          onToggleFolder={handleToggleAssetFolder}
          onCreateFolderAndAdd={handleCreateFolderAndAdd}
          onRemoveFromCurrentFolder={async (folderId, asset) => {
            await api.removeAssetsFromFolder(folderId, [asset.id]);
            await reloadAll();
            showToast(`已从当前文件夹移除「${asset.displayName}」（本地文件未变动）`);
          }}
          onExport={(asset) => setExportAsset(asset)}
          onTrash={handleTrashAsset}
        />
      )}

      {showImport && (
        <ImportModal
          subcategories={subcategories}
          folders={folders}
          defaultMajor={filter.majorCategory}
          defaultSubcategoryId={filter.subcategoryId}
          defaultFolderId={filter.folderId}
          onClose={() => setShowImport(false)}
          onImported={() => {
            reloadAll().catch(() => {});
            showToast('资产导入成功');
          }}
        />
      )}

      {exportAsset && (
        <ExportModal asset={exportAsset} onClose={() => setExportAsset(null)} />
      )}

      {previewAssetId && (
        <AssetPreviewModal
          key={previewAssetId}
          assetId={previewAssetId}
          previewRecording={previewRecording}
          onPreviewRecording={setPreviewRecording}
          allAssets={allAssets}
          subcategories={subcategories}
          folders={folders}
          onClose={() => setPreviewAssetId(null)}
          onSelectAsset={(id) => setPreviewAssetId(id)}
          onOpenArtboard={(artboardId) => {
            setOpenArtboardId(artboardId);
            setSection('artboard');
          }}
          onExport={(asset) => setExportAsset(asset)}
          onTrash={handleTrashAsset}
          onUpdated={() => reloadAll().catch(() => {})}
        />
      )}

      {showCatManager && (
        <CategoryManagerModal
          onClose={() => setShowCatManager(false)}
          onChanged={() => reloadAll().catch(() => {})}
        />
      )}

      {deletingFolder && (() => {
        const descCount = countDescendantFolders(deletingFolder.id);
        return (
          <ConfirmDialog
            danger
            title={`删除用户文件夹「${deletingFolder.name}」`}
            description={`确定要删除用户文件夹「${deletingFolder.name}」吗？此操作仅移除逻辑分组，绝不会删除其中的 ${deletingFolder.assetCount} 个美术资产或本地文件。`}
            checkboxLabel={
              descCount > 0
                ? `同时删除其下 ${descCount} 个子文件夹（同样不会删除任何资产与本地文件；不勾选则子文件夹自动移至顶层）`
                : undefined
            }
            checkboxChecked={deletingFolderCascade}
            onCheckboxChange={setDeletingFolderCascade}
            confirmLabel="确认删除"
            cancelLabel="取消"
            busy={deletingFolderBusy}
            error={deletingFolderError}
            onConfirm={handleConfirmDeleteFolder}
            onCancel={() => setDeletingFolder(null)}
          />
        );
      })()}
    </div>
  );
}
