import React, { MutableRefObject, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { DhruvaBeatId } from '../../data/dhruvaExperience';
import { LayersManifest, probeDestinationAssets } from '../../world/destinationAssets';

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
  ambientColor: number;
  ambientIntensity: number;
  keyColor: number;
  keyIntensity: number;
  fireflyColor: number;
  exposure: number;
}

const BEAT_PRESETS: Record<DhruvaBeatId, BeatVisualPreset> = {
  court: {
    bgColor: 0x070b16,
    fogColor: 0x0b101e,
    fogDensity: 0.014,
    ambientColor: 0x9aa9c4,
    ambientIntensity: 0.95,
    keyColor: 0xf0be86,
    keyIntensity: 1.55,
    fireflyColor: 0xf2ca8b,
    exposure: 0.96,
  },
  madhuvana: {
    bgColor: 0x040b15,
    fogColor: 0x071524,
    fogDensity: 0.022,
    ambientColor: 0x7ba4b8,
    ambientIntensity: 0.85,
    keyColor: 0xa6cbe0,
    keyIntensity: 1.25,
    fireflyColor: 0xaee3cf,
    exposure: 0.9,
  },
  narada: {
    bgColor: 0x050a18,
    fogColor: 0x081226,
    fogDensity: 0.015,
    ambientColor: 0x9db8de,
    ambientIntensity: 0.95,
    keyColor: 0xd4e4fa,
    keyIntensity: 1.4,
    fireflyColor: 0xdfeaff,
    exposure: 0.96,
  },
  tapasya: {
    bgColor: 0x040712,
    fogColor: 0x060b18,
    fogDensity: 0.016,
    ambientColor: 0x7d8fae,
    ambientIntensity: 0.82,
    keyColor: 0xe6b27c,
    keyIntensity: 1.35,
    fireflyColor: 0xf0be82,
    exposure: 0.92,
  },
  polestar: {
    bgColor: 0x020611,
    fogColor: 0x030816,
    fogDensity: 0.006,
    ambientColor: 0x6f8ab8,
    ambientIntensity: 0.72,
    keyColor: 0xcce0ff,
    keyIntensity: 1.15,
    fireflyColor: 0xe6f1ff,
    exposure: 0.88,
  },
};

// Diya flame normalized position in the 2752x1536 Dhruva artwork
const DIYA_NORMALIZED: [number, number] = [0.691, 0.768];
const BASE_CAM_Z = 10;
const BASE_FOV = 40;
const OVERSCALE = 1.06;

