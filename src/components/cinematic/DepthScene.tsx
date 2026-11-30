import React, { MutableRefObject, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { DhruvaBeatId } from '../../data/dhruvaExperience';
import { probeDestinationAssets } from '../../world/destinationAssets';

export interface DepthSceneInteractionState {
  pointerX: number; // -1..1
  pointerY: number; // -1..1
  followProgress: number; // Beat 1: 0..1
  mistClearProgress: number; // Beat 2: 0..1
  soundReachProgress: number; // Beat 3: 0..1
  stillnessProgress: number; // Beat 4: 0..1
  skyRotation: number; // Beat 5: radians
}

interface DepthSceneProps {
  assetFolder: string;
  beatId: DhruvaBeatId;
  reducedMotion: boolean;
  interactionRef: MutableRefObject<DepthSceneInteractionState>;
  onAssetStatus?: (usingTemporary: boolean) => void;
  onWebGLFailure?: () => void;
}

interface BeatVisualPreset {
  bgColor: number;
  fogColor: number;
  fogDensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: number;
  fillIntensity: number;
  particleColor: number;
  camPos: [number, number, number];
  camLook: [number, number, number];
}

const BEAT_PRESETS: Record<DhruvaBeatId, BeatVisualPreset> = {
  court: {
    bgColor: 0x070a15,
    fogColor: 0x0a0d1a,
    fogDensity: 0.042,
    keyColor: 0xe6ad6d, // Warm interior lamp contrast
    keyIntensity: 2.3,
    keyPos: [-4.5, 3.2, 4.5],
    fillColor: 0x3b537d, // Cool indigo night beyond the threshold
    fillIntensity: 1.1,
    particleColor: 0xe5be88,
    camPos: [0, 1.3, 8.6],
    camLook: [0, 1.1, 0],
  },
  madhuvana: {
    bgColor: 0x040b14,
    fogColor: 0x06131f,
    fogDensity: 0.056,
    keyColor: 0x8fb8c9,
    keyIntensity: 1.4,
    keyPos: [3.5, 4.8, 3.5],
    fillColor: 0x1e4359,
    fillIntensity: 1.25,
    particleColor: 0xa2d4d1,
    camPos: [0, 1.25, 8.2],
    camLook: [0, 1.15, 0],
  },
  narada: {
    bgColor: 0x050a18,
    fogColor: 0x071024,
    fogDensity: 0.036,
    keyColor: 0xc9daf5,
    keyIntensity: 1.85,
    keyPos: [0, 5.5, 4.0],
    fillColor: 0x5573a6,
    fillIntensity: 1.35,
    particleColor: 0xdce8ff,
    camPos: [0, 1.35, 7.8],
    camLook: [0, 1.4, 0],
  },
  tapasya: {
    bgColor: 0x040712,
    fogColor: 0x060a17,
    fogDensity: 0.038,
    keyColor: 0xd99b66,
    keyIntensity: 1.75,
    keyPos: [0, 2.2, 3.8],
    fillColor: 0x2f436b,
    fillIntensity: 0.95,
    particleColor: 0xe3b07c,
    camPos: [0, 1.15, 7.2],
    camLook: [0, 1.15, 0],
  },
  polestar: {
    bgColor: 0x020611,
    fogColor: 0x030816,
    fogDensity: 0.014,
    keyColor: 0xd9e8ff,
    keyIntensity: 1.4,
    keyPos: [0, 8, 4],
    fillColor: 0x456294,
    fillIntensity: 1.0,
    particleColor: 0xe6f0ff,
    camPos: [0, 0.8, 6.6],
    camLook: [0, 7.2, -10],
  },
};

function createSoftCircleTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(215,230,255,0.55)'): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.35, mid);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Reusable 2.5D / GLB interactive scene renderer for story destinations.
 * Loads /assets/<assetFolder>/{island.glb, scene.png, depth.png, figure.png, fg-mist.png}
 * when available, and falls back to a deliberate, non-humanoid temporary architectural/forest
 * silhouette when assets are not yet provided.
 */
export const DepthScene: React.FC<DepthSceneProps> = ({
  assetFolder,
  beatId,
  reducedMotion,
  interactionRef,
  onAssetStatus,
  onWebGLFailure,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beatRef = useRef<DhruvaBeatId>(beatId);
  const reducedMotionRef = useRef<boolean>(reducedMotion);

  useEffect(() => {
    beatRef.current = beatId;
  }, [beatId]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: window.innerWidth >= 700,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebGLFailure?.();
      return;
    }

    const isMobile = window.innerWidth < 768;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;

    const initialPreset = BEAT_PRESETS[beatRef.current];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialPreset.bgColor);
    const fog = new THREE.FogExp2(initialPreset.fogColor, initialPreset.fogDensity);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 200);
    camera.position.set(...initialPreset.camPos);

    // Track disposable resources cleanly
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
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    // Lighting — restrained indigo contrast with directional key & interactive lantern
    const hemiLight = new THREE.HemisphereLight(initialPreset.fillColor, 0x050812, initialPreset.fillIntensity);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialPreset.keyColor, initialPreset.keyIntensity);
    keyLight.position.set(...initialPreset.keyPos);
    scene.add(keyLight);

    const lanternLight = new THREE.PointLight(0xf0c282, 0, 14, 1.7);
    lanternLight.position.set(0, 1.4, 3.8);
    scene.add(lanternLight);

    // Reflective dark indigo water plane at the base of the scene
    const waterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x061325,
        roughness: 0.18,
        metalness: 0.68,
      }),
    );
    const waterPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(80, 80)), waterMat);
    waterPlane.rotation.x = -Math.PI / 2;
    waterPlane.position.y = -0.35;
    scene.add(waterPlane);

    // Asset stage root (holds GLB, 2.5D depth plane + figure cutout, or temporary silhouette)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    let glbRoot: THREE.Object3D | null = null;
    let figureMesh: THREE.Mesh | null = null;
    let fgMistMesh: THREE.Mesh | null = null;
    let fgMistMat: THREE.MeshBasicMaterial | null = null;

    // Deliberate temporary silhouette (architectural archways + forest grove layers + tiny seated/standing cloak marker — never a generic humanoid)
    const buildTemporarySilhouette = () => {
      const tempGroup = new THREE.Group();
      tempGroup.name = 'temporary-silhouette';

      const darkStoneMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x0d1526,
          roughness: 0.88,
          metalness: 0.12,
        }),
      );
      const midSilhouetteMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x091322,
          roughness: 0.92,
          metalness: 0.08,
        }),
      );
      const warmEdgeMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1d273b,
          emissive: 0x593c22,
          emissiveIntensity: 0.25,
          roughness: 0.75,
        }),
      );

      // Stepped sanctuary plinth rising from the dark water
      const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.8, 6.2, 0.5, 24)), darkStoneMat);
      plinth.position.set(0, -0.15, -1.6);
      tempGroup.add(plinth);

      // Court threshold pillars (recede in Beat 1 as the child steps out)
      const pillarGeo = trackGeo(new THREE.BoxGeometry(0.45, 4.6, 0.45));
      for (const px of [-3.4, 3.4]) {
        const pillar = new THREE.Mesh(pillarGeo, warmEdgeMat);
        pillar.position.set(px, 2.1, -0.6);
        tempGroup.add(pillar);
      }
      const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 0.36, 0.55)), warmEdgeMat);
      lintel.position.set(0, 4.45, -0.6);
      tempGroup.add(lintel);

      // Layered silhouetted Madhuvana trees behind the threshold
      const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.22, 3.2, 7));
      const canopyGeo = trackGeo(new THREE.ConeGeometry(1.4, 3.8, 9));
      const trees: Array<[number, number, number]> = [
        [-4.8, -3.8, 1.3],
        [-2.2, -5.0, 1.6],
        [2.5, -4.8, 1.5],
        [5.1, -3.5, 1.25],
        [0.4, -6.2, 1.75],
      ];
      for (const [tx, tz, sc] of trees) {
        const trunk = new THREE.Mesh(trunkGeo, midSilhouetteMat);
        trunk.position.set(tx, 1.2 * sc, tz);
        trunk.scale.setScalar(sc * 0.7);
        tempGroup.add(trunk);

        const canopy = new THREE.Mesh(canopyGeo, midSilhouetteMat);
        canopy.position.set(tx, 2.9 * sc, tz);
        canopy.scale.set(sc * 0.85, sc, sc * 0.85);
        tempGroup.add(canopy);
      }

      // Abstract small cloaked silhouette (minimalist geometric lantern-bearer silhouette, not a humanoid rig)
      const cloakGeo = trackGeo(new THREE.ConeGeometry(0.36, 1.28, 16));
      const cloakMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x132036,
          emissive: 0x453524,
          emissiveIntensity: 0.35,
          roughness: 0.7,
        }),
      );
      const cloak = new THREE.Mesh(cloakGeo, cloakMat);
      cloak.position.set(0, 0.72, 0.4);
      tempGroup.add(cloak);
      figureMesh = cloak;

      // Soft warm diya / hearth light at the threshold
      const diya = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.09, 12, 10)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xffd79b })),
      );
      diya.position.set(-2.6, 0.45, 0.2);
      tempGroup.add(diya);

      stageGroup.add(tempGroup);
    };

    // Soft foreground mist layer (used in Beat 2 lantern reveal, or from fg-mist.png)
    const createDefaultMistLayer = (mistTexture?: THREE.Texture) => {
      const tex = mistTexture ?? trackTex(createSoftCircleTexture('rgba(165,195,212,0.55)', 'rgba(28,58,82,0.28)'));
      fgMistMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
        }),
      );
      fgMistMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(15, 8.5)), fgMistMat);
      fgMistMesh.position.set(0, 1.5, 2.8);
      scene.add(fgMistMesh);
    };

    // Beat 3: Luminous veena acoustic rings
    const soundRingsGroup = new THREE.Group();
    soundRingsGroup.position.set(0, 1.7, 0.8);
    const soundRingMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 3; i += 1) {
      const rMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xc9dff7,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      soundRingMats.push(rMat);
      const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.55 + i * 0.45, 0.59 + i * 0.45, 48)), rMat);
      soundRingsGroup.add(ring);
    }
    scene.add(soundRingsGroup);

    // Beat 4 & 5: Polar sky dome with rotating constellations + single fixed Pole Star
    const polarVault = new THREE.Group();
    polarVault.position.set(0, 8.2, -12);
    scene.add(polarVault);

    const circleTex = trackTex(createSoftCircleTexture());

    // Single unmoved Pole Star at the exact center of rotation
    const poleStarMat = trackMat(
      new THREE.SpriteMaterial({
        map: circleTex,
        color: 0xf4f8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    const poleStar = new THREE.Sprite(poleStarMat);
    poleStar.scale.set(1.35, 1.35, 1);
    polarVault.add(poleStar);

    // Revolving stars & Saptarishi-like constellation arcs around the Pole Star
    const revolvingStarsGroup = new THREE.Group();
    polarVault.add(revolvingStarsGroup);

    const skyStarCount = isMobile ? 220 : 420;
    const skyStarPos = new Float32Array(skyStarCount * 3);
    for (let i = 0; i < skyStarCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 1.4 + Math.random() * 14.5;
      skyStarPos[i * 3] = Math.cos(angle) * radius;
      skyStarPos[i * 3 + 1] = Math.sin(angle) * radius;
      skyStarPos[i * 3 + 2] = (Math.random() - 0.5) * 4;
    }
    const skyStarGeo = trackGeo(new THREE.BufferGeometry());
    skyStarGeo.setAttribute('position', new THREE.BufferAttribute(skyStarPos, 3));
    const skyStarMat = trackMat(
      new THREE.PointsMaterial({
        color: 0xc8ddff,
        map: circleTex,
        size: 0.34,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    const revolvingStars = new THREE.Points(skyStarGeo, skyStarMat);
    revolvingStarsGroup.add(revolvingStars);

    // Subtle concentric celestial guide arcs around the Pole Star
    const arcMats: THREE.MeshBasicMaterial[] = [];
    for (let r = 1; r <= 3; r += 1) {
      const aMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x7b98c4,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        }),
      );
      arcMats.push(aMat);
      const arc = new THREE.Mesh(trackGeo(new THREE.RingGeometry(r * 2.8, r * 2.8 + 0.025, 72)), aMat);
      revolvingStarsGroup.add(arc);
    }

    // Floating circular atmospheric motes (slow down to stillness in Beat 4)
    const moteCount = isMobile ? 75 : 150;
    const motePos = new Float32Array(moteCount * 3);
    const moteSpeeds = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i += 1) {
      motePos[i * 3] = (Math.random() - 0.5) * 14;
      motePos[i * 3 + 1] = Math.random() * 6.5;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 10;
      moteSpeeds[i] = 0.18 + Math.random() * 0.45;
    }
    const moteGeo = trackGeo(new THREE.BufferGeometry());
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = trackMat(
      new THREE.PointsMaterial({
        color: initialPreset.particleColor,
        map: circleTex,
        size: 0.16,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const motes = new THREE.Points(moteGeo, moteMat);
    scene.add(motes);

    // Probe and load assets from public/assets/<assetFolder>/
    const textureLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();

    void probeDestinationAssets(assetFolder).then(async (manifest) => {
      if (disposed) return;

      if (!manifest.hasAnyRealAsset) {
        buildTemporarySilhouette();
        createDefaultMistLayer();
        onAssetStatus?.(true);
        return;
      }

      onAssetStatus?.(false);

      // Path A: GLB static mesh (island.glb)
      if (manifest.islandGlb) {
        try {
          const gltf = await gltfLoader.loadAsync(manifest.islandGlb);
          if (disposed) return;
          glbRoot = gltf.scene;
          const box = new THREE.Box3().setFromObject(glbRoot);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const scale = 8.5 / maxDim;
          glbRoot.scale.setScalar(scale);
          glbRoot.position.set(-center.x * scale, -box.min.y * scale - 0.3, -center.z * scale - 1.4);
          glbRoot.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            geometries.push(m.geometry);
            if (Array.isArray(m.material)) m.material.forEach((mat) => materials.push(mat));
            else materials.push(m.material);
          });
          stageGroup.add(glbRoot);
        } catch {
          buildTemporarySilhouette();
          onAssetStatus?.(true);
        }
      }

      // Path B: 2.5D displaced plane (scene.png + optional depth.png + figure.png + fg-mist.png)
      if (manifest.scenePng) {
        try {
          const colorTex = trackTex(await textureLoader.loadAsync(manifest.scenePng));
          colorTex.colorSpace = THREE.SRGBColorSpace;

          let depthTex: THREE.Texture | null = null;
          if (manifest.depthPng) {
            depthTex = trackTex(await textureLoader.loadAsync(manifest.depthPng));
            depthTex.colorSpace = THREE.NoColorSpace;
          }

          const segments = isMobile ? 64 : 128;
          const planeGeo = trackGeo(new THREE.PlaneGeometry(14, 7.9, segments, segments));
          const planeMat = trackMat(
            new THREE.MeshStandardMaterial({
              map: colorTex,
              displacementMap: depthTex ?? undefined,
              displacementScale: depthTex ? 1.45 : 0,
              displacementBias: depthTex ? -0.45 : 0,
              roughness: 0.85,
              metalness: 0.05,
            }),
          );
          const depthPlane = new THREE.Mesh(planeGeo, planeMat);
          depthPlane.position.set(0, 2.3, -2.6);
          stageGroup.add(depthPlane);
        } catch {
          if (!glbRoot) {
            buildTemporarySilhouette();
            onAssetStatus?.(true);
          }
        }
      }

      if (manifest.figurePng) {
        try {
          const figTex = trackTex(await textureLoader.loadAsync(manifest.figurePng));
          figTex.colorSpace = THREE.SRGBColorSpace;
          const figMat = trackMat(
            new THREE.MeshStandardMaterial({
              map: figTex,
              transparent: true,
              alphaTest: 0.08,
              roughness: 0.82,
              side: THREE.DoubleSide,
            }),
          );
          const fig = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 3.4)), figMat);
          fig.position.set(0, 1.35, 0.55);
          stageGroup.add(fig);
          figureMesh = fig;
        } catch {
          // optional layer
        }
      }

      if (manifest.fgMistPng) {
        try {
          const mistTex = trackTex(await textureLoader.loadAsync(manifest.fgMistPng));
          mistTex.colorSpace = THREE.SRGBColorSpace;
          createDefaultMistLayer(mistTex);
        } catch {
          createDefaultMistLayer();
        }
      } else {
        createDefaultMistLayer();
      }
    });

    const resize = () => {
      const mobile = window.innerWidth < 768;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);

    // Reusable targets for smooth beat transitions
    const targetBg = new THREE.Color();
    const targetFog = new THREE.Color();
    const targetKey = new THREE.Color();
    const targetFill = new THREE.Color();
    const targetMote = new THREE.Color();
    const desiredCamPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();
    const currentLook = new THREE.Vector3(...initialPreset.camLook);

    let lastTime = 0;
    let elapsed = 0;
    let autoStarAngle = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (document.visibilityState === 'hidden') {
        lastTime = 0;
        return;
      }

      const dt = lastTime === 0 ? 0.016 : Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const beat = beatRef.current;
      const preset = BEAT_PRESETS[beat];
      const state = interactionRef.current;
      const slow = reducedMotionRef.current;

      // Smoothly blend atmosphere, fog, and lighting to the active beat
      targetBg.setHex(preset.bgColor);
      targetFog.setHex(preset.fogColor);
      targetKey.setHex(preset.keyColor);
      targetFill.setHex(preset.fillColor);
      targetMote.setHex(preset.particleColor);

      (scene.background as THREE.Color).lerp(targetBg, dt * 1.8);
      fog.color.lerp(targetFog, dt * 1.8);
      fog.density = THREE.MathUtils.lerp(fog.density, preset.fogDensity, dt * 1.8);
      keyLight.color.lerp(targetKey, dt * 1.8);
      keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, preset.keyIntensity, dt * 1.8);
      keyLight.position.lerp(new THREE.Vector3(...preset.keyPos), dt * 1.8);
      hemiLight.color.lerp(targetFill, dt * 1.8);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, preset.fillIntensity, dt * 1.8);
      moteMat.color.lerp(targetMote, dt * 1.8);

      // Subtle idle motion on GLB or figure cutout (breathing / sway)
      if (glbRoot && !slow) {
        glbRoot.rotation.y = Math.sin(elapsed * 0.25) * 0.035;
      }
      if (figureMesh) {
        const baseY = figureMesh.geometry.type === 'ConeGeometry' ? 0.72 : 1.35;
        figureMesh.position.y = baseY + (slow ? 0 : Math.sin(elapsed * 1.3) * 0.03);
        // In Beat 1, as the visitor follows the child out, the figure moves forward along the path
        const targetZ = beat === 'court' ? 0.4 - state.followProgress * 2.2 : 0.45;
        figureMesh.position.z = THREE.MathUtils.lerp(figureMesh.position.z, targetZ, dt * 2.4);
      }

      // Beat 2: Lantern light tracks pointer & parts the foreground mist veil
      const lanternTargetIntensity = beat === 'madhuvana' ? 4.8 : beat === 'court' ? 1.8 : 0;
      lanternLight.intensity = THREE.MathUtils.lerp(lanternLight.intensity, lanternTargetIntensity, dt * 3);
      lanternLight.position.x = THREE.MathUtils.lerp(lanternLight.position.x, state.pointerX * 4.5, dt * 5);
      lanternLight.position.y = THREE.MathUtils.lerp(lanternLight.position.y, 1.5 - state.pointerY * 1.8, dt * 5);

      if (fgMistMat && fgMistMesh) {
        const targetMistOpacity =
          beat === 'madhuvana' ? Math.max(0.05, 0.72 * (1 - state.mistClearProgress * 0.88)) : 0;
        fgMistMat.opacity = THREE.MathUtils.lerp(fgMistMat.opacity, targetMistOpacity, dt * 2.6);
        fgMistMesh.position.x = -state.pointerX * 0.45;
      }

      // Beat 3: Luminous veena acoustic rings pulse gently
      soundRingMats.forEach((rMat, idx) => {
        const pulse = (elapsed * 0.55 + idx * 0.33) % 1;
        const ring = soundRingsGroup.children[idx];
        if (ring) {
          ring.scale.setScalar(0.75 + pulse * (1.2 + state.soundReachProgress * 0.8));
        }
        const targetOp =
          beat === 'narada' ? Math.sin(pulse * Math.PI) * (0.24 + state.soundReachProgress * 0.35) : 0;
        rMat.opacity = THREE.MathUtils.lerp(rMat.opacity, targetOp, dt * 3.5);
      });

      // Beat 4 & 5: Polar starfield & revolving constellations around the fixed Pole Star
      const starsTargetOp =
        beat === 'polestar' ? 0.92 : beat === 'tapasya' ? state.stillnessProgress * 0.65 : 0.08;
      skyStarMat.opacity = THREE.MathUtils.lerp(skyStarMat.opacity, starsTargetOp, dt * 2.2);
      poleStarMat.opacity = THREE.MathUtils.lerp(
        poleStarMat.opacity,
        beat === 'polestar' ? 1 : beat === 'tapasya' ? state.stillnessProgress * 0.8 : 0,
        dt * 2.2,
      );
      arcMats.forEach((aMat, idx) => {
        aMat.opacity = THREE.MathUtils.lerp(
          aMat.opacity,
          beat === 'polestar' ? 0.14 / (idx + 1) : 0,
          dt * 2.0,
        );
      });

      if (beat === 'tapasya' && !slow) {
        autoStarAngle += dt * (0.04 + state.stillnessProgress * 0.16);
      } else if (beat === 'polestar' && !slow) {
        autoStarAngle += dt * 0.035;
      }
      revolvingStarsGroup.rotation.z = autoStarAngle + state.skyRotation;

      // Floating circular particles — slow down as stillness increases in Beat 4
      const speedScale =
        slow
          ? 0.08
          : beat === 'tapasya'
          ? Math.max(0.03, 1 - state.stillnessProgress * 0.96)
          : 1;
      const posArr = moteGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < moteCount; i += 1) {
        const i3 = i * 3;
        posArr[i3 + 1] += moteSpeeds[i] * dt * speedScale;
        if (posArr[i3 + 1] > 6.5) posArr[i3 + 1] = 0.05;
      }
      moteGeo.attributes.position.needsUpdate = true;

      // Camera framing + cursor/touch parallax + beat-specific motion
      const parallaxX = slow ? 0 : state.pointerX * 0.65;
      const parallaxY = slow ? 0 : -state.pointerY * 0.28;

      let beatPushZ = 0;
      if (beat === 'court') beatPushZ = -state.followProgress * 2.4;
      if (beat === 'tapasya') beatPushZ = -state.stillnessProgress * 1.9;

      desiredCamPos.set(
        preset.camPos[0] + parallaxX,
        preset.camPos[1] + parallaxY,
        preset.camPos[2] + beatPushZ,
      );
      camera.position.lerp(desiredCamPos, 1 - Math.exp(-2.8 * dt));

      desiredLook.set(
        preset.camLook[0] + parallaxX * 0.35,
        preset.camLook[1] + parallaxY * 0.25,
        preset.camLook[2],
      );
      currentLook.lerp(desiredLook, 1 - Math.exp(-2.8 * dt));
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
    };
  }, [assetFolder, interactionRef, onAssetStatus, onWebGLFailure]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 h-full w-full block"
      aria-label="Interactive story environment"
    />
  );
};
