/**
 * Probes /assets/<folder>/ for optional user-supplied 3D (island.glb) and
 * 2.5D (scene.png, depth.png, figure.png, fg-mist.png) destination assets.
 *
 * Vite dev server returns 200 text/html for unknown routes, so we reject HTML
 * responses to accurately detect missing files without noisy loader errors.
 */

export interface DestinationAssetManifest {
  basePath: string;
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

export function probeDestinationAssets(folderName: string): Promise<DestinationAssetManifest> {
  const cached = manifestCache.get(folderName);
  if (cached) return cached;

  const basePath = `/assets/${folderName}`;
  const promise = Promise.all([
    probeAsset(`${basePath}/island.glb`),
    probeAsset(`${basePath}/scene.png`, 'image/'),
    probeAsset(`${basePath}/depth.png`, 'image/'),
    probeAsset(`${basePath}/figure.png`, 'image/'),
    probeAsset(`${basePath}/fg-mist.png`, 'image/'),
  ]).then(([islandGlb, scenePng, depthPng, figurePng, fgMistPng]) => ({
    basePath,
    islandGlb,
    scenePng,
    depthPng,
    figurePng,
    fgMistPng,
    hasAnyRealAsset: Boolean(islandGlb || scenePng),
  }));

  manifestCache.set(folderName, promise);
  return promise;
}