function createSoftCircleTexture(
  inner = 'rgba(255,255,255,1)',
  mid = 'rgba(215,230,255,0.52)',
): THREE.CanvasTexture {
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
 * Reusable interactive 2.5D story scene renderer.
 * Priority:
 * 1. /assets/<assetFolder>/layers.json -> full-frame transparent layered planes
 *    with exact (depth - 0.5) * k parallax, figure breathing, diya flicker,
 *    drifting mist & fireflies between layers, pointer water ripples, and real 3D pole star.
 * 2. Fallback (only if layers.json is absent): legacy island.glb / scene.png or
 *    a clearly-flagged TEMPORARY ASSET silhouette.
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
    renderer.toneMappingExposure = BEAT_PRESETS[beatRef.current].exposure;

    const initialPreset = BEAT_PRESETS[beatRef.current];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialPreset.bgColor);
    const fog = new THREE.FogExp2(initialPreset.fogColor, initialPreset.fogDensity);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.1, 150);
    camera.position.set(0, 0, BASE_CAM_Z);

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

    // Lighting — restrained night indigo with warm diya contrast
    const ambientLight = new THREE.AmbientLight(initialPreset.ambientColor, initialPreset.ambientIntensity);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(initialPreset.keyColor, initialPreset.keyIntensity);
    keyLight.position.set(-2.5, 4.5, 8);
    scene.add(keyLight);

    // Beat 2 interactive lantern light
    const lanternLight = new THREE.PointLight(0xf2c588, 0, 12, 1.6);
    lanternLight.position.set(0, 0, 2.2);
    scene.add(lanternLight);

    // Warm flickering diya point light + soft flame sprite (aligned to fg-canopy)
    const diyaLight = new THREE.PointLight(0xffa84a, 0, 6.5, 1.8);
    scene.add(diyaLight);

    const warmGlowTex = trackTex(
      createSoftCircleTexture('rgba(255,232,168,0.95)', 'rgba(255,158,64,0.38)'),
    );
    const diyaFlameMat = trackMat(
      new THREE.SpriteMaterial({
        map: warmGlowTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const diyaFlameSprite = new THREE.Sprite(diyaFlameMat);
    diyaFlameSprite.scale.set(0.55, 0.65, 1);
    scene.add(diyaFlameSprite);

    const circleTex = trackTex(createSoftCircleTexture());

    // Stage group holding the layered planes (or temporary fallback)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    interface LayeredPlaneEntry {
      mesh: THREE.Mesh;
      depth: number;
      zOffset: number;
      isFigure: boolean;
      isCanopy: boolean;
      isPlate: boolean;
    }

    let layeredPlanes: LayeredPlaneEntry[] = [];
    let activeManifest: LayersManifest | null = null;
    let artAspect = 2752 / 1536;
    let planeWorldW = 14;
    let planeWorldH = 14 / artAspect;
    let starNorm: [number, number] = [0.192, 0.138];
    let usingLayeredStack = false;
    let fallbackGroup: THREE.Group | null = null;

    const computeCoverDimensions = () => {
      const visH = 2 * BASE_CAM_Z * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2));
      const visW = visH * camera.aspect;
      let baseW: number;
      let baseH: number;
      if (camera.aspect >= artAspect) {
        baseW = visW;
        baseH = visW / artAspect;
      } else {
        baseH = visH;
        baseW = visH * artAspect;
      }
      planeWorldW = baseW * OVERSCALE;
      planeWorldH = baseH * OVERSCALE;

      for (const entry of layeredPlanes) {
        const perspMatch = (BASE_CAM_Z - entry.zOffset) / BASE_CAM_Z;
        entry.mesh.scale.set(planeWorldW * perspMatch, planeWorldH * perspMatch, 1);
      }
    };

    // Real 3D Pole Star object (faceted octahedron core + crossed 3D rays + soft halo)
    const poleStarGroup = new THREE.Group();
    scene.add(poleStarGroup);

    const starCoreMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        fog: false,
      }),
    );
    const starCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.085, 0)), starCoreMat);
    poleStarGroup.add(starCore);

    const starRayMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xdcebff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    const vRay = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.04, 0)), starRayMat);
    vRay.scale.set(0.45, 5.2, 0.45);
    poleStarGroup.add(vRay);

    const hRay = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.04, 0)), starRayMat);
    hRay.scale.set(4.4, 0.45, 0.45);
    poleStarGroup.add(hRay);

    const starHaloMat = trackMat(
      new THREE.SpriteMaterial({
        map: circleTex,
        color: 0xdbeaff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    const starHalo = new THREE.Sprite(starHaloMat);
    starHalo.scale.set(0.9, 0.9, 1);
    poleStarGroup.add(starHalo);

    // Revolving constellations centered around the real 3D Pole Star (visible in Beats 4 & 5)
    const revolvingStarsGroup = new THREE.Group();
    poleStarGroup.add(revolvingStarsGroup);

    const skyStarCount = isMobile ? 180 : 340;
    const skyStarPos = new Float32Array(skyStarCount * 3);
    for (let i = 0; i < skyStarCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 0.75 + Math.random() * 8.5;
      skyStarPos[i * 3] = Math.cos(angle) * radius;
      skyStarPos[i * 3 + 1] = Math.sin(angle) * radius;
      skyStarPos[i * 3 + 2] = -0.05;
    }
    const skyStarGeo = trackGeo(new THREE.BufferGeometry());
    skyStarGeo.setAttribute('position', new THREE.BufferAttribute(skyStarPos, 3));
    const skyStarMat = trackMat(
      new THREE.PointsMaterial({
        color: 0xcbe0ff,
        map: circleTex,
        size: 0.16,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    revolvingStarsGroup.add(new THREE.Points(skyStarGeo, skyStarMat));

    const arcMats: THREE.MeshBasicMaterial[] = [];
    for (let r = 1; r <= 3; r += 1) {
      const aMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x8ba8d4,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          fog: false,
        }),
      );
      arcMats.push(aMat);
      revolvingStarsGroup.add(new THREE.Mesh(trackGeo(new THREE.RingGeometry(r * 1.45, r * 1.45 + 0.012, 72)), aMat));
    }

    // Drifting mist puffs layered between island-layer (z=-0.16) and figure-layer (z=0.04)
    const mistTex = trackTex(
      createSoftCircleTexture('rgba(165,196,214,0.34)', 'rgba(42,76,104,0.14)'),
    );
    const mistPuffs: Array<{
      sprite: THREE.Sprite;
      mat: THREE.SpriteMaterial;
      baseX: number;
      baseY: number;
      speed: number;
      phase: number;
      baseOpacity: number;
    }> = [];
    const mistCount = isMobile ? 6 : 10;
    for (let i = 0; i < mistCount; i += 1) {
      const mat = trackMat(
        new THREE.SpriteMaterial({
          map: mistTex,
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        }),
      );
      const sprite = new THREE.Sprite(mat);
      const bx = (i / mistCount - 0.5) * 14;
      const by = -0.75 + (Math.random() - 0.5) * 2.2;
      sprite.position.set(bx, by, -0.06 + (i % 3) * 0.03);
      const sc = 3.2 + Math.random() * 2.8;
      sprite.scale.set(sc * 1.8, sc * 0.75, 1);
      scene.add(sprite);
      mistPuffs.push({
        sprite,
        mat,
        baseX: bx,
        baseY: by,
        speed: 0.14 + Math.random() * 0.18,
        phase: Math.random() * Math.PI * 2,
        baseOpacity: 0.16 + Math.random() * 0.14,
      });
    }

    // Drifting fireflies between layers (slowing nearly to stillness in Beat 4 Tapasya)
    const fireflyCount = isMobile ? 36 : 70;
    const fireflyPos = new Float32Array(fireflyCount * 3);
    const fireflyBase = new Float32Array(fireflyCount * 3);
    const fireflyPhase = new Float32Array(fireflyCount);
    const fireflySpeed = new Float32Array(fireflyCount);
    for (let i = 0; i < fireflyCount; i += 1) {
      const i3 = i * 3;
      const x = (Math.random() - 0.5) * 12;
      const y = (Math.random() - 0.5) * 6.5;
      const z = -0.12 + Math.random() * 0.42; // between island, figure, and canopy
      fireflyPos[i3] = x;
      fireflyPos[i3 + 1] = y;
      fireflyPos[i3 + 2] = z;
      fireflyBase[i3] = x;
      fireflyBase[i3 + 1] = y;
      fireflyBase[i3 + 2] = z;
      fireflyPhase[i] = Math.random() * Math.PI * 2;
      fireflySpeed[i] = 0.25 + Math.random() * 0.55;
    }
    const fireflyGeo = trackGeo(new THREE.BufferGeometry());
    fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPos, 3));
    const fireflyMat = trackMat(
      new THREE.PointsMaterial({
        color: initialPreset.fireflyColor,
        map: circleTex,
        size: 0.13,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
    scene.add(fireflies);

    // Beat 3: Luminous veena acoustic rings
    const soundRingsGroup = new THREE.Group();
    soundRingsGroup.position.set(0.8, 0.3, 0.35);
    const soundRingMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 3; i += 1) {
      const rMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xd0e3fa,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      soundRingMats.push(rMat);
      soundRingsGroup.add(new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.35 + i * 0.3, 0.375 + i * 0.3, 48)), rMat));
    }
    scene.add(soundRingsGroup);

    // Pointer-reactive water ripples on the water area of plate.png
    const rippleGeo = trackGeo(new THREE.RingGeometry(0.06, 0.085, 36));
    const activeRipples: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      age: number;
      maxAge: number;
      maxScale: number;
    }> = [];
    let lastRippleTime = 0;
    let prevPointerX = 0;
    let prevPointerY = 0;

    const spawnWaterRipple = (worldX: number, worldY: number) => {
      const mat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x9bc4de,
          transparent: true,
          opacity: 0.34,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.position.set(worldX, worldY, -0.22);
      mesh.scale.set(0.3, 0.1, 1); // foreshortened water ellipse
      scene.add(mesh);
      activeRipples.push({ mesh, mat, age: 0, maxAge: 2.1, maxScale: 4.5 });
      while (activeRipples.length > 18) {
        const old = activeRipples.shift();
        if (old) {
          scene.remove(old.mesh);
          old.mat.dispose();
        }
      }
    };

    // Temporary silhouette fallback (used ONLY when layers.json and legacy assets are missing)
    const buildTemporarySilhouette = () => {
      const tempGroup = new THREE.Group();
      const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0d1526, roughness: 0.88 }));
      const canopyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x091624, roughness: 0.92 }));

      const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.2, 5.2, 0.45, 24)), stoneMat);
      plinth.position.set(0, -1.6, -1.5);
      tempGroup.add(plinth);

      for (const px of [-2.8, 2.8]) {
        const pillar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 3.8, 0.36)), stoneMat);
        pillar.position.set(px, 0.2, -1.2);
        tempGroup.add(pillar);
      }
      const canopy = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.0, 3.6, 10)), canopyMat);
      canopy.position.set(2.4, 0.6, -2.5);
      tempGroup.add(canopy);

      stageGroup.add(tempGroup);
      fallbackGroup = tempGroup;
    };

    // Load assets: layers.json is source of truth
    const texLoader = new THREE.TextureLoader();

    void probeDestinationAssets(assetFolder).then(async (manifest) => {
      if (disposed) return;

      // 1. Layered path from layers.json (ignores old scene/depth/figure/mist)
      if (manifest.layers) {
        activeManifest = manifest.layers;
        const [fw, fh] = manifest.layers.frameSize;
        if (fw > 0 && fh > 0) artAspect = fw / fh;
        if (manifest.layers.star3D?.normalized) {
          starNorm = manifest.layers.star3D.normalized;
        }

        const unitPlane = trackGeo(new THREE.PlaneGeometry(1, 1));
        const layersList = manifest.layers.layers_back_to_front;

        try {
          const loadedTextures = await Promise.all(
            layersList.map(async (layer) => {
              const tex = await texLoader.loadAsync(`${manifest.basePath}/${layer.file}`);
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              return trackTex(tex);
            }),
          );
          if (disposed) return;

          const zStart = -0.3;
          const zStep = 0.16;

          layeredPlanes = layersList.map((spec, idx) => {
            const zOffset = zStart + idx * zStep;
            const isPlate = idx === 0 || spec.file.includes('plate');
            const isFigure = spec.file.includes('figure');
            const isCanopy = spec.file.includes('canopy');

            const mat = trackMat(
              new THREE.MeshStandardMaterial({
                map: loadedTextures[idx],
                transparent: !isPlate,
                depthWrite: isPlate,
                roughness: 0.92,
                metalness: 0.02,
              }),
            );
            const mesh = new THREE.Mesh(unitPlane, mat);
            mesh.position.set(0, 0, zOffset);
            mesh.renderOrder = idx;
            stageGroup.add(mesh);

            return {
              mesh,
              depth: spec.suggestedDepth,
              zOffset,
              isFigure,
              isCanopy,
              isPlate,
            };
          });

          usingLayeredStack = true;
          computeCoverDimensions();
          onAssetStatus?.(false);
          return;
        } catch {
          // Fall through to temporary silhouette if layer textures fail
        }
      }

      // 2. Fallback only when layers.json is absent
      if (manifest.islandGlb) {
        try {
          const gltf = await new GLTFLoader().loadAsync(manifest.islandGlb);
          if (disposed) return;
          stageGroup.add(gltf.scene);
          onAssetStatus?.(false);
          return;
        } catch {
          // Fall through
        }
      }

      buildTemporarySilhouette();
      onAssetStatus?.(true);
    });

    const resize = () => {
      const mobile = window.innerWidth < 768;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.75));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      if (usingLayeredStack) computeCoverDimensions();
    };
    resize();
    window.addEventListener('resize', resize);

    const targetBg = new THREE.Color();
    const targetFog = new THREE.Color();
    const targetAmb = new THREE.Color();
    const targetKey = new THREE.Color();
    const targetFirefly = new THREE.Color();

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

      // Smooth beat mood & lighting transitions
      targetBg.setHex(preset.bgColor);
      targetFog.setHex(preset.fogColor);
      targetAmb.setHex(preset.ambientColor);
      targetKey.setHex(preset.keyColor);
      targetFirefly.setHex(preset.fireflyColor);

      (scene.background as THREE.Color).lerp(targetBg, dt * 1.8);
      fog.color.lerp(targetFog, dt * 1.8);
      fog.density = THREE.MathUtils.lerp(fog.density, preset.fogDensity, dt * 1.8);
      ambientLight.color.lerp(targetAmb, dt * 1.8);
      ambientLight.intensity = THREE.MathUtils.lerp(ambientLight.intensity, preset.ambientIntensity, dt * 1.8);
      keyLight.color.lerp(targetKey, dt * 1.8);
      keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, preset.keyIntensity, dt * 1.8);
      fireflyMat.color.lerp(targetFirefly, dt * 1.8);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, preset.exposure, dt * 1.8);

      // Gentle auto-sway + pointer/touch parallax (k ≈ 20px at 1376 wide)
      const autoSwayX = slow ? 0 : Math.sin(elapsed * 0.36) * 0.22;
      const autoSwayY = slow ? 0 : Math.cos(elapsed * 0.27) * 0.14;
      const px = THREE.MathUtils.clamp(state.pointerX * 0.85 + autoSwayX, -1.15, 1.15);
      const py = THREE.MathUtils.clamp(state.pointerY * 0.75 + autoSwayY, -1.15, 1.15);

      const kWorld = (20 / 1376) * planeWorldW * 2; // ~20px at 1376px wide across depth 0..1
      let plateShiftX = 0;
      let plateShiftY = 0;
      let canopyShiftX = 0;
      let canopyShiftY = 0;

      for (const entry of layeredPlanes) {
        const factor = entry.depth - 0.5;
        const perspMatch = (BASE_CAM_Z - entry.zOffset) / BASE_CAM_Z;
        const shiftX = factor * kWorld * px * perspMatch;
        const shiftY = -factor * kWorld * 0.62 * py * perspMatch;

        entry.mesh.position.x = shiftX;
        entry.mesh.position.y = shiftY;

        if (entry.isPlate) {
          plateShiftX = shiftX;
          plateShiftY = shiftY;
        }
        if (entry.isCanopy) {
          canopyShiftX = shiftX;
          canopyShiftY = shiftY;
        }

        // Idle breathing on figure-layer (scaleY ±0.6%)
        if (entry.isFigure) {
          const breath = slow ? 0 : Math.sin(elapsed * 1.45) * 0.006;
          const baseW = planeWorldW * perspMatch;
          const baseH = planeWorldH * perspMatch;
          entry.mesh.scale.set(baseW, baseH * (1 + breath), 1);
          // Slight anchor compensation so seated base remains grounded on roots
          entry.mesh.position.y = shiftY + breath * baseH * 0.22;
        }
      }

      if (fallbackGroup && !slow) {
        fallbackGroup.rotation.y = px * 0.08;
      }

      // Diya flame flicker + warm point light aligned over the diya on fg-canopy
      if (usingLayeredStack) {
        const canopyPersp = (BASE_CAM_Z - 0.18) / BASE_CAM_Z;
        const diyaX = (DIYA_NORMALIZED[0] - 0.5) * planeWorldW * canopyPersp + canopyShiftX;
        const diyaY = (0.5 - DIYA_NORMALIZED[1]) * planeWorldH * canopyPersp + canopyShiftY;
        const flicker = slow
          ? 1
          : 0.88 +
            0.1 * Math.sin(elapsed * 9.3) +
            0.06 * Math.sin(elapsed * 16.7 + 1.1) +
            0.04 * Math.cos(elapsed * 23.4);

        diyaLight.position.set(diyaX, diyaY + 0.08, 0.85);
        diyaLight.intensity = (beat === 'polestar' ? 1.2 : 3.2) * flicker;

        diyaFlameSprite.position.set(diyaX, diyaY + 0.03, 0.24);
        diyaFlameMat.opacity = (beat === 'polestar' ? 0.28 : 0.62) * flicker;
        diyaFlameSprite.scale.set(0.48 * flicker, 0.58 * flicker, 1);
      }

      // Real 3D Pole Star at star3D.normalized from layers.json (tracks plate depth 0.0)
      const platePersp = (BASE_CAM_Z + 0.3) / BASE_CAM_Z;
      const starX = (starNorm[0] - 0.5) * planeWorldW * platePersp + plateShiftX;
      const starY = (0.5 - starNorm[1]) * planeWorldH * platePersp + plateShiftY;
      poleStarGroup.position.set(starX, starY, -0.22);

      const starPulse = slow ? 1 : 0.92 + 0.12 * Math.sin(elapsed * 2.1);
      const starBoost = beat === 'polestar' ? 1.45 : beat === 'tapasya' ? 1 + state.stillnessProgress * 0.35 : 1;
      starCore.rotation.y += dt * (slow ? 0.1 : 0.45);
      starCore.rotation.z += dt * (slow ? 0.05 : 0.25);
      starCore.scale.setScalar(starBoost * starPulse);
      vRay.scale.set(0.45 * starBoost, 5.2 * starBoost * starPulse, 0.45 * starBoost);
      hRay.scale.set(4.4 * starBoost * starPulse, 0.45 * starBoost, 0.45 * starBoost);
      starHalo.scale.setScalar(0.95 * starBoost * starPulse);

      // Revolving constellations around the real 3D Pole Star (Beats 4 & 5)
      const starsTargetOp =
        beat === 'polestar' ? 0.92 : beat === 'tapasya' ? state.stillnessProgress * 0.65 : 0.12;
      skyStarMat.opacity = THREE.MathUtils.lerp(skyStarMat.opacity, starsTargetOp, dt * 2.2);
      arcMats.forEach((aMat, idx) => {
        aMat.opacity = THREE.MathUtils.lerp(
          aMat.opacity,
          beat === 'polestar' ? 0.16 / (idx + 1) : 0,
          dt * 2.0,
        );
      });
      if (beat === 'tapasya' && !slow) {
        autoStarAngle += dt * (0.04 + state.stillnessProgress * 0.16);
      } else if (beat === 'polestar' && !slow) {
        autoStarAngle += dt * 0.035;
      }
      revolvingStarsGroup.rotation.z = autoStarAngle + state.skyRotation;

      // Drifting mist between layers (extra veil in Beat 2 Madhuvana cleared by pointer lantern)
      const mistBeatMult =
        beat === 'madhuvana' ? Math.max(0.18, 1.55 * (1 - state.mistClearProgress * 0.8)) : 0.55;
      for (const puff of mistPuffs) {
        if (!slow) {
          puff.sprite.position.x = puff.baseX + Math.sin(elapsed * puff.speed + puff.phase) * 1.4;
          puff.sprite.position.y = puff.baseY + Math.cos(elapsed * puff.speed * 0.7 + puff.phase) * 0.25;
        }
        puff.mat.opacity = THREE.MathUtils.lerp(puff.mat.opacity, puff.baseOpacity * mistBeatMult, dt * 2.4);
      }

      // Beat 2 lantern light tracks pointer
      lanternLight.intensity = THREE.MathUtils.lerp(
        lanternLight.intensity,
        beat === 'madhuvana' ? 4.2 : 0,
        dt * 3,
      );
      lanternLight.position.x = THREE.MathUtils.lerp(lanternLight.position.x, state.pointerX * (planeWorldW * 0.42), dt * 5);
      lanternLight.position.y = THREE.MathUtils.lerp(lanternLight.position.y, -state.pointerY * (planeWorldH * 0.42), dt * 5);

      // Drifting fireflies between layers (slow nearly to stillness in Beat 4 Tapasya)
      const fireflySpeedScale =
        slow ? 0.08 : beat === 'tapasya' ? Math.max(0.03, 1 - state.stillnessProgress * 0.96) : 1;
      const fArr = fireflyGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < fireflyCount; i += 1) {
        const i3 = i * 3;
        fireflyPhase[i] += dt * fireflySpeed[i] * fireflySpeedScale;
        fArr[i3] = fireflyBase[i3] + Math.sin(fireflyPhase[i]) * 0.45;
        fArr[i3 + 1] = fireflyBase[i3 + 1] + Math.cos(fireflyPhase[i] * 0.8) * 0.32;
      }
      fireflyGeo.attributes.position.needsUpdate = true;

      // Beat 3 veena acoustic rings
      soundRingMats.forEach((rMat, idx) => {
        const pulse = (elapsed * 0.55 + idx * 0.33) % 1;
        const ring = soundRingsGroup.children[idx];
        if (ring) ring.scale.setScalar(0.75 + pulse * (1.2 + state.soundReachProgress * 0.75));
        const targetOp =
          beat === 'narada' ? Math.sin(pulse * Math.PI) * (0.24 + state.soundReachProgress * 0.35) : 0;
        rMat.opacity = THREE.MathUtils.lerp(rMat.opacity, targetOp, dt * 3.5);
      });

      // Pointer-reactive water ripples on the water area of plate.png (lower-left water region)
      const ptrMoved = Math.hypot(state.pointerX - prevPointerX, state.pointerY - prevPointerY);
      prevPointerX = state.pointerX;
      prevPointerY = state.pointerY;
      const normPtrX = state.pointerX * 0.5 + 0.5;
      const normPtrY = state.pointerY * 0.5 + 0.5;
      if (
        usingLayeredStack &&
        !slow &&
        ptrMoved > 0.015 &&
        now - lastRippleTime > 260 &&
        normPtrY > 0.54 &&
        normPtrX < 0.62
      ) {
        lastRippleTime = now;
        const rwX = (normPtrX - 0.5) * planeWorldW * platePersp + plateShiftX;
        const rwY = (0.5 - normPtrY) * planeWorldH * platePersp + plateShiftY;
        spawnWaterRipple(rwX, rwY);
      }

      for (let i = activeRipples.length - 1; i >= 0; i -= 1) {
        const r = activeRipples[i];
        r.age += dt;
        if (r.age >= r.maxAge) {
          scene.remove(r.mesh);
          r.mat.dispose();
          activeRipples.splice(i, 1);
          continue;
        }
        const p = r.age / r.maxAge;
        const s = 0.3 + p * r.maxScale;
        r.mesh.scale.set(s, s * 0.28, 1);
        r.mat.opacity = 0.32 * (1 - p);
      }

      // Camera framing per beat (subtle push-in on Court & Tapasya, tilt toward 3D Pole Star on Beat 5)
      let targetCamZ = BASE_CAM_Z;
      let targetCamX = 0;
      let targetCamY = 0;
      if (beat === 'court') {
        targetCamZ = BASE_CAM_Z - state.followProgress * 0.55;
      } else if (beat === 'tapasya') {
        targetCamZ = BASE_CAM_Z - state.stillnessProgress * 0.72;
        targetCamX = state.stillnessProgress * 0.35;
      } else if (beat === 'polestar') {
        targetCamZ = BASE_CAM_Z - 0.45;
        targetCamX = starX * 0.35;
        targetCamY = starY * 0.35;
      }

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, dt * 2.2);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, dt * 2.2);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, dt * 2.2);
      camera.lookAt(camera.position.x * 0.4, camera.position.y * 0.4, 0);

      renderer.render(scene, camera);
    };

    // Keep reference to manifest for debugging if needed
    void activeManifest;
    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      activeRipples.forEach(({ mesh, mat }) => {
        scene.remove(mesh);
        mat.dispose();
      });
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
