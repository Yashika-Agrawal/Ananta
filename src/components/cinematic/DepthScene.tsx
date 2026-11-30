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
  ambientColor: number;
  ambientIntensity: number;
  keyColor: number;
  keyIntensity: number;
  fireflyColor: number;
  exposure: number;
}

// Raised exposure & balanced ambient so the painted indigo layers read clearly on normal monitors
const BEAT_PRESETS: Record<DhruvaBeatId, BeatVisualPreset> = {
  court: {
    bgColor: 0x080d1a,
    fogColor: 0x0d1324,
    fogDensity: 0.011,
    ambientColor: 0xb2c2dc,
    ambientIntensity: 1.24,
    keyColor: 0xf4c794,
    keyIntensity: 1.72,
    fireflyColor: 0xf5d199,
    exposure: 1.22,
  },
  madhuvana: {
    bgColor: 0x050d1a,
    fogColor: 0x081829,
    fogDensity: 0.018,
    ambientColor: 0x95bdd0,
    ambientIntensity: 1.15,
    keyColor: 0xb8d9eb,
    keyIntensity: 1.48,
    fireflyColor: 0xb7ead6,
    exposure: 1.18,
  },
  narada: {
    bgColor: 0x060c1d,
    fogColor: 0x0a152c,
    fogDensity: 0.012,
    ambientColor: 0xb4ccf0,
    ambientIntensity: 1.24,
    keyColor: 0xdfecff,
    keyIntensity: 1.62,
    fireflyColor: 0xe8f1ff,
    exposure: 1.22,
  },
  tapasya: {
    bgColor: 0x050916,
    fogColor: 0x080e1f,
    fogDensity: 0.013,
    ambientColor: 0x9aaec9,
    ambientIntensity: 1.12,
    keyColor: 0xedc08e,
    keyIntensity: 1.56,
    fireflyColor: 0xf5c890,
    exposure: 1.18,
  },
  polestar: {
    bgColor: 0x030816,
    fogColor: 0x040b1d,
    fogDensity: 0.005,
    ambientColor: 0x8ea8d4,
    ambientIntensity: 1.06,
    keyColor: 0xd8e8ff,
    keyIntensity: 1.4,
    fireflyColor: 0xeef5ff,
    exposure: 1.16,
  },
};

const DIYA_NORMALIZED: [number, number] = [0.691, 0.768];
const BASE_CAM_Z = 10;
const BASE_FOV = 40;
const OVERSCALE = 1.1;

