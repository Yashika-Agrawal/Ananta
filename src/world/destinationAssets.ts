/**
 * Probes /assets/<folder>/ for destination art assets.
 *
 * Source of truth priority:
 * 1. /assets/<folder>/layers.json -> layered 2.5D stack (plate, island-layer,
 *    figure-layer, fg-canopy) + cropped ocean sprite (island-far.png) + 3D star position.
 *    When layers.json is present, old single-image scene/depth/figure/mist paths are ignored.
 * 2. Fallback (only if layers.json is absent): island.glb and/or scene.png, depth.png,
 *    figure.png, fg-mist.png.
 */

export interface LayerSpec {
  file: string;
  suggestedDepth: number;
  desc?: string;
}

export interface LayersManifest {
  frameSize: [number, number];
  note?: string;
  layers_back_to_front: LayerSpec[];
  cropped_sprite_for_ocean_view?: {
    file: string;
    cropBoxIn2xPx?: { x: number; y: number; w: number; h: number };
  };
  star3D?: {
    normalized: [number, number];
    note?: string;
  };
  suggestedParallax?: string;
}

export interface DestinationAssetManifest {
  basePath: string;
  /** Present when layers.json exists — takes precedence over legacy paths. */
  layers: LayersManifest | null;
  /** Resolved URL for ocean billboard sprite (island-far.png) if present in layers.json. */
  oceanBillboardUrl: string | null;
  /** Legacy fallback paths (only populated when layers.json is absent). */
  islandGlb: string | null;
  scenePng: string | null;
  depthPng: string | null;
  figurePng: string | null;
  fgMistPng: string | null;
  hasAnyRealAsset: boolean;
}

const manifestCache = new Map<string, Promise<DestinationAssetManifest>>();

async function probeAsset(url: string, expectedMimePrefix?: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    if (expectedMimePrefix && ct && !ct.startsWith(expectedMimePrefix) && !ct.includes('octet-stream')) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

async function fetchLayersJson(basePath: string): Promise<LayersManifest | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch(`${basePath}/layers.json`);
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const data = (await res.json()) as Partial<LayersManifest>;
    if (!Array.isArray(data.layers_back_to_front) || data.layers_back_to_front.length === 0) {
      return null;
    }
    return {
      frameSize:
        Array.isArray(data.frameSize) && data.frameSize.length === 2
          ? [Number(data.frameSize[0]), Number(data.frameSize[1])]
          : [2752, 1536],
      note: data.note,
      layers_back_to_front: data.layers_back_to_front,
      cropped_sprite_for_ocean_view: data.cropped_sprite_for_ocean_view,
      star3D: data.star3D,
      suggestedParallax: data.suggestedParallax,
    };
  } catch {
    return null;
  }
}

export function probeDestinationAssets(folderName: string): Promise<DestinationAssetManifest> {
  const cached = manifestCache.get(folderName);
  if (cached) return cached;

  const basePath = `/assets/${folderName}`;
  const promise = (async (): Promise<DestinationAssetManifest> => {
    // 1. Check layers.json first — if present, ignore old scene/depth/figure/mist paths
    const layers = await fetchLayersJson(basePath);
    if (layers) {
      const spriteFile = layers.cropped_sprite_for_ocean_view?.file;
      const oceanBillboardUrl = spriteFile
        ? await probeAsset(`${basePath}/${spriteFile}`, 'image/')
        : null;

      return {
        basePath,
        layers,
        oceanBillboardUrl,
        islandGlb: null,
        scenePng: null,
        depthPng: null,
        figurePng: null,
        fgMistPng: null,
        hasAnyRealAsset: true,
      };
    }

    // 2. Fallback only when layers.json is absent
    const [islandGlb, scenePng, depthPng, figurePng, fgMistPng] = await Promise.all([
      probeAsset(`${basePath}/island.glb`),
      probeAsset(`${basePath}/scene.png`, 'image/'),
      probeAsset(`${basePath}/depth.png`, 'image/'),
      probeAsset(`${basePath}/figure.png`, 'image/'),
      probeAsset(`${basePath}/fg-mist.png`, 'image/'),
    ]);

    return {
      basePath,
      layers: null,
      oceanBillboardUrl: null,
      islandGlb,
      scenePng,
      depthPng,
      figurePng,
      fgMistPng,
      hasAnyRealAsset: Boolean(islandGlb || scenePng),
    };
  })();

  manifestCache.set(folderName, promise);
  return promise;
}
