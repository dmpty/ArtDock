import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  Camera,
  Check,
  Download,
  Eye,
  EyeOff,
  Film,
  Folder,
  FolderPlus,
  Grid3X3,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Music,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  ARTBOARD_PRESETS,
  type AppEvent,
  type ArtboardLayer,
  type ArtboardProject,
  type ArtboardRecord,
  type ArtboardSnapshot,
  type AssetSummary,
} from '@artdock/shared';
import { api, assetFileUrl } from '../api/client';

interface ArtboardWorkspaceProps {
  assets: AssetSummary[];
  initialArtboardId?: string | null;
  lastMcpEvent: AppEvent | null;
  onActiveArtboardChange?: (artboardId: string | null) => void;
  onInspectAsset: (assetId: string) => void;
}

export function ArtboardWorkspace({
  assets,
  initialArtboardId,
  lastMcpEvent,
  onActiveArtboardChange,
  onInspectAsset,
}: ArtboardWorkspaceProps) {
  const [projects, setProjects] = useState<ArtboardProject[]>([]);
  const [artboards, setArtboards] = useState<ArtboardRecord[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [activeArtboard, setActiveArtboard] = useState<ArtboardRecord | null>(null);
  const [snapshots, setSnapshots] = useState<ArtboardSnapshot[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<'boards' | 'assets'>('boards');
  const [assetQuery, setAssetQuery] = useState('');
  const [showGrid, setShowGrid] = useState(true);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [zoom, setZoom] = useState(0.55);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [missingBoardNotice, setMissingBoardNotice] = useState<string | null>(null);
  const [highlightIds, setHighlightIds] = useState<string[]>([]);
  const [mcpBanner, setMcpBanner] = useState<string | null>(null);

  // Create forms
  const [newProjectName, setNewProjectName] = useState('');
  const [addingProject, setAddingProject] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [newBoardPreset, setNewBoardPreset] = useState<string>(ARTBOARD_PRESETS[0].id);
  const [addingBoard, setAddingBoard] = useState(false);

  // Drag / Resize state
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    layerId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const loadAll = useCallback(
    async (preferArtboardId?: string | null) => {
      const [projs, boards] = await Promise.all([api.listProjects(), api.listArtboards()]);
      setProjects(projs);
      setArtboards(boards);
      const targetId = preferArtboardId ?? activeArtboard?.id ?? boards[0]?.id ?? null;
      if (targetId) {
        const found = boards.find((b) => b.id === targetId);
        if (found) {
          setMissingBoardNotice(null);
          setActiveArtboard(found);
          onActiveArtboardChange?.(found.id);
          const snaps = await api.listSnapshots(found.id);
          setSnapshots(snaps);
          return;
        }
        if (preferArtboardId) {
          setMissingBoardNotice(`未找到指定画板（ID: ${preferArtboardId}），可能已被删除。`);
        }
      }
      const fallback = boards[0] ?? null;
      setActiveArtboard(fallback);
      onActiveArtboardChange?.(fallback?.id ?? null);
    },
    [activeArtboard?.id, onActiveArtboardChange]
  );

  useEffect(() => {
    loadAll(initialArtboardId ?? undefined).catch(() => {});
  }, [initialArtboardId]);

  useEffect(() => {
    onActiveArtboardChange?.(activeArtboard?.id ?? null);
  }, [activeArtboard?.id, onActiveArtboardChange]);

  const handleCopyArtboardLink = async () => {
    if (!activeArtboard) return;
    const url = `${window.location.origin}/artboards/${encodeURIComponent(activeArtboard.id)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  // Live SSE sync when AI MCP creates or edits artboards!
  useEffect(() => {
    if (!lastMcpEvent) return;
    if (
      lastMcpEvent.type === 'artboard:updated' ||
      lastMcpEvent.type === 'artboard:created' ||
      lastMcpEvent.type === 'artboard:deleted' ||
      lastMcpEvent.type === 'project:changed'
    ) {
      const targetId =
        lastMcpEvent.type === 'artboard:created' || lastMcpEvent.type === 'artboard:updated'
          ? lastMcpEvent.targetId
          : undefined;
      loadAll(targetId).catch(() => {});
      setDirty(false);

      if (lastMcpEvent.actor === 'mcp') {
        if (lastMcpEvent.summary) {
          setMcpBanner(lastMcpEvent.summary);
          setTimeout(() => setMcpBanner(null), 5000);
        }
        if (lastMcpEvent.highlightLayerIds?.length) {
          setHighlightIds(lastMcpEvent.highlightLayerIds);
          setTimeout(() => setHighlightIds([]), 3600);
        }
      }
    }
  }, [lastMcpEvent]);

  const visibleBoards = useMemo(() => {
    if (selectedProjectId === 'ALL') return artboards;
    if (selectedProjectId === 'UNASSIGNED') return artboards.filter((b) => !b.projectId);
    return artboards.filter((b) => b.projectId === selectedProjectId);
  }, [artboards, selectedProjectId]);

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(
      (a) =>
        a.displayName.toLowerCase().includes(q) ||
        a.originalFilename.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [assets, assetQuery]);

  const selectedLayer = useMemo(
    () => activeArtboard?.layers.find((l) => l.id === selectedLayerId) ?? null,
    [activeArtboard, selectedLayerId]
  );

  const mutateLocalBoard = (updater: (prev: ArtboardRecord) => ArtboardRecord) => {
    setActiveArtboard((prev) => {
      if (!prev) return prev;
      setDirty(true);
      return updater(prev);
    });
  };

  const handleSaveBoard = async () => {
    if (!activeArtboard) return;
    setSaving(true);
    try {
      const updated = await api.updateArtboard(activeArtboard.id, {
        name: activeArtboard.name,
        projectId: activeArtboard.projectId,
        description: activeArtboard.description,
        width: activeArtboard.width,
        height: activeArtboard.height,
        backgroundColor: activeArtboard.backgroundColor,
        layers: activeArtboard.layers,
      });
      setActiveArtboard(updated);
      setArtboards((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    const p = await api.createProject({ name: newProjectName.trim() });
    setProjects((prev) => [...prev, p]);
    setSelectedProjectId(p.id);
    setNewProjectName('');
    setAddingProject(false);
  };

  const handleDeleteProject = async (p: ArtboardProject) => {
    if (!confirm(`确定删除项目文件夹「${p.name}」吗？（其中画板不会删除，将变为未分组）`)) return;
    await api.deleteProject(p.id);
    setSelectedProjectId('ALL');
    await loadAll();
  };

  const handleCreateBoard = async () => {
    if (!newBoardName.trim()) return;
    const preset = ARTBOARD_PRESETS.find((p) => p.id === newBoardPreset) ?? ARTBOARD_PRESETS[0];
    const projId =
      selectedProjectId !== 'ALL' && selectedProjectId !== 'UNASSIGNED' ? selectedProjectId : null;
    const created = await api.createArtboard({
      name: newBoardName.trim(),
      projectId: projId,
      width: preset.width,
      height: preset.height,
    });
    setNewBoardName('');
    setAddingBoard(false);
    await loadAll(created.id);
  };

  const handleDeleteBoard = async (board: ArtboardRecord) => {
    if (!confirm(`确定删除画板「${board.name}」吗？`)) return;
    await api.deleteArtboard(board.id);
    setActiveArtboard(null);
    await loadAll();
  };

  const addLayerToBoard = (partial: Partial<ArtboardLayer>) => {
    if (!activeArtboard) return;
    const maxZ = activeArtboard.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
    const id = crypto.randomUUID();
    const layer: ArtboardLayer = {
      id,
      type: partial.type ?? 'shape',
      name: partial.name ?? '新图层',
      x: partial.x ?? Math.round(activeArtboard.width * 0.15),
      y: partial.y ?? Math.round(activeArtboard.height * 0.15),
      width: partial.width ?? 280,
      height: partial.height ?? 200,
      rotation: 0,
      opacity: 1,
      zIndex: maxZ + 1,
      visible: true,
      locked: false,
      fit: 'contain',
      borderRadius: 0,
      ...partial,
    };
    mutateLocalBoard((b) => ({ ...b, layers: [...b.layers, layer] }));
    setSelectedLayerId(id);
  };

  const handleAddAssetLayer = (asset: AssetSummary, dropX?: number, dropY?: number) => {
    if (!activeArtboard) return;
    const w = asset.width && asset.height ? Math.min(480, Math.max(120, asset.width)) : 260;
    const h =
      asset.width && asset.height
        ? Math.max(80, Math.round((w * asset.height) / asset.width))
        : 200;
    addLayerToBoard({
      type: 'asset',
      name: asset.displayName,
      assetId: asset.id,
      x: dropX !== undefined ? Math.round(dropX - w / 2) : Math.round((activeArtboard.width - w) / 2),
      y: dropY !== undefined ? Math.round(dropY - h / 2) : Math.round((activeArtboard.height - h) / 2),
      width: w,
      height: h,
      fit: 'contain',
    });
  };

  const updateSelectedLayer = (patch: Partial<ArtboardLayer>) => {
    if (!selectedLayerId) return;
    mutateLocalBoard((b) => ({
      ...b,
      layers: b.layers.map((l) => (l.id === selectedLayerId ? { ...l, ...patch } : l)),
    }));
  };

  const removeLayer = (layerId: string) => {
    mutateLocalBoard((b) => ({
      ...b,
      layers: b.layers.filter((l) => l.id !== layerId),
    }));
    if (selectedLayerId === layerId) setSelectedLayerId(null);
  };

  const reorderLayer = (layerId: string, dir: 'up' | 'down') => {
    if (!activeArtboard) return;
    const sorted = [...activeArtboard.layers].sort((a, b) => a.zIndex - b.zIndex);
    const idx = sorted.findIndex((l) => l.id === layerId);
    if (idx < 0) return;
    const targetIdx = dir === 'up' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    [sorted[idx], sorted[targetIdx]] = [sorted[targetIdx], sorted[idx]];
    const reassigned = sorted.map((l, i) => ({ ...l, zIndex: i + 1 }));
    mutateLocalBoard((b) => ({ ...b, layers: reassigned }));
  };

  // Pointer drag / resize on canvas
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dx = (e.clientX - st.startClientX) / zoom;
      const dy = (e.clientY - st.startClientY) / zoom;
      const snap = (v: number) => (showGrid ? Math.round(v / 8) * 8 : Math.round(v));

      setActiveArtboard((prev) => {
        if (!prev) return prev;
        setDirty(true);
        return {
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== st.layerId) return l;
            if (st.mode === 'move') {
              return { ...l, x: snap(st.origX + dx), y: snap(st.origY + dy) };
            }
            return {
              ...l,
              width: Math.max(24, snap(st.origW + dx)),
              height: Math.max(24, snap(st.origH + dy)),
            };
          }),
        };
      });
    };
    const onUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [zoom, showGrid]);

  const handleSaveSnapshot = async () => {
    if (!activeArtboard) return;
    if (dirty) await handleSaveBoard();
    const label = prompt('请输入方案快照名称：', `方案快照 ${new Date().toLocaleTimeString()}`);
    if (!label) return;
    await api.createSnapshot(activeArtboard.id, label);
    const snaps = await api.listSnapshots(activeArtboard.id);
    setSnapshots(snaps);
  };

  const handleRestoreSnapshot = async (snap: ArtboardSnapshot) => {
    if (!activeArtboard) return;
    const restored = await api.restoreSnapshot(activeArtboard.id, snap.id);
    setActiveArtboard(restored);
    setDirty(false);
    setShowSnapshots(false);
  };

  const handleExportPng = async () => {
    if (!activeArtboard) return;
    const canvas = document.createElement('canvas');
    canvas.width = activeArtboard.width;
    canvas.height = activeArtboard.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = activeArtboard.backgroundColor || '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sorted = [...activeArtboard.layers]
      .filter((l) => l.visible)
      .sort((a, b) => a.zIndex - b.zIndex);

    for (const layer of sorted) {
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.translate(layer.x + layer.width / 2, layer.y + layer.height / 2);
      ctx.rotate((layer.rotation * Math.PI) / 180);
      ctx.translate(-layer.width / 2, -layer.height / 2);

      if (layer.type === 'asset' && layer.assetId) {
        const asset = assetMap.get(layer.assetId);
        if (asset?.majorCategory === '2d') {
          await new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              ctx.drawImage(img, 0, 0, layer.width, layer.height);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = assetFileUrl(asset.id);
          });
        } else {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(0, 0, layer.width, layer.height);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillText(asset ? `[${asset.majorCategory.toUpperCase()}] ${asset.displayName}` : layer.name, 16, 40);
        }
      } else if (layer.type === 'shape') {
        ctx.fillStyle = layer.backgroundColor || 'rgba(99, 102, 241, 0.25)';
        ctx.fillRect(0, 0, layer.width, layer.height);
        if (layer.borderWidth && layer.borderColor) {
          ctx.strokeStyle = layer.borderColor;
          ctx.lineWidth = layer.borderWidth;
          ctx.strokeRect(0, 0, layer.width, layer.height);
        }
      } else if (layer.type === 'text' || layer.type === 'note') {
        if (layer.type === 'note') {
          ctx.fillStyle = layer.backgroundColor || 'rgba(251, 191, 36, 0.18)';
          ctx.fillRect(0, 0, layer.width, layer.height);
          ctx.strokeStyle = layer.borderColor || '#f59e0b';
          ctx.lineWidth = 2;
          ctx.strokeRect(0, 0, layer.width, layer.height);
        }
        ctx.fillStyle = layer.color || (layer.type === 'note' ? '#fef3c7' : '#f8fafc');
        ctx.font = `${layer.fontWeight || '600'} ${layer.fontSize || 24}px sans-serif`;
        ctx.fillText(layer.text || layer.name, 16, (layer.fontSize || 24) + 16);
      }

      ctx.restore();
    }

    const link = document.createElement('a');
    link.download = `${activeArtboard.name}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Left Panel: Projects + Boards / Asset Library Picker */}
      <div className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-900/70">
        <div className="flex border-b border-slate-800 p-1.5">
          <button
            onClick={() => setLeftTab('boards')}
            className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
              leftTab === 'boards' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            项目与画板
          </button>
          <button
            onClick={() => setLeftTab('assets')}
            className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
              leftTab === 'assets' ? 'bg-brand-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            调用资产库
          </button>
        </div>

        {leftTab === 'boards' ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Project Folders */}
            <div className="border-b border-slate-800 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                  项目文件夹
                </span>
                <button
                  onClick={() => setAddingProject((v) => !v)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-brand-300"
                  title="新建项目文件夹"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
              </div>

              {addingProject && (
                <div className="mb-2 flex gap-1">
                  <input
                    autoFocus
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateProject();
                    }}
                    placeholder="项目名..."
                    className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  />
                  <button
                    onClick={handleCreateProject}
                    className="rounded bg-brand-600 px-2 py-1 text-xs text-white"
                  >
                    加
                  </button>
                </div>
              )}

              <div className="max-h-40 space-y-0.5 overflow-y-auto text-xs">
                <button
                  onClick={() => setSelectedProjectId('ALL')}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 ${
                    selectedProjectId === 'ALL'
                      ? 'bg-brand-500/20 text-brand-200'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span>全部画板</span>
                  <span className="text-[12px] text-slate-500">{artboards.length}</span>
                </button>
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className={`group flex items-center justify-between rounded-lg px-2 py-1.5 ${
                      selectedProjectId === p.id
                        ? 'bg-brand-500/20 text-brand-200'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <button
                      onClick={() => setSelectedProjectId(p.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="truncate">{p.name}</span>
                    </button>
                    <span className="text-[12px] text-slate-500">{p.artboardCount}</span>
                    <button
                      onClick={() => handleDeleteProject(p)}
                      className="ml-1 hidden text-slate-500 hover:text-rose-400 group-hover:block"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Artboard List */}
            <div className="flex flex-1 flex-col overflow-hidden p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                  画板方案 ({visibleBoards.length})
                </span>
                <button
                  onClick={() => setAddingBoard((v) => !v)}
                  className="flex items-center gap-1 rounded bg-brand-600/20 px-2 py-0.5 text-[13px] text-brand-300 hover:bg-brand-600/30"
                >
                  <Plus className="h-3 w-3" />
                  新建
                </button>
              </div>

              {addingBoard && (
                <div className="mb-2 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                  <input
                    autoFocus
                    type="text"
                    value={newBoardName}
                    onChange={(e) => setNewBoardName(e.target.value)}
                    placeholder="画板方案名称..."
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                  />
                  <select
                    value={newBoardPreset}
                    onChange={(e) => setNewBoardPreset(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[13px] text-slate-200"
                  >
                    {ARTBOARD_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleCreateBoard}
                    className="w-full rounded bg-brand-600 py-1 text-xs font-medium text-white hover:bg-brand-500"
                  >
                    创建画板
                  </button>
                </div>
              )}

              <div className="flex-1 space-y-1 overflow-y-auto">
                {visibleBoards.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    暂无画板，点击上方「新建」或让 AI 通过 MCP 创建
                  </div>
                ) : (
                  visibleBoards.map((board) => {
                    const active = activeArtboard?.id === board.id;
                    return (
                      <div
                        key={board.id}
                        className={`group flex items-center justify-between rounded-xl border px-2.5 py-2 text-xs transition ${
                          active
                            ? 'border-brand-500/70 bg-brand-500/15 text-white'
                            : 'border-transparent bg-slate-950/50 text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <button
                          onClick={async () => {
                            setActiveArtboard(board);
                            setSelectedLayerId(null);
                            setDirty(false);
                            setSnapshots(await api.listSnapshots(board.id));
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-medium">{board.name}</div>
                          <div className="mt-0.5 text-[12px] text-slate-500">
                            {board.width}×{board.height} · {board.layers.length} 图层
                          </div>
                        </button>
                        <button
                          onClick={() => handleDeleteBoard(board)}
                          className="hidden p-1 text-slate-500 hover:text-rose-400 group-hover:block"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Asset Picker to drag or click onto canvas */
          <div className="flex flex-1 flex-col overflow-hidden p-3">
            <input
              type="text"
              value={assetQuery}
              onChange={(e) => setAssetQuery(e.target.value)}
              placeholder="搜索资产并拖拽/点击上画板..."
              className="mb-2.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
            />
            <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-0.5">
              {filteredAssets.map((a) => (
                <div
                  key={a.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('artdock/asset-id', a.id)}
                  onClick={() => handleAddAssetLayer(a)}
                  className="flex cursor-grab flex-col overflow-hidden rounded-lg border border-slate-800 bg-slate-950 transition hover:border-brand-500"
                  title="点击或拖拽到画板中"
                >
                  <div className="flex aspect-square items-center justify-center bg-slate-900/80 p-1">
                    {a.majorCategory === '2d' ? (
                      <img
                        src={assetFileUrl(a.id)}
                        alt={a.displayName}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : a.majorCategory === '3d' ? (
                      <Box className="h-6 w-6 text-brand-400" />
                    ) : a.majorCategory === 'video' ? (
                      <Film className="h-6 w-6 text-sky-400" />
                    ) : (
                      <Music className="h-6 w-6 text-emerald-400" />
                    )}
                  </div>
                  <div className="truncate px-1.5 py-1 text-[12px] text-slate-300">{a.displayName}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Center: Canvas Toolbar & Interactive Stage */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-slate-950">
        {activeArtboard ? (
          <>
            {/* Top Canvas Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/80 px-4 py-2.5 backdrop-blur [&_button]:shrink-0 [&_button]:whitespace-nowrap">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={activeArtboard.name}
                  onChange={(e) => mutateLocalBoard((b) => ({ ...b, name: e.target.value }))}
                  className="w-44 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-slate-100 hover:border-slate-700 focus:border-brand-500 focus:bg-slate-950 focus:outline-none"
                />
                <select
                  value={activeArtboard.projectId ?? ''}
                  onChange={(e) =>
                    mutateLocalBoard((b) => ({ ...b, projectId: e.target.value || null }))
                  }
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300"
                >
                  <option value="">未归属项目</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      项目：{p.name}
                    </option>
                  ))}
                </select>
                <span className="rounded bg-slate-800 px-2 py-1 font-mono text-[13px] text-slate-400">
                  {activeArtboard.width}×{activeArtboard.height}
                </span>
                <input
                  type="color"
                  value={activeArtboard.backgroundColor}
                  onChange={(e) =>
                    mutateLocalBoard((b) => ({ ...b, backgroundColor: e.target.value }))
                  }
                  title="画板背景色"
                  className="h-6 w-7 cursor-pointer rounded border border-slate-700 bg-transparent"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() =>
                    addLayerToBoard({
                      type: 'text',
                      name: '标题文字',
                      text: '双击右侧属性修改文字',
                      fontSize: 36,
                      fontWeight: '700',
                      color: '#f8fafc',
                      width: 360,
                      height: 70,
                    })
                  }
                  className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Type className="h-3.5 w-3.5" />
                  文字
                </button>
                <button
                  onClick={() =>
                    addLayerToBoard({
                      type: 'shape',
                      name: 'UI 面板底框',
                      shapeKind: 'rect',
                      backgroundColor: 'rgba(30, 41, 59, 0.78)',
                      borderColor: '#6366f1',
                      borderWidth: 2,
                      borderRadius: 16,
                      width: 420,
                      height: 280,
                    })
                  }
                  className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Square className="h-3.5 w-3.5" />
                  形状
                </button>
                <button
                  onClick={() =>
                    addLayerToBoard({
                      type: 'note',
                      name: '设计批注',
                      text: '在此记录 UI 交互说明或美术验收备注...',
                      backgroundColor: 'rgba(245, 158, 11, 0.16)',
                      borderColor: '#f59e0b',
                      color: '#fef3c7',
                      fontSize: 18,
                      width: 320,
                      height: 150,
                    })
                  }
                  className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/20"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  批注
                </button>

                <div className="mx-1 h-4 w-px bg-slate-800" />

                <button
                  onClick={() => setShowGrid((v) => !v)}
                  className={`rounded-lg p-1.5 ${
                    showGrid ? 'bg-brand-600/25 text-brand-300' : 'text-slate-400 hover:bg-slate-800'
                  }`}
                  title="显示/隐藏对齐网格"
                >
                  <Grid3X3 className="h-4 w-4" />
                </button>

                <select
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300"
                >
                  {[0.3, 0.45, 0.55, 0.75, 1, 1.25].map((z) => (
                    <option key={z} value={z}>
                      {Math.round(z * 100)}%
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleCopyArtboardLink}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition ${
                    copiedLink
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                  }`}
                  title={`复制当前画板独立直达链接（/artboards/${activeArtboard.id}）`}
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                  {copiedLink ? '已复制链接' : '复制链接'}
                </button>

                <button
                  onClick={handleSaveSnapshot}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  title="保存当前方案快照"
                >
                  <Camera className="h-3.5 w-3.5" />
                  快照
                </button>

                <div className="relative">
                  <button
                    onClick={() => setShowSnapshots((v) => !v)}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <History className="h-3.5 w-3.5" />
                    ({snapshots.length})
                  </button>
                  {showSnapshots && (
                    <div className="absolute top-full right-0 z-40 mt-1.5 w-64 rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl">
                      <div className="mb-1.5 px-2 text-[12px] font-semibold uppercase text-slate-500">
                        已保存方案快照
                      </div>
                      {snapshots.length === 0 ? (
                        <div className="px-2 py-3 text-center text-xs text-slate-500">暂无快照</div>
                      ) : (
                        <div className="max-h-56 space-y-1 overflow-y-auto">
                          {snapshots.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between rounded-lg bg-slate-950 px-2.5 py-2 text-xs"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="truncate font-medium text-slate-200">{s.label}</div>
                                <div className="text-[12px] text-slate-500">
                                  {new Date(s.createdAt).toLocaleString()}
                                </div>
                              </div>
                              <button
                                onClick={() => handleRestoreSnapshot(s)}
                                className="flex shrink-0 items-center gap-1 rounded bg-brand-600/20 px-2 py-1 text-[13px] text-brand-300 hover:bg-brand-600/40"
                              >
                                <RotateCcw className="h-3 w-3" />
                                还原
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  onClick={handleExportPng}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-200 hover:bg-slate-800"
                  title="导出画板 PNG 预览图"
                >
                  <Download className="h-3.5 w-3.5" />
                  PNG
                </button>

                <button
                  onClick={handleSaveBoard}
                  disabled={saving}
                  className={`flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium text-white transition ${
                    dirty ? 'bg-brand-600 hover:bg-brand-500' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? '保存中...' : dirty ? '保存方案*' : '已保存'}
                </button>
              </div>
            </div>

            {/* Missing Artboard Direct-Link Notice */}
            {missingBoardNotice && (
              <div className="absolute top-16 left-1/2 z-40 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/50 bg-slate-900/95 px-4 py-2 text-xs text-amber-200 shadow-lg backdrop-blur-xl">
                <span>{missingBoardNotice}</span>
                <button
                  type="button"
                  onClick={() => setMissingBoardNotice(null)}
                  className="ml-1 text-slate-400 hover:text-white"
                >
                  ×
                </button>
              </div>
            )}

            {/* Live AI MCP Banner */}
            {mcpBanner && (
              <div className="animate-toast-in absolute top-16 left-1/2 z-40 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-full border border-brand-400/50 bg-slate-900/90 px-4 py-2 text-xs font-medium whitespace-nowrap text-brand-100 shadow-lg shadow-brand-950/50 backdrop-blur-xl">
                <Sparkles className="h-4 w-4 animate-pulse text-brand-300" />
                AI MCP 实时演示：{mcpBanner}
              </div>
            )}

            {/* Canvas Viewport */}
            <div
              className="relative flex flex-1 items-center-safe justify-center-safe overflow-auto bg-[#0b0a15] bg-[radial-gradient(circle_at_center,rgba(122,82,251,0.07),transparent_70%)] p-10"
              onClick={() => setSelectedLayerId(null)}
            >
              <div
                style={{
                  width: activeArtboard.width * zoom,
                  height: activeArtboard.height * zoom,
                }}
                className="relative shrink-0 shadow-2xl ring-1 ring-slate-700/80"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const assetId = e.dataTransfer.getData('artdock/asset-id');
                  if (!assetId) return;
                  const asset = assetMap.get(assetId);
                  if (!asset) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = (e.clientX - rect.left) / zoom;
                  const y = (e.clientY - rect.top) / zoom;
                  handleAddAssetLayer(asset, x, y);
                }}
              >
                <div
                  style={{
                    width: activeArtboard.width,
                    height: activeArtboard.height,
                    backgroundColor: activeArtboard.backgroundColor,
                    transform: `scale(${zoom})`,
                    transformOrigin: 'top left',
                    backgroundImage: showGrid
                      ? 'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)'
                      : undefined,
                    backgroundSize: showGrid ? '32px 32px' : undefined,
                  }}
                  className="relative overflow-hidden"
                >
                  {[...activeArtboard.layers]
                    .filter((l) => l.visible)
                    .sort((a, b) => a.zIndex - b.zIndex)
                    .map((layer) => {
                      const isSelected = selectedLayerId === layer.id;
                      const isMcpHighlighted = highlightIds.includes(layer.id);
                      const asset = layer.assetId ? assetMap.get(layer.assetId) : undefined;

                      return (
                        <div
                          key={layer.id}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setSelectedLayerId(layer.id);
                            if (layer.locked) return;
                            dragStateRef.current = {
                              mode: 'move',
                              layerId: layer.id,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              origX: layer.x,
                              origY: layer.y,
                              origW: layer.width,
                              origH: layer.height,
                            };
                          }}
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            position: 'absolute',
                            left: layer.x,
                            top: layer.y,
                            width: layer.width,
                            height: layer.height,
                            transform: `rotate(${layer.rotation}deg)`,
                            opacity: layer.opacity,
                            zIndex: layer.zIndex,
                            borderRadius: layer.borderRadius ?? 0,
                          }}
                          className={`select-none ${layer.locked ? 'cursor-default' : 'cursor-move'} ${
                            isSelected ? 'ring-2 ring-brand-400' : 'hover:ring-1 hover:ring-brand-400/50'
                          } ${isMcpHighlighted ? 'mcp-highlight' : ''}`}
                        >
                          {/* Asset Layer */}
                          {layer.type === 'asset' && (
                            <div className="h-full w-full overflow-hidden" style={{ borderRadius: layer.borderRadius ?? 0 }}>
                              {asset?.majorCategory === '2d' ? (
                                <img
                                  src={assetFileUrl(asset.id)}
                                  alt={asset.displayName}
                                  draggable={false}
                                  className="h-full w-full"
                                  style={{ objectFit: layer.fit ?? 'contain' }}
                                />
                              ) : asset?.majorCategory === 'video' ? (
                                <video
                                  src={assetFileUrl(asset.id)}
                                  muted
                                  loop
                                  autoPlay
                                  className="h-full w-full object-cover"
                                />
                              ) : asset ? (
                                <div className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-brand-500/40 bg-slate-900/90 p-3 text-center">
                                  {asset.majorCategory === '3d' ? (
                                    <Box className="mb-2 h-10 w-10 text-brand-400" />
                                  ) : (
                                    <Music className="mb-2 h-10 w-10 text-emerald-400" />
                                  )}
                                  <div className="text-lg font-semibold text-slate-100">
                                    {asset.displayName}
                                  </div>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onInspectAsset(asset.id);
                                    }}
                                    className="mt-2 rounded-lg bg-brand-600/80 px-3 py-1 text-xs text-white hover:bg-brand-500"
                                  >
                                    打开 3D/音频预览
                                  </button>
                                </div>
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-slate-800/80 text-sm text-slate-400">
                                  <ImageIcon className="mr-2 h-5 w-5" />
                                  资产缺失 ({layer.assetId?.slice(0, 8)})
                                </div>
                              )}
                            </div>
                          )}

                          {/* Shape Layer */}
                          {layer.type === 'shape' && (
                            <div
                              className="h-full w-full"
                              style={{
                                backgroundColor: layer.backgroundColor ?? 'rgba(99,102,241,0.2)',
                                border: layer.borderWidth
                                  ? `${layer.borderWidth}px solid ${layer.borderColor ?? '#6366f1'}`
                                  : undefined,
                                borderRadius:
                                  layer.shapeKind === 'ellipse' ? '9999px' : layer.borderRadius ?? 0,
                              }}
                            />
                          )}

                          {/* Text Layer */}
                          {layer.type === 'text' && (
                            <div
                              className="flex h-full w-full items-center whitespace-pre-wrap px-2"
                              style={{
                                fontSize: layer.fontSize ?? 32,
                                fontWeight: layer.fontWeight ?? '700',
                                color: layer.color ?? '#f8fafc',
                                justifyContent:
                                  layer.textAlign === 'center'
                                    ? 'center'
                                    : layer.textAlign === 'right'
                                      ? 'flex-end'
                                      : 'flex-start',
                                textAlign: layer.textAlign ?? 'left',
                              }}
                            >
                              {layer.text ?? layer.name}
                            </div>
                          )}

                          {/* Design Note Layer */}
                          {layer.type === 'note' && (
                            <div
                              className="h-full w-full overflow-hidden rounded-xl p-4 whitespace-pre-wrap shadow-lg"
                              style={{
                                backgroundColor: layer.backgroundColor ?? 'rgba(245,158,11,0.16)',
                                border: `2px solid ${layer.borderColor ?? '#f59e0b'}`,
                                color: layer.color ?? '#fef3c7',
                                fontSize: layer.fontSize ?? 18,
                              }}
                            >
                              <div className="mb-1 text-xs font-bold uppercase tracking-wider text-amber-400">
                                {layer.name}
                              </div>
                              <div>{layer.text}</div>
                            </div>
                          )}

                          {/* Resize Handle */}
                          {isSelected && !layer.locked && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                dragStateRef.current = {
                                  mode: 'resize',
                                  layerId: layer.id,
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  origX: layer.x,
                                  origY: layer.y,
                                  origW: layer.width,
                                  origH: layer.height,
                                };
                              }}
                              className="absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-sm border-2 border-white bg-brand-500 shadow"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
            <Layers className="mb-3 h-12 w-12 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-200">画板与 AI 实时演示工作区</h2>
            <p className="mt-1.5 max-w-md text-xs text-slate-500">
              在左侧新建项目文件夹和画板，拖拽资产库的图标/UI/角色进行排版预览，或直接让 AI 通过 MCP 操作画板实时呈现方案供你确认。
            </p>
            <button
              onClick={async () => {
                const created = await api.createArtboard({
                  name: 'UI 方案演示板 01',
                  width: 1920,
                  height: 1080,
                });
                await loadAll(created.id);
              }}
              className="mt-4 flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-500"
            >
              <Plus className="h-4 w-4" />
              快速创建第一个画板 (1920×1080)
            </button>
          </div>
        )}
      </div>

      {/* Right Panel: Layers & Selected Layer Properties */}
      {activeArtboard && (
        <div className="flex w-64 shrink-0 flex-col border-l border-slate-800 bg-slate-900/70">
          {/* Layer List */}
          <div className="flex h-1/2 flex-col border-b border-slate-800 p-3">
            <div className="mb-2 flex items-center justify-between text-[13px] font-semibold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                图层 ({activeArtboard.layers.length})
              </span>
            </div>
            <div className="flex-1 space-y-1 overflow-y-auto">
              {[...activeArtboard.layers]
                .sort((a, b) => b.zIndex - a.zIndex)
                .map((l) => {
                  const selected = selectedLayerId === l.id;
                  return (
                    <div
                      key={l.id}
                      onClick={() => setSelectedLayerId(l.id)}
                      className={`flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs ${
                        selected
                          ? 'bg-brand-600/25 text-brand-200'
                          : 'bg-slate-950/50 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{l.name}</span>
                      <div className="ml-1 flex items-center gap-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            reorderLayer(l.id, 'up');
                          }}
                          className="p-0.5 text-slate-400 hover:text-white"
                          title="上移一层"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            reorderLayer(l.id, 'down');
                          }}
                          className="p-0.5 text-slate-400 hover:text-white"
                          title="下移一层"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            mutateLocalBoard((b) => ({
                              ...b,
                              layers: b.layers.map((x) =>
                                x.id === l.id ? { ...x, visible: !x.visible } : x
                              ),
                            }));
                          }}
                          className="p-0.5 text-slate-400 hover:text-white"
                        >
                          {l.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 text-slate-600" />}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            mutateLocalBoard((b) => ({
                              ...b,
                              layers: b.layers.map((x) =>
                                x.id === l.id ? { ...x, locked: !x.locked } : x
                              ),
                            }));
                          }}
                          className="p-0.5 text-slate-400 hover:text-white"
                        >
                          {l.locked ? <Lock className="h-3 w-3 text-amber-400" /> : <Unlock className="h-3 w-3" />}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeLayer(l.id);
                          }}
                          className="p-0.5 text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Selected Layer Inspector */}
          <div className="flex-1 overflow-y-auto p-3 text-xs">
            <div className="mb-2 text-[13px] font-semibold uppercase tracking-wider text-slate-400">
              图层属性
            </div>
            {!selectedLayer ? (
              <div className="text-slate-500">点击画布中的图层进行属性微调</div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[13px] text-slate-400">名称</label>
                  <input
                    type="text"
                    value={selectedLayer.name}
                    onChange={(e) => updateSelectedLayer({ name: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[12px] text-slate-500">X</label>
                    <input
                      type="number"
                      value={Math.round(selectedLayer.x)}
                      onChange={(e) => updateSelectedLayer({ x: Number(e.target.value) })}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[12px] text-slate-500">Y</label>
                    <input
                      type="number"
                      value={Math.round(selectedLayer.y)}
                      onChange={(e) => updateSelectedLayer({ y: Number(e.target.value) })}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[12px] text-slate-500">宽 W</label>
                    <input
                      type="number"
                      value={Math.round(selectedLayer.width)}
                      onChange={(e) => updateSelectedLayer({ width: Math.max(16, Number(e.target.value)) })}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[12px] text-slate-500">高 H</label>
                    <input
                      type="number"
                      value={Math.round(selectedLayer.height)}
                      onChange={(e) => updateSelectedLayer({ height: Math.max(16, Number(e.target.value)) })}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[12px] text-slate-500">旋转 (°)</label>
                    <input
                      type="number"
                      value={selectedLayer.rotation}
                      onChange={(e) => updateSelectedLayer({ rotation: Number(e.target.value) })}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="text-[12px] text-slate-500">不透明度</label>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedLayer.opacity}
                      onChange={(e) => updateSelectedLayer({ opacity: Number(e.target.value) })}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                  </div>
                </div>

                {(selectedLayer.type === 'text' || selectedLayer.type === 'note') && (
                  <>
                    <div>
                      <label className="mb-1 block text-[12px] text-slate-500">文本内容</label>
                      <textarea
                        rows={3}
                        value={selectedLayer.text ?? ''}
                        onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[12px] text-slate-500">字号</label>
                        <input
                          type="number"
                          value={selectedLayer.fontSize ?? 24}
                          onChange={(e) => updateSelectedLayer({ fontSize: Number(e.target.value) })}
                          className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-[12px] text-slate-500">文字颜色</label>
                        <input
                          type="color"
                          value={selectedLayer.color ?? '#f8fafc'}
                          onChange={(e) => updateSelectedLayer({ color: e.target.value })}
                          className="h-7 w-full cursor-pointer rounded border border-slate-700 bg-transparent"
                        />
                      </div>
                    </div>
                  </>
                )}

                {selectedLayer.type === 'shape' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[12px] text-slate-500">圆角</label>
                      <input
                        type="number"
                        value={selectedLayer.borderRadius ?? 0}
                        onChange={(e) => updateSelectedLayer({ borderRadius: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[12px] text-slate-500">边框色</label>
                      <input
                        type="color"
                        value={selectedLayer.borderColor ?? '#6366f1'}
                        onChange={(e) => updateSelectedLayer({ borderColor: e.target.value })}
                        className="h-7 w-full cursor-pointer rounded border border-slate-700 bg-transparent"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
