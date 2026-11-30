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
 * For destinations with an asset folder (e.g. dhruva -> public/assets/dhruva/),
 * it loads island.glb or 2.5D scene.png (+ depth.png) so the ocean landmark matches
 * the story scene. When assets are missing, it renders a clean, deliberate temporary
 * stepped-sanctuary & grove silhouette (no dodecahedron blobs).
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

  // Container for the swappable landmark body (temporary silhouette until/unless real assets load)
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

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

    // Stepped flat stone bank / ghat plinth (clean silhouette, not dodecahedron blobs)
    const lowerBank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(9.2, 11.4, 1.0, 24)), stoneMat);
    lowerBank.position.set(0, -0.2, 0);
    bodyGroup.add(lowerBank);

    const upperTerrace = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5.8, 7.2, 0.9, 20)), stoneMat);
    upperTerrace.position.set(-0.6, 0.55, -0.8);
    bodyGroup.add(upperTerrace);

    if (destination.type === 'forest') {
      // Threshold pillars echoing Beat 1 & layered grove silhouettes echoing Beat 2
      const pillarGeo = trackGeo(new THREE.BoxGeometry(0.42, 3.8, 0.42));
      for (const px of [-2.4, 2.4]) {
        const p = new THREE.Mesh(pillarGeo, stoneMat);
        p.position.set(px, 2.4, 0.8);
        bodyGroup.add(p);
      }
      const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 0.3, 0.5)), stoneMat);
      lintel.position.set(0, 4.35, 0.8);
      bodyGroup.add(lintel);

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

  // Build temporary silhouette immediately; replace if real assets exist in public/assets/<folder>/
  buildTemporarySilhouette();

  const assetFolder = destination.id === 'dhruva-maharaj' ? 'dhruva' : destination.id;
  void probeDestinationAssets(assetFolder).then(async (manifest) => {
    if (disposed || !manifest.hasAnyRealAsset) return;

    const clearBody = () => {
      while (bodyGroup.children.length > 0) {
        bodyGroup.remove(bodyGroup.children[0]);
      }
    };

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
        return;
      } catch {
        // fall through to 2.5D or keep temporary silhouette
      }
    }

    if (manifest.scenePng) {
      try {
        const texLoader = new THREE.TextureLoader();
        const colorTex = await texLoader.loadAsync(manifest.scenePng);
        if (disposed) {
          colorTex.dispose();
          return;
        }
        colorTex.colorSpace = THREE.SRGBColorSpace;
        textures.push(colorTex);

        let depthTex: THREE.Texture | undefined;
        if (manifest.depthPng) {
          depthTex = await texLoader.loadAsync(manifest.depthPng);
          depthTex.colorSpace = THREE.NoColorSpace;
          textures.push(depthTex);
        }

        clearBody();
        const cardGeo = trackGeo(new THREE.PlaneGeometry(20, 11.2, 48, 48));
        const cardMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: colorTex,
            displacementMap: depthTex,
            displacementScale: depthTex ? 1.8 : 0,
            transparent: true,
            roughness: 0.85,
            side: THREE.DoubleSide,
          }),
        );
        const card = new THREE.Mesh(cardGeo, cardMat);
        card.position.set(0, 5.2, 0);
        bodyGroup.add(card);
      } catch {
        // keep temporary silhouette
      }
    }
  });

  // Small wooden mooring pier & warm diya at the water's edge
  const pierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2c22,
      roughness: 0.85,
    }),
  );
  const pierDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 0.16, 4.8)), pierMat);
  pierDeck.position.set(2.4, 0.22, 7.6);
  pierDeck.rotation.y = 0.24;
  group.add(pierDeck);

  const postGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 1.45, 8));
  for (const [px, pz] of [
    [1.7, 9.4],
    [3.1, 9.1],
    [2.1, 6.2],
    [3.5, 5.9],
  ]) {
    const post = new THREE.Mesh(postGeo, pierMat);
    post.position.set(px, 0.28, pz);
    group.add(post);
  }

  const lampMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffd796 }));
  const lamp = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 12, 10)), lampMat);
  lamp.position.set(1.7, 1.08, 9.4);
  group.add(lamp);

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
      opacity: initialVisited ? 0.72 : 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(1.2, 4.4, 2.0);
  haloSprite.scale.set(22, 15, 1);
  group.add(haloSprite);

  const shrineLight = new THREE.PointLight(
    initialVisited ? 0xffe0a3 : 0xf2be74,
    initialVisited ? 18 : 12,
    46,
    1.6,
  );
  shrineLight.position.set(1.7, 2.2, 8.8);
  group.add(shrineLight);

  const setVisited = (visited: boolean) => {
    beaconBeamMat.color.setHex(visited ? 0xffe9ba : destination.mood.glowColor);
    haloMat.color.setHex(visited ? 0xfff2d1 : destination.mood.glowColor);
    shrineLight.color.setHex(visited ? 0xffe5b0 : 0xf2be74);
  };

  const update = (elapsed: number, proximity: number, visited: boolean) => {
    const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.15);
    const baseHalo = visited ? 0.62 : 0.42;
    haloMat.opacity = baseHalo + proximity * 0.25 + breathe * 0.08;
    const scaleBoost = 1 + proximity * 0.22 + breathe * 0.04;
    haloSprite.scale.set(21 * scaleBoost, 14 * scaleBoost, 1);

    const baseBeam = visited ? 0.22 : 0.11;
    beaconBeamMat.opacity = Math.max(0.04, (baseBeam + breathe * 0.05) * (1 - proximity * 0.45));

    shrineLight.intensity = (visited ? 18 : 12) + proximity * 10 + breathe * 2.5;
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
