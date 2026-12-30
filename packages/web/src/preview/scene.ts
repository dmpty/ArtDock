import { isMotionFile, validRate, validScene, type AssetSummary, type PreviewScene } from '@artdock/shared';

export function assetFps(asset: AssetSummary) {
  const fps = Number(asset.provenance.mediaParams?.fps);
  return validRate(fps) ? fps : undefined;
}

function sameContext(a: AssetSummary, b: AssetSummary) {
  const project = a.provenance.project;
  if (project && b.provenance.project) return project === b.provenance.project;
  return a.folderIds.some((id) => b.folderIds.includes(id)) || (!project && !b.provenance.project);
}

function related(a: AssetSummary, b: AssetSummary) {
  return a.upstreamIds.includes(b.id) || b.upstreamIds.includes(a.id) ||
    a.upstreamIds.some((id) => b.upstreamIds.includes(id));
}

function stem(a: AssetSummary) {
  return a.originalFilename.replace(/\.[^.]+$/, '').toLowerCase();
}

function namedPair(model: AssetSummary, motion: AssetSummary) {
  const base = stem(model);
  const name = stem(motion);
  if (!name.startsWith(base) || !/^[-_. ]/.test(name.slice(base.length))) return false;
  return motion.subcategoryId === '3d:animation' ||
    /^[-_. ]+(idle|walk|run|attack|jump|anim|action|motion|dance|cast|death|hit)(?:$|[\d_. -])/i.test(name.slice(base.length));
}

export function motionCandidates(model: AssetSummary, assets: AssetSummary[]) {
  return assets.filter((a) => a.id !== model.id && isMotionFile(a) && sameContext(model, a) &&
    (namedPair(model, a) || (a.subcategoryId === '3d:animation' && related(a, model))));
}

interface IndexedScene {
  primary?: PreviewScene;
  choices: PreviewScene[];
}

export interface ResolvedScene {
  scene: PreviewScene;
  source: 'saved' | 'linked' | 'auto' | 'single';
  notice?: string;
  choices: PreviewScene[];
}

// Build once for the library, including related assets outside the filtered category.
export function indexPreviews(assets: AssetSummary[]) {
  const direct = new Map<string, PreviewScene>();
  const links = new Map<string, PreviewScene[]>();
  const chapters = new Map<string, PreviewScene[]>();
  function add(index: Map<string, PreviewScene[]>, scene: PreviewScene) {
    const ids = new Set(scene.layers.flatMap((l) => [l.modelId, l.motionId]));
    for (const id of ids) {
      if (!id) continue;
      const entries = index.get(id) ?? [];
      entries.push(scene);
      index.set(id, entries);
    }
  }
  for (const asset of assets) {
    if (validScene(asset.extra.preview3d)) {
      direct.set(asset.id, asset.extra.preview3d);
      add(links, asset.extra.preview3d);
    }
    if (Array.isArray(asset.extra.preview3dScenes)) {
      for (const chapter of asset.extra.preview3dScenes) {
        if (validScene(chapter)) add(chapters, chapter);
      }
    }
  }
  const result = new Map<string, IndexedScene>();
  for (const id of new Set([...links.keys(), ...chapters.keys()])) {
    const choices = links.get(id) ?? chapters.get(id) ?? [];
    const primary = direct.get(id) ?? (choices.length === 1 ? choices[0] : undefined);
    result.set(id, { primary, choices });
  }
  return result;
}

export interface PreviewCard {
  recording: boolean;
  cover?: NonNullable<PreviewScene['cover']>;
}

export function previewCards(assets: AssetSummary[]) {
  const available = new Map(assets.filter((a) => a.fileExists !== false).map((a) => [a.id, a]));
  const cards = new Map<string, PreviewCard>();
  for (const [id, { primary }] of indexPreviews(assets)) {
    if (!primary) continue;
    const { recording, cover } = primary;
    cards.set(id, {
      recording: !!recording && available.get(recording.assetId)?.majorCategory === 'video',
      cover: cover && available.get(cover.assetId)?.majorCategory === '2d' ? cover : undefined,
    });
  }
  return cards;
}

export function resolveScene(asset: AssetSummary, assets: AssetSummary[]): ResolvedScene {
  const linked = indexPreviews(assets).get(asset.id);
  const saved = validScene(asset.extra.preview3d) ? asset.extra.preview3d : undefined;
  const primary = saved ?? linked?.primary;
  const choices: PreviewScene[] = [...(linked?.choices ?? [])];
  const parents = assets.filter((a) => a.id !== asset.id && isMotionFile(a) &&
    a.subcategoryId !== '3d:animation' && sameContext(a, asset) &&
    (namedPair(a, asset) || (asset.subcategoryId === '3d:animation' && related(a, asset))));
  const candidates = [
    ...parents.map((a) => ({ modelId: a.id, motionId: asset.id })),
    ...motionCandidates(asset, assets).map((a) => ({ modelId: asset.id, motionId: a.id })),
  ];
  for (const pair of candidates) {
    if (!choices.some((s) => s.layers.some((l) => l.modelId === pair.modelId && l.motionId === pair.motionId))) {
      choices.push({ version: 1, layers: [pair] });
    }
  }
  if (primary) return { scene: primary, source: saved ? 'saved' : 'linked', choices };
  if (choices.length === 1) return { scene: choices[0], source: 'auto', choices };
  return {
    scene: { version: 1, layers: [{ modelId: asset.id }] },
    source: 'single',
    choices,
    notice: choices.length > 1 ? '找到多个可选组合，请在上方选择动作或模型。' : undefined,
  };
}

/** Resolve imported siblings by their original filename, never by their managed UUID filename. */
export function dependenciesOf(model: AssetSummary, assets: AssetSummary[]) {
  const parents = assets.filter((a) => model.upstreamIds.includes(a.id));
  const direct = new Set([...model.upstreamIds, ...parents.flatMap((p) => p.upstreamIds)]);
  const siblings = assets.filter((a) => a.id !== model.id && (direct.has(a.id) || sameContext(a, model)));
  return {
    find(name: string) {
      const matches = siblings.filter((a) => a.originalFilename.toLowerCase() === name.toLowerCase());
      const upstream = matches.filter((a) => direct.has(a.id));
      const inFolder = matches.filter((a) => a.folderIds.some((id) => model.folderIds.includes(id)));
      const best = upstream.length ? upstream : inFolder.length ? inFolder : matches;
      return best.length === 1 ? best[0] : undefined;
    },
    ramp() {
      const ramps = siblings.filter((a) => direct.has(a.id) && a.majorCategory === '2d' &&
        /(?:^|[_. -])(?:ramp(?:map)?|gradient)(?:\.|$)/i.test(a.originalFilename));
      return ramps.length === 1 ? ramps[0] : undefined;
    },
  };
}
