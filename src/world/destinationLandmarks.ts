import * as THREE from 'three/webgpu';
import type { SagaraDestination } from '../data/sagaraDestinations';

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
 * Constructs a distinct 3D landmark in the ocean based on destination.type.
 * Phase 1 primarily renders the Madhuvana forest shore for Dhruva Maharaj,
 * while supporting distinct silhouettes for future destination types.
 */
export function createDestinationLandmark(
  destination: SagaraDestination,
  initialVisited: boolean,
): DestinationLandmarkHandle {
  const group = new THREE.Group();
  group.name = `destination-${destination.id}`;
  group.position.set(destination.position.x, destination.position.y, destination.position.z);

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

  // Base shoreline landmass (dark indigo-slate rock/earth bank)
  const bankMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: destination.type === 'forest' ? 0x101d26 : 0x172235,
      roughness: 0.92,
      metalness: 0.08,
    }),
  );

  const primaryBank = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1, 2)), bankMat);
  primaryBank.scale.set(11.5, 2.6, 8.2);
  primaryBank.position.set(0, -0.5, 0);
  group.add(primaryBank);

  const secondaryBank = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1, 1)), bankMat);
  secondaryBank.scale.set(7.4, 2.0, 5.8);
  secondaryBank.position.set(-7.2, -0.75, 2.1);
  group.add(secondaryBank);

  const easternSpit = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(1, 1)), bankMat);
  easternSpit.scale.set(6.5, 1.5, 4.6);
  easternSpit.position.set(7.6, -0.85, 1.4);
  group.add(easternSpit);

  // Distinct silhouette per destination type
  if (destination.type === 'forest') {
    const canopyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0b2226,
        roughness: 0.95,
        metalness: 0.04,
      }),
    );
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x261d18,
        roughness: 0.9,
      }),
    );

    const treeSpecs: Array<[number, number, number, number]> = [
      [-5.6, 1.1, -1.5, 2.4],
      [-2.8, 1.5, -2.8, 3.1],
      [0.6, 1.6, -3.4, 3.5],
      [4.2, 1.2, -1.8, 2.7],
      [6.4, 0.8, 0.4, 2.0],
      [-7.8, 0.7, 1.2, 2.1],
      [-1.1, 1.4, -0.9, 2.3],
    ];

    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.28, 2.6, 7));
    const canopyGeo = trackGeo(new THREE.ConeGeometry(1.5, 3.6, 8));

    for (const [tx, ty, tz, scale] of treeSpecs) {
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(tx, ty + scale * 0.32, tz);
      trunk.scale.setScalar(scale * 0.48);
      group.add(trunk);

      const canopy = new THREE.Mesh(canopyGeo, canopyMat);
      canopy.position.set(tx, ty + scale * 1.12, tz);
      canopy.scale.set(scale * 0.65, scale * 0.75, scale * 0.65);
      group.add(canopy);
    }

    // Small wooden mooring pier & warm lamp at the water's edge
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

    // Warm diya/lantern resting at the pier head
    const lampMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd796,
      }),
    );
    const lamp = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 12, 10)), lampMat);
    lamp.position.set(1.7, 1.08, 9.4);
    group.add(lamp);
  } else {
    // Generic temple/shrine spire fallback for non-forest types
    const spireMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262f42,
        roughness: 0.72,
        metalness: 0.16,
      }),
    );
    const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.2, 7.5, 6)), spireMat);
    spire.position.set(0, 4.2, -1.5);
    group.add(spire);
  }

  // Vertical starlight thread (subtle distant landmark guide rising into the night sky)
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

  // Warm point light illuminating the shore and nearby water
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
