import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { SagaraDestination } from '../data/sagaraDestinations';
import { probeDestinationAssets } from './destinationAssets';

export interface DestinationLandmarkHandle {
  destination: SagaraDestination;
  group: THREE.Group;
  beaconBeam: THREE.Mesh;
  beaconBeamMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  shrineLight: THREE.PointLight;
  setVisited: (visited: boolean) => void;
  update: (elapsed: number, proximity: number, visited: boolean) => void;
  dispose: () => void;
}

function createSoftHaloTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 122);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.32, midHex);
    grad.addColorStop(1, 'rgba(10, 22, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Constructs a distant ocean landmark for a destination.
 * Priority:
 * 1. layers.json -> cropped_sprite_for_ocean_view (island-far.png) as a fog-blended
 *    camera-facing billboard with gentle bob, soft glow, and water reflection.
 * 2. Fallback (when layers.json is absent): island.glb if present, else a clean
 *    temporary silhouette (never dodecahedron blobs, never full scene.png).
 */
export function createDestinationLandmark(
  destination: SagaraDestination,
  initialVisited: boolean,
): DestinationLandmarkHandle {
  const group = new THREE.Group();
  group.name = `destination-${destination.id}`;
  group.position.set(destination.position.x, destination.position.y, destination.position.z);

  let disposed = false;
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Container for the swappable landmark body
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  let billboardSprite: THREE.Sprite | null = null;
  let billboardBaseY = 4.6;
  let reflectionSprite: THREE.Sprite | null = null;
  let reflectionBaseY = -4.0;

  const buildTemporarySilhouette = () => {
    const stoneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f1c2e,
        roughness: 0.9,
        metalness: 0.08,
      }),
    );
    const foliageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0a1e25,
        roughness: 0.94,
        metalness: 0.04,
      }),
    );

    const lowerBank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(9.2, 11.4, 1.0, 24)), stoneMat);
    lowerBank.position.set(0, -0.2, 0);
    bodyGroup.add(lowerBank);

    const upperTerrace = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5.8, 7.2, 0.9, 20)), stoneMat);
    upperTerrace.position.set(-0.6, 0.55, -0.8);
    bodyGroup.add(upperTerrace);

    if (destination.type === 'forest') {
      const canopyGeo = trackGeo(new THREE.ConeGeometry(1.5, 4.2, 10));
      const trees: Array<[number, number, number]> = [
        [-5.2, -1.8, 1.2],
        [-2.8, -3.0, 1.5],
        [0.4, -3.5, 1.65],
        [3.8, -2.2, 1.35],
        [6.0, -0.6, 1.0],
      ];
      for (const [tx, tz, sc] of trees) {
        const c = new THREE.Mesh(canopyGeo, foliageMat);
        c.position.set(tx, 1.8 * sc, tz);
        c.scale.set(sc * 0.85, sc, sc * 0.85);
        bodyGroup.add(c);
      }
    } else {
      const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.2, 7.2, 6)), stoneMat);
      spire.position.set(0, 4.2, -1.2);
      bodyGroup.add(spire);
    }
  };

  buildTemporarySilhouette();

  const assetFolder = destination.id === 'dhruva-maharaj' ? 'dhruva' : destination.id;
  void probeDestinationAssets(assetFolder).then(async (manifest) => {
    if (disposed || !manifest.hasAnyRealAsset) return;

    const clearBody = () => {
      while (bodyGroup.children.length > 0) {
        bodyGroup.remove(bodyGroup.children[0]);
      }
    };

    // 1. Ocean view: use cropped island-far.png as a fog-blended camera-facing billboard
    if (manifest.oceanBillboardUrl) {
      try {
        const texLoader = new THREE.TextureLoader();
        const spriteTex = await texLoader.loadAsync(manifest.oceanBillboardUrl);
        if (disposed) {
          spriteTex.dispose();
          return;
        }
        spriteTex.colorSpace = THREE.SRGBColorSpace;
        textures.push(spriteTex);

        const crop = manifest.layers?.cropped_sprite_for_ocean_view?.cropBoxIn2xPx;
        const aspect = crop && crop.h > 0 ? crop.w / crop.h : 2.04;
        const width = 23;
        const height = width / aspect;

        const billboardMat = trackMat(
          new THREE.SpriteMaterial({
            map: spriteTex,
            transparent: true,
            depthWrite: false,
            fog: true,
            opacity: 0.96,
          }),
        );
        const sprite = new THREE.Sprite(billboardMat);
        billboardBaseY = height * 0.43;
        sprite.position.set(0, billboardBaseY, 0);
        sprite.scale.set(width, height, 1);

        // Soft inverted reflection sprite just beneath the waterline (augments WaterMesh reflection)
        const reflMat = trackMat(
          new THREE.SpriteMaterial({
            map: spriteTex,
            color: 0x5c7f9e,
            transparent: true,
            depthWrite: false,
            fog: true,
            opacity: 0.24,
          }),
        );
        const refl = new THREE.Sprite(reflMat);
        reflectionBaseY = -height * 0.36;
        refl.position.set(0, reflectionBaseY, 0.2);
        refl.scale.set(width * 1.02, -height * 0.62, 1);

        clearBody();
        bodyGroup.add(sprite);
        bodyGroup.add(refl);
        billboardSprite = sprite;
        reflectionSprite = refl;
        return;
      } catch {
        // Keep temporary silhouette on load error
      }
    }

    // 2. Fallback only if layers.json is absent and island.glb exists
    if (manifest.islandGlb) {
      try {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(manifest.islandGlb);
        if (disposed) return;
        clearBody();
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 18 / maxDim;
        root.scale.setScalar(scale);
        root.position.set(-center.x * scale, -box.min.y * scale - 0.35, -center.z * scale);
        root.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          geometries.push(m.geometry);
          if (Array.isArray(m.material)) m.material.forEach((mat) => materials.push(mat));
          else materials.push(m.material);
        });
        bodyGroup.add(root);
      } catch {
        // Keep temporary silhouette
      }
    }
  });

  // Vertical starlight thread rising into the night sky
  const beaconBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: initialVisited ? 0xffe4ae : destination.mood.glowColor,
      transparent: true,
      opacity: initialVisited ? 0.24 : 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const beaconBeam = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.08, 0.42, 46, 12, 1, true)),
    beaconBeamMat,
  );
  beaconBeam.position.set(0, 23, -1.2);
  group.add(beaconBeam);

  // Soft lamp-lit atmospheric halo
  const haloTexture = createSoftHaloTexture(
    'rgba(255, 232, 186, 0.85)',
    'rgba(218, 175, 110, 0.28)',
  );
  textures.push(haloTexture);

  const haloMat = trackMat(
    new THREE.SpriteMaterial({
      map: haloTexture,
      color: initialVisited ? 0xfff0cc : destination.mood.glowColor,
      transparent: true,
      opacity: initialVisited ? 0.65 : 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, 4.8, -0.8);
  haloSprite.scale.set(24, 15, 1);
  group.add(haloSprite);

  const shrineLight = new THREE.PointLight(
    initialVisited ? 0xffe0a3 : 0xf2be74,
    initialVisited ? 16 : 11,
    46,
    1.6,
  );
  shrineLight.position.set(0, 2.8, 5.5);
  group.add(shrineLight);

  const setVisited = (visited: boolean) => {
    beaconBeamMat.color.setHex(visited ? 0xffe9ba : destination.mood.glowColor);
    haloMat.color.setHex(visited ? 0xfff2d1 : destination.mood.glowColor);
    shrineLight.color.setHex(visited ? 0xffe5b0 : 0xf2be74);
  };

  const update = (elapsed: number, proximity: number, visited: boolean) => {
    const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.15);
    const bob = Math.sin(elapsed * 0.65) * 0.14;

    if (billboardSprite) {
      billboardSprite.position.y = billboardBaseY + bob;
    }
    if (reflectionSprite) {
      reflectionSprite.position.y = reflectionBaseY - bob * 0.7;
    }

    const baseHalo = visited ? 0.58 : 0.4;
    haloMat.opacity = baseHalo + proximity * 0.22 + breathe * 0.06;
    const scaleBoost = 1 + proximity * 0.2 + breathe * 0.03;
    haloSprite.scale.set(24 * scaleBoost, 15 * scaleBoost, 1);

    const baseBeam = visited ? 0.2 : 0.1;
    beaconBeamMat.opacity = Math.max(0.03, (baseBeam + breathe * 0.04) * (1 - proximity * 0.5));

    shrineLight.intensity = (visited ? 16 : 11) + proximity * 8 + breathe * 2;
  };

  const dispose = () => {
    disposed = true;
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    destination,
    group,
    beaconBeam,
    beaconBeamMat,
    haloSprite,
    haloMat,
    shrineLight,
    setVisited,
    update,
    dispose,
  };
}