function createSoftCircleTexture(
  inner = 'rgba(255,255,255,1)',
  mid = 'rgba(215,230,255,0.52)',
): THREE.CanvasTexture {
  const size = 128;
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
 * Clean 256x256 pole star texture: smooth radial glow + razor-thin 4-point flare,
 * zero center box/square artifact.
 */
function createPoleStarTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // 1. Wide soft atmospheric halo
    const halo = ctx.createRadialGradient(half, half, 0, half, half, half);
    halo.addColorStop(0, 'rgba(255, 255, 255, 1)');
    halo.addColorStop(0.08, 'rgba(240, 248, 255, 0.82)');
    halo.addColorStop(0.22, 'rgba(195, 222, 255, 0.34)');
    halo.addColorStop(0.52, 'rgba(145, 185, 240, 0.08)');
    halo.addColorStop(1, 'rgba(145, 185, 240, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size, size);

    // 2. Thin four-point diffraction spikes fading smoothly to 0 before edges
    const drawSpike = (angle: number, length: number, halfWidth: number) => {
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(angle);
      const grad = ctx.createLinearGradient(-length, 0, length, 0);
      grad.addColorStop(0, 'rgba(220, 238, 255, 0)');
      grad.addColorStop(0.38, 'rgba(235, 246, 255, 0.38)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(0.62, 'rgba(235, 246, 255, 0.38)');
      grad.addColorStop(1, 'rgba(220, 238, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, length, halfWidth, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawSpike(0, half * 0.92, 1.8);
    drawSpike(Math.PI / 2, half * 0.96, 1.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.premultiplyAlpha = false;
  return tex;
}

/** Soft elliptical contact shadow / waterline foam ribbon texture. */
function createEllipticalBandTexture(inner: string, mid: string): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.scale(1, h / w);
    const grad = ctx.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, mid);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, w);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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
  const callbacksRef = useRef({ onAssetStatus, onWebGLFailure });

  useEffect(() => {
    callbacksRef.current = { onAssetStatus, onWebGLFailure };
  }, [onAssetStatus, onWebGLFailure]);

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
      callbacksRef.current.onWebGLFailure?.();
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

    const ambientLight = new THREE.AmbientLight(initialPreset.ambientColor, initialPreset.ambientIntensity);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(initialPreset.keyColor, initialPreset.keyIntensity);
    keyLight.position.set(-2.5, 4.5, 8);
    scene.add(keyLight);

    const lanternLight = new THREE.PointLight(0xf2c588, 0, 12, 1.6);
    lanternLight.position.set(0, 0, 2.2);
    scene.add(lanternLight);

    // Warm flickering diya point light + flame glow
    const diyaLight = new THREE.PointLight(0xffad52, 0, 7.0, 1.7);
    scene.add(diyaLight);

    const warmGlowTex = trackTex(
      createSoftCircleTexture('rgba(255,235,176,0.95)', 'rgba(255,160,66,0.4)'),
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
    const poleStarTex = trackTex(createPoleStarTexture());

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    interface LayeredPlaneEntry {
      mesh: THREE.Mesh;
      depth: number;
      zOffset: number;
      isFigure: boolean;
      isCanopy: boolean;
      isPlate: boolean;
      isIsland: boolean;
    }

    let layeredPlanes: LayeredPlaneEntry[] = [];
    let artAspect = 2752 / 1536;
    let planeWorldW = 14;
    let planeWorldH = 14 / artAspect;
    let starNorm: [number, number] = [0.192, 0.138];
    let islandCenterNormX = 0.346;
    let islandWidthNorm = 0.417;
    let islandWaterlineNormY = 0.612;
    let usingLayeredStack = false;
    let fallbackGroup: THREE.Group | null = null;

    // Island grounding elements (contact shadow, thin waterline mist/foam, faint water reflection)
    const islandGroundingGroup = new THREE.Group();
    islandGroundingGroup.visible = false;
    scene.add(islandGroundingGroup);

    const contactShadowTex = trackTex(
      createEllipticalBandTexture('rgba(3, 8, 18, 0.72)', 'rgba(5, 12, 24, 0.36)'),
    );
    const contactShadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    const contactShadowMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1, 1)), contactShadowMat);
    contactShadowMesh.position.z = -0.175;
    contactShadowMesh.renderOrder = 1;
    islandGroundingGroup.add(contactShadowMesh);

    const waterlineMistTex = trackTex(
      createEllipticalBandTexture('rgba(195, 220, 236, 0.38)', 'rgba(130, 168, 194, 0.14)'),
    );
    const waterlineMistMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: waterlineMistTex,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const waterlineMistMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1, 1)), waterlineMistMat);
    waterlineMistMesh.position.z = -0.155;
    waterlineMistMesh.renderOrder = 1;
    islandGroundingGroup.add(waterlineMistMesh);

    let islandReflectionMesh: THREE.Mesh | null = null;
    let islandReflectionMat: THREE.MeshBasicMaterial | null = null;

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

      // Size island grounding shadow & foam relative to the island crop width
      const islandPersp = (BASE_CAM_Z + 0.14) / BASE_CAM_Z;
      const islW = planeWorldW * islandWidthNorm * islandPersp;
      contactShadowMesh.scale.set(islW * 0.96, islW * 0.12, 1);
      waterlineMistMesh.scale.set(islW * 1.08, islW * 0.085, 1);
      if (islandReflectionMesh) {
        islandReflectionMesh.scale.set(
          planeWorldW * islandPersp,
          -planeWorldH * islandPersp * 0.42,
          1,
        );
      }
    };

    // Clean 3D Pole Star (soft glow + thin 4-point flare, NO square center artifact)
    const poleStarGroup = new THREE.Group();
    scene.add(poleStarGroup);

    const poleStarMat = trackMat(
      new THREE.SpriteMaterial({
        map: poleStarTex,
        color: 0xf4f9ff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    const poleStarSprite = new THREE.Sprite(poleStarMat);
    poleStarSprite.scale.set(1.05, 1.05, 1);
    poleStarGroup.add(poleStarSprite);

    // Revolving constellations centered on the Pole Star (Beats 4 & 5)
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

    // Drifting fireflies between layers
    const fireflyCount = isMobile ? 36 : 70;
    const fireflyPos = new Float32Array(fireflyCount * 3);
    const fireflyBase = new Float32Array(fireflyCount * 3);
    const fireflyPhase = new Float32Array(fireflyCount);
    const fireflySpeed = new Float32Array(fireflyCount);
    for (let i = 0; i < fireflyCount; i += 1) {
      const i3 = i * 3;
      const x = (Math.random() - 0.5) * 12;
      const y = (Math.random() - 0.5) * 6.5;
      const z = -0.12 + Math.random() * 0.42;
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
        opacity: 0.74,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(new THREE.Points(fireflyGeo, fireflyMat));

    // Beat 3 luminous veena acoustic rings
    const soundRingsGroup = new THREE.Group();
    soundRingsGroup.position.set(0.8, 0.3, 0.35);
    const soundRingMats: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 3; i += 1) {
      const rMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xd4e6fc,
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

    // Pointer-reactive water ripples on plate.png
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
          color: 0xa4cee8,
          transparent: true,
          opacity: 0.36,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.position.set(worldX, worldY, -0.22);
      mesh.scale.set(0.3, 0.1, 1);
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

    const buildTemporarySilhouette = () => {
      const tempGroup = new THREE.Group();
      const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0d1526, roughness: 0.88 }));
      const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.2, 5.2, 0.45, 24)), stoneMat);
      plinth.position.set(0, -1.6, -1.5);
      tempGroup.add(plinth);
      stageGroup.add(tempGroup);
      fallbackGroup = tempGroup;
    };

    const texLoader = new THREE.TextureLoader();

    void probeDestinationAssets(assetFolder).then(async (manifest) => {
      if (disposed) return;

      if (manifest.layers) {
        const [fw, fh] = manifest.layers.frameSize;
        if (fw > 0 && fh > 0) artAspect = fw / fh;
        if (manifest.layers.star3D?.normalized) {
          starNorm = manifest.layers.star3D.normalized;
        }
        const crop = manifest.layers.cropped_sprite_for_ocean_view?.cropBoxIn2xPx;
        if (crop && fw > 0 && fh > 0) {
          islandCenterNormX = (crop.x + crop.w * 0.5) / fw;
          islandWidthNorm = crop.w / fw;
          islandWaterlineNormY = (crop.y + crop.h * 0.96) / fh;
        }

        const unitPlane = trackGeo(new THREE.PlaneGeometry(1, 1));
        const layersList = manifest.layers.layers_back_to_front;

        try {
          const loadedTextures = await Promise.all(
            layersList.map(async (layer) => {
              const tex = await texLoader.loadAsync(`${manifest.basePath}/${layer.file}`);
              if (disposed) {
                tex.dispose();
                return null;
              }
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.minFilter = THREE.LinearMipmapLinearFilter;
              tex.magFilter = THREE.LinearFilter;
              return trackTex(tex);
            }),
          );
          if (disposed || loadedTextures.some((t) => t === null)) return;
          const validTextures = loadedTextures as THREE.Texture[];

          const zStart = -0.3;
          const zStep = 0.16;

          layeredPlanes = layersList.map((spec, idx) => {
            const zOffset = zStart + idx * zStep;
            const isPlate = idx === 0 || spec.file.includes('plate');
            const isIsland = spec.file.includes('island');
            const isFigure = spec.file.includes('figure');
            const isCanopy = spec.file.includes('canopy');

            const mat = trackMat(
              new THREE.MeshStandardMaterial({
                map: validTextures[idx],
                transparent: !isPlate,
                depthWrite: isPlate,
                fog: false,
                roughness: 0.9,
                metalness: 0.02,
              }),
            );
            const mesh = new THREE.Mesh(unitPlane, mat);
            mesh.position.set(0, 0, zOffset);
            mesh.renderOrder = idx * 2;
            stageGroup.add(mesh);

            // Faint inverted water reflection of the island layer below its waterline
            if (isIsland) {
              islandReflectionMat = trackMat(
                new THREE.MeshBasicMaterial({
                  map: validTextures[idx],
                  color: 0x4f7596,
                  transparent: true,
                  opacity: 0.24,
                  depthWrite: false,
                }),
              );
              islandReflectionMesh = new THREE.Mesh(unitPlane, islandReflectionMat);
              islandReflectionMesh.position.z = -0.185;
              islandReflectionMesh.renderOrder = 1;
              islandGroundingGroup.add(islandReflectionMesh);
            }

            return {
              mesh,
              depth: spec.suggestedDepth,
              zOffset,
              isFigure,
              isCanopy,
              isPlate,
              isIsland,
            };
          });

          usingLayeredStack = true;
          islandGroundingGroup.visible = true;
          computeCoverDimensions();
          callbacksRef.current.onAssetStatus?.(false);
          return;
        } catch {
          if (disposed) return;
        }
      }

      if (manifest.islandGlb) {
        try {
          const gltf = await new GLTFLoader().loadAsync(manifest.islandGlb);
          if (disposed) {
            gltf.scene.traverse((obj) => {
              const m = obj as THREE.Mesh;
              if (!m.isMesh) return;
              m.geometry.dispose();
              if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
              else m.material.dispose();
            });
            return;
          }
          gltf.scene.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            geometries.push(m.geometry);
            if (Array.isArray(m.material)) m.material.forEach((mat) => materials.push(mat));
            else materials.push(m.material);
          });
          stageGroup.add(gltf.scene);
          callbacksRef.current.onAssetStatus?.(false);
          return;
        } catch {
          if (disposed) return;
        }
      }

      if (disposed) return;
      buildTemporarySilhouette();
      callbacksRef.current.onAssetStatus?.(true);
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

      // Parallax: pointer/touch + gentle auto-sway (k ≈ 20px at 1376 wide)
      const autoSwayX = slow ? 0 : Math.sin(elapsed * 0.36) * 0.2;
      const autoSwayY = slow ? 0 : Math.cos(elapsed * 0.27) * 0.12;
      const px = THREE.MathUtils.clamp(state.pointerX * 0.85 + autoSwayX, -1.15, 1.15);
      const py = THREE.MathUtils.clamp(state.pointerY * 0.75 + autoSwayY, -1.15, 1.15);

      const kWorld = (20 / 1376) * planeWorldW * 2;
      const follow = beat === 'court' ? state.followProgress : 0;

      let plateShiftX = 0;
      let plateShiftY = 0;
      let islandShiftX = 0;
      let islandShiftY = 0;
      let canopyShiftX = 0;
      let canopyShiftY = 0;

      for (const entry of layeredPlanes) {
        const factor = entry.depth - 0.5;
        const perspMatch = (BASE_CAM_Z - entry.zOffset) / BASE_CAM_Z;
        let shiftX = factor * kWorld * px * perspMatch;
        let shiftY = -factor * kWorld * 0.62 * py * perspMatch;

        // Beat 1: front tree canopy slides past deliberately as visitor follows the child
        if (entry.isCanopy && follow > 0) {
          shiftX += follow * 1.35;
          shiftY -= follow * 0.14;
          const canopyScaleBoost = 1 + follow * 0.08;
          entry.mesh.scale.set(
            planeWorldW * perspMatch * canopyScaleBoost,
            planeWorldH * perspMatch * canopyScaleBoost,
            1,
          );
        } else if (entry.isCanopy) {
          entry.mesh.scale.set(planeWorldW * perspMatch, planeWorldH * perspMatch, 1);
        }

        entry.mesh.position.x = shiftX;
        entry.mesh.position.y = shiftY;

        if (entry.isPlate) {
          plateShiftX = shiftX;
          plateShiftY = shiftY;
        }
        if (entry.isIsland) {
          islandShiftX = shiftX;
          islandShiftY = shiftY;
        }
        if (entry.isCanopy) {
          canopyShiftX = shiftX;
          canopyShiftY = shiftY;
        }

        // Figure breathing: scaleY ±0.6%
        if (entry.isFigure) {
          const breath = slow ? 0 : Math.sin(elapsed * 1.45) * 0.006;
          const baseW = planeWorldW * perspMatch;
          const baseH = planeWorldH * perspMatch;
          entry.mesh.scale.set(baseW, baseH * (1 + breath), 1);
          entry.mesh.position.y = shiftY + breath * baseH * 0.22;
        }
      }

      if (fallbackGroup && !slow) {
        fallbackGroup.rotation.y = px * 0.08;
      }

      // Island grounding: contact shadow, waterline mist/foam, and shimmering water reflection
      if (usingLayeredStack) {
        const islandPersp = (BASE_CAM_Z + 0.14) / BASE_CAM_Z;
        const islWorldX = (islandCenterNormX - 0.5) * planeWorldW * islandPersp + islandShiftX;
        const islWaterY = (0.5 - islandWaterlineNormY) * planeWorldH * islandPersp + islandShiftY;

        contactShadowMesh.position.x = islWorldX;
        contactShadowMesh.position.y = islWaterY - 0.06;

        waterlineMistMesh.position.x = islWorldX + (slow ? 0 : Math.sin(elapsed * 0.45) * 0.08);
        waterlineMistMesh.position.y = islWaterY + 0.02;
        waterlineMistMat.opacity = 0.46 + (slow ? 0 : Math.sin(elapsed * 0.9) * 0.08);

        if (islandReflectionMesh) {
          const shimmer = slow ? 0 : Math.sin(elapsed * 1.35) * 0.035;
          islandReflectionMesh.position.x = islandShiftX + shimmer;
          // Mirror around the waterline so reflection hangs right below the island base
          const islandCenterY = islandShiftY;
          islandReflectionMesh.position.y = islWaterY - (islandCenterY - islWaterY) * 0.42 - 0.28;
        }
      }

      // Diya flame flicker + warm point light aligned to fg-canopy
      if (usingLayeredStack) {
        const canopyPersp = (BASE_CAM_Z - 0.18) / BASE_CAM_Z;
        const canopyScaleBoost = 1 + follow * 0.08;
        const diyaX = (DIYA_NORMALIZED[0] - 0.5) * planeWorldW * canopyPersp * canopyScaleBoost + canopyShiftX;
        const diyaY = (0.5 - DIYA_NORMALIZED[1]) * planeWorldH * canopyPersp * canopyScaleBoost + canopyShiftY;
        const flicker = slow
          ? 1
          : 0.88 +
            0.1 * Math.sin(elapsed * 9.3) +
            0.06 * Math.sin(elapsed * 16.7 + 1.1) +
            0.04 * Math.cos(elapsed * 23.4);

        diyaLight.position.set(diyaX, diyaY + 0.08, 0.9);
        diyaLight.intensity = (beat === 'polestar' ? 1.4 : 3.6) * flicker;

        diyaFlameSprite.position.set(diyaX, diyaY + 0.03, 0.24);
        diyaFlameMat.opacity = (beat === 'polestar' ? 0.3 : 0.68) * flicker;
        diyaFlameSprite.scale.set(0.48 * flicker, 0.58 * flicker, 1);
      }

      // Clean 3D Pole Star kept safely clear of top-left Return to Boat button on all viewports
      const platePersp = (BASE_CAM_Z + 0.3) / BASE_CAM_Z;
      const safeStarX = window.innerWidth < 760 ? Math.max(starNorm[0], 0.27) : Math.max(starNorm[0], 0.21);
      const safeStarY = window.innerHeight < 680 ? Math.max(starNorm[1], 0.2) : Math.max(starNorm[1], 0.148);
      const starX = (safeStarX - 0.5) * planeWorldW * platePersp + plateShiftX;
      const starY = (0.5 - safeStarY) * planeWorldH * platePersp + plateShiftY;
      poleStarGroup.position.set(starX, starY, -0.2);

      const starPulse = slow ? 1 : 0.94 + 0.08 * Math.sin(elapsed * 1.9);
      const starBoost =
        beat === 'polestar' ? 1.42 : beat === 'tapasya' ? 1 + state.stillnessProgress * 0.3 : 1;
      poleStarSprite.scale.setScalar(1.08 * starBoost * starPulse);

      // Revolving constellations around the fixed Pole Star (Beats 4 & 5)
      const starsTargetOp =
        beat === 'polestar' ? 0.92 : beat === 'tapasya' ? state.stillnessProgress * 0.65 : 0.14;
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

      // Beat 2 lantern light
      lanternLight.intensity = THREE.MathUtils.lerp(
        lanternLight.intensity,
        beat === 'madhuvana' ? 4.4 : 0,
        dt * 3,
      );
      lanternLight.position.x = THREE.MathUtils.lerp(lanternLight.position.x, state.pointerX * (planeWorldW * 0.42), dt * 5);
      lanternLight.position.y = THREE.MathUtils.lerp(lanternLight.position.y, -state.pointerY * (planeWorldH * 0.42), dt * 5);

      // Fireflies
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

      // Beat 3 veena rings
      soundRingMats.forEach((rMat, idx) => {
        const pulse = (elapsed * 0.55 + idx * 0.33) % 1;
        const ring = soundRingsGroup.children[idx];
        if (ring) ring.scale.setScalar(0.75 + pulse * (1.2 + state.soundReachProgress * 0.75));
        const targetOp =
          beat === 'narada' ? Math.sin(pulse * Math.PI) * (0.24 + state.soundReachProgress * 0.38) : 0;
        rMat.opacity = THREE.MathUtils.lerp(rMat.opacity, targetOp, dt * 3.5);
      });

      // Pointer-reactive water ripples on plate.png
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
        r.mat.opacity = 0.34 * (1 - p);
      }

      // Camera framing: Beat 1 smooth inward dolly (stays centered so plate edges never show);
      // Beat 4 push-in; Beat 5 gentle tilt toward Pole Star
      let targetCamZ = BASE_CAM_Z;
      let targetCamX = 0;
      let targetCamY = 0;
      if (beat === 'court') {
        targetCamZ = BASE_CAM_Z - follow * 1.35;
      } else if (beat === 'tapasya') {
        targetCamZ = BASE_CAM_Z - state.stillnessProgress * 0.85;
      } else if (beat === 'polestar') {
        targetCamZ = BASE_CAM_Z - 0.55;
        targetCamX = starX * 0.16;
        targetCamY = starY * 0.16;
      }

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, dt * 3.5);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, dt * 3.5);
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, dt * 3.5);
      camera.lookAt(camera.position.x * 0.45, camera.position.y * 0.45, 0);

      renderer.render(scene, camera);
    };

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
  }, [assetFolder, interactionRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 h-full w-full block"
      aria-label="Interactive story environment"
    />
  );
};
