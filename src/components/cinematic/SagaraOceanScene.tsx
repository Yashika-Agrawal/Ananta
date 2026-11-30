import React, { MutableRefObject, useEffect, useRef } from 'react';
import * as THREE from 'three/webgpu';
import { WaterMesh } from 'three/addons/objects/WaterMesh.js';
import { createCelestialSkiff } from './CelestialSkiff.js';
import {
  getDestinationById,
  sagaraDestinations,
} from '../../data/sagaraDestinations';
import { createDestinationLandmark, DestinationLandmarkHandle } from '../../world/destinationLandmarks';
import type { BoatSnapshot, WorldPhase } from '../../world/worldState';
import { soundEngine } from '../../services/soundEngine';

export interface SailingControlsInput {
  pointerX: number; // -1..1
  pointerY: number; // -1..1
  pointerActive: boolean;
  wheelImpulse: number; // consumed each frame
  keys: {
    forward: boolean;
    backward: boolean;
    left: boolean;
    right: boolean;
  };
}

interface SagaraOceanSceneProps {
  phase: WorldPhase;
  activeDestinationId: string | null;
  visitedIds: string[];
  reducedMotion: boolean;
  controlsRef: MutableRefObject<SailingControlsInput>;
  onBoatUpdate: (snapshot: BoatSnapshot) => void;
  onIntroComplete: () => void;
  onDockComplete: () => void;
  onReturnComplete: () => void;
  onGpuFailure: () => void;
}

const WATER_WIDTH = 10000;
const WATER_DEPTH = 10000;
const WATER_LEVEL = -0.15;

/** Seamless procedural tile used as WaterMesh's normal map; no network asset. */
function createOceanNormalMap(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const slopeX = Math.sin(u * 3 + Math.cos(v * 2)) * 0.42 + Math.sin(u * 7 - v * 2) * 0.16;
      const slopeY = Math.cos(v * 4 + Math.sin(u * 2)) * 0.38 + Math.sin(v * 8 + u * 3) * 0.14;
      const normal = new THREE.Vector3(-slopeX, -slopeY, 1).normalize();
      const offset = (y * size + x) * 4;
      data[offset] = Math.round((normal.x * 0.5 + 0.5) * 255);
      data[offset + 1] = Math.round((normal.y * 0.5 + 0.5) * 255);
      data[offset + 2] = Math.round((normal.z * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Soft circular radial sprite texture so stars never render as hard squares. */
function createCircularStarTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(225, 238, 255, 0.72)');
    grad.addColorStop(0.65, 'rgba(180, 206, 255, 0.16)');
    grad.addColorStop(1, 'rgba(180, 206, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const SagaraOceanScene: React.FC<SagaraOceanSceneProps> = ({
  phase,
  activeDestinationId,
  visitedIds,
  reducedMotion,
  controlsRef,
  onBoatUpdate,
  onIntroComplete,
  onDockComplete,
  onReturnComplete,
  onGpuFailure,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const phaseRef = useRef<WorldPhase>(phase);
  const activeDestRef = useRef<string | null>(activeDestinationId);
  const visitedSetRef = useRef<Set<string>>(new Set(visitedIds));
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  const callbacksRef = useRef({
    onBoatUpdate,
    onIntroComplete,
    onDockComplete,
    onReturnComplete,
    onGpuFailure,
  });

  const phaseTransitionRef = useRef<{
    phase: WorldPhase;
    progress: number;
    completed: boolean;
    startBoatPos: THREE.Vector3;
    startBoatHeading: number;
    startCamPos: THREE.Vector3;
  }>({
    phase,
    progress: 0,
    completed: false,
    startBoatPos: new THREE.Vector3(0, 0, 0),
    startBoatHeading: 0,
    startCamPos: new THREE.Vector3(0, 2.3, 10),
  });

  useEffect(() => {
    callbacksRef.current = {
      onBoatUpdate,
      onIntroComplete,
      onDockComplete,
      onReturnComplete,
      onGpuFailure,
    };
  }, [onBoatUpdate, onIntroComplete, onDockComplete, onReturnComplete, onGpuFailure]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    visitedSetRef.current = new Set(visitedIds);
  }, [visitedIds]);

  useEffect(() => {
    activeDestRef.current = activeDestinationId;
  }, [activeDestinationId]);

  useEffect(() => {
    const prev = phaseRef.current;
    phaseRef.current = phase;
    if (prev !== phase) {
      phaseTransitionRef.current.phase = phase;
      phaseTransitionRef.current.progress = 0;
      phaseTransitionRef.current.completed = false;
    }
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGPURenderer;

    try {
      renderer = new THREE.WebGPURenderer({
        canvas,
        antialias: false,
        powerPreference: 'high-performance',
      });
    } catch {
      callbacksRef.current.onGpuFailure();
      return;
    }

    const isMobile = window.innerWidth < 700;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = phaseRef.current === 'opening' ? 0.2 : 0.74;

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0x09162b, 0.0024);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 20000);
    camera.position.set(0, 2.3, 10);

    // Original luminous moonlit palette
    const hemiLight = new THREE.HemisphereLight(0xa9c2e4, 0x17131b, 1.45);
    scene.add(hemiLight);

    const moonLight = new THREE.DirectionalLight(0xb9cfea, 2.1);
    moonLight.position.set(-12, 18, 8);
    scene.add(moonLight);

    // Vertex-colored cosmic skydome with warm dusk horizon band
    const skyGeometry = new THREE.SphereGeometry(6000, 64, 32);
    const skyPositions = skyGeometry.getAttribute('position');
    const skyColors = new Float32Array(skyPositions.count * 3);
    const upperSky = new THREE.Color(0x071326);
    const highSky = new THREE.Color(0x1b3155);
    const lowSky = new THREE.Color(0x10192a);
    const horizonSky = new THREE.Color(0x635347);
    const skyColor = new THREE.Color();

    for (let i = 0; i < skyPositions.count; i += 1) {
      const height = skyPositions.getY(i) / 6000;
      if (height > 0.05) {
        skyColor.copy(highSky).lerp(upperSky, THREE.MathUtils.clamp((height - 0.05) / 0.75, 0, 1));
      } else if (height > -0.12) {
        skyColor.copy(horizonSky).lerp(highSky, (height + 0.12) / 0.17);
      } else {
        skyColor.copy(lowSky).lerp(horizonSky, THREE.MathUtils.clamp((height + 0.5) / 0.38, 0, 1));
      }
      skyColors[i * 3] = skyColor.r;
      skyColors[i * 3 + 1] = skyColor.g;
      skyColors[i * 3 + 2] = skyColor.b;
    }
    skyGeometry.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
    const skyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const sky = new THREE.Mesh(skyGeometry, skyMat);
    scene.add(sky);

    // Original realistic WaterMesh reflection/distortion ocean
    const oceanNormals = createOceanNormalMap();
    const waterGeometry = new THREE.PlaneGeometry(WATER_WIDTH, WATER_DEPTH);
    let water: THREE.Mesh;
    let waterMaterial: THREE.Material;

    if (reducedMotionRef.current) {
      waterMaterial = new THREE.MeshStandardMaterial({
        color: 0x0b2d4d,
        roughness: 0.3,
        metalness: 0.32,
        normalMap: oceanNormals,
        normalScale: new THREE.Vector2(0.55, 0.55),
        side: THREE.DoubleSide,
      });
      water = new THREE.Mesh(waterGeometry, waterMaterial);
      water.position.y = WATER_LEVEL;
    } else {
      const reflectedHorizonLight = new THREE.Vector3(-0.28, 0.19, -1).normalize();
      const reflectiveWater = new WaterMesh(waterGeometry, {
        waterNormals: oceanNormals,
        waterColor: 0x0a2b49,
        sunColor: 0xc3d7ee,
        sunDirection: reflectedHorizonLight,
        distortionScale: 3.7,
        size: 1.8,
        resolutionScale: isMobile ? 0.22 : 0.32,
      });
      reflectiveWater.position.y = WATER_LEVEL;
      water = reflectiveWater;
      waterMaterial = reflectiveWater.material;
    }
    water.rotation.x = -Math.PI / 2;
    water.frustumCulled = false;
    scene.add(water);

    // Warm horizon glow sprite (follows ahead of the camera along the horizon)
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 128;
    const glowContext = glowCanvas.getContext('2d');
    if (glowContext) {
      const gradient = glowContext.createRadialGradient(128, 75, 2, 128, 75, 100);
      gradient.addColorStop(0, 'rgba(255,231,190,0.78)');
      gradient.addColorStop(0.25, 'rgba(181,199,235,0.28)');
      gradient.addColorStop(1, 'rgba(80,120,190,0)');
      glowContext.fillStyle = gradient;
      glowContext.fillRect(0, 0, 256, 128);
    }
    const glowTexture = new THREE.CanvasTexture(glowCanvas);
    const glowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
      fog: false,
    });
    const horizonGlow = new THREE.Sprite(glowMaterial);
    horizonGlow.scale.set(62, 28, 1);
    scene.add(horizonGlow);

    // Soft circular starfield high in the night vault (no square sprites!)
    const starCount = isMobile ? 450 : 800;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88);
      const radius = 160 + Math.random() * 240;
      starPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = radius * Math.cos(phi);
      starPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const starTexture = createCircularStarTexture();
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMaterial = new THREE.PointsMaterial({
      color: 0xd4e2ff,
      map: starTexture,
      size: 1.35,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
      depthWrite: false,
      fog: false,
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    // Celestial Skiff + warm stern lantern glow
    const boat = createCelestialSkiff();
    const boatGeometries = new Set<THREE.BufferGeometry>();
    const boatMaterials = new Set<THREE.Material>();
    boat.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      boatGeometries.add(mesh.geometry);
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => boatMaterials.add(m));
      else boatMaterials.add(mesh.material);
    });
    const sternLampLight = new THREE.PointLight(0xffb85c, 3.6, 14, 1.8);
    sternLampLight.position.set(0, 1.05, -2.55);
    boat.add(sternLampLight);
    scene.add(boat);

    // Data-driven 3D landmarks for destinations
    const landmarks: DestinationLandmarkHandle[] = sagaraDestinations.map((dest) => {
      const handle = createDestinationLandmark(dest, visitedSetRef.current.has(dest.id));
      scene.add(handle.group);
      return handle;
    });

    // Boat physics & navigation state (heading = 0 points along -Z)
    const initialDeepLink = activeDestRef.current ? getDestinationById(activeDestRef.current) : undefined;
    const boatState = {
      x: initialDeepLink ? initialDeepLink.position.x + initialDeepLink.mooringOffset.x : 0,
      z: initialDeepLink ? initialDeepLink.position.z + initialDeepLink.mooringOffset.z : 6,
      heading: initialDeepLink ? 0.35 : 0.14,
      speed: 0,
      yawVelocity: 0,
    };

    boat.position.set(boatState.x, 0, boatState.z);
    boat.rotation.y = Math.PI + boatState.heading;

    // Interactive water ripples & gentle stern wake
    const ripplePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_LEVEL);
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();
    const rippleGeo = new THREE.RingGeometry(0.08, 0.12, 48);
    const activeRipples: Array<{
      mesh: THREE.Mesh;
      material: THREE.MeshBasicMaterial;
      age: number;
      maxAge: number;
      maxScale: number;
      baseOpacity: number;
    }> = [];

    const spawnRipple = (
      x: number,
      z: number,
      options?: { color?: number; maxAge?: number; maxScale?: number; opacity?: number; delay?: number },
    ) => {
      const mat = new THREE.MeshBasicMaterial({
        color: options?.color ?? 0x91bed7,
        transparent: true,
        opacity: options?.opacity ?? 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(rippleGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, WATER_LEVEL + 0.018, z);
      ring.scale.setScalar(0.35);
      scene.add(ring);
      activeRipples.push({
        mesh: ring,
        material: mat,
        age: -(options?.delay ?? 0),
        maxAge: options?.maxAge ?? 2.2,
        maxScale: options?.maxScale ?? 18,
        baseOpacity: options?.opacity ?? 0.38,
      });
      while (activeRipples.length > 30) {
        const old = activeRipples.shift();
        if (old) {
          scene.remove(old.mesh);
          old.material.dispose();
        }
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (phaseRef.current !== 'sailing') return;
      const rect = canvas.getBoundingClientRect();
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (!raycaster.ray.intersectPlane(ripplePlane, hitPoint)) return;
      for (let idx = 0; idx < 3; idx += 1) {
        spawnRipple(hitPoint.x, hitPoint.z, {
          color: 0x91bed7,
          maxAge: 2.2,
          maxScale: 18,
          opacity: 0.38,
          delay: idx * 0.15,
        });
      }
    };
    canvas.addEventListener('pointerdown', onPointerDown);

    const resize = () => {
      const mobile = window.innerWidth < 700;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener('resize', resize);

    const lookTarget = new THREE.Vector3();
    const desiredCamPos = new THREE.Vector3();
    const destWorldPos = new THREE.Vector3();
    const projVec = new THREE.Vector3();
    const defaultFogCol = new THREE.Color(0x09162b);
    const defaultAmbCol = new THREE.Color(0xa9c2e4);
    const defaultMoonCol = new THREE.Color(0xb9cfea);
    const destFogCol = new THREE.Color();
    const destAmbCol = new THREE.Color();
    const destMoonCol = new THREE.Color();
    const targetFogCol = new THREE.Color();
    const targetAmbCol = new THREE.Color();
    const targetMoonCol = new THREE.Color();

    let lastTime = 0;
    let elapsed = 0;
    let uiTimer = 0;
    let wakeTimer = 0;
    let lastDiscoveredId: string | null = null;
    let lastPhaseSeen: WorldPhase = phaseRef.current;

    const renderFrame = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderFrame);

      if (document.visibilityState === 'hidden' || phaseRef.current === 'in-scene') {
        lastTime = 0;
        return;
      }

      const dt = lastTime === 0 ? 0.016 : Math.min((now - lastTime) / 1000, 0.04);
      lastTime = now;
      elapsed += dt;

      const currentPhase = phaseRef.current;
      const transition = phaseTransitionRef.current;

      if (lastPhaseSeen !== currentPhase) {
        transition.progress = 0;
        transition.completed = false;
        transition.startBoatPos.set(boatState.x, 0, boatState.z);
        transition.startBoatHeading = boatState.heading;
        transition.startCamPos.copy(camera.position);
        lastPhaseSeen = currentPhase;
      }

      stars.rotation.y += dt * (reducedMotionRef.current ? 0.001 : 0.003);

      const input = controlsRef.current;

      if (currentPhase === 'opening') {
        renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, 0.2, dt * 2.5);
        boat.position.set(boatState.x, Math.sin(elapsed * 0.9) * 0.04, boatState.z);
        boat.rotation.set(0, Math.PI + boatState.heading, Math.sin(elapsed * 0.7) * 0.012);
        camera.position.set(boatState.x, 14, boatState.z + 24);
        camera.lookAt(boatState.x, 10, boatState.z - 60);
      } else if (currentPhase === 'intro') {
        const duration = reducedMotionRef.current ? 0.4 : 3.4;
        transition.progress = Math.min(1, transition.progress + dt / duration);
        const ease = 1 - Math.pow(1 - transition.progress, 3);

        renderer.toneMappingExposure = THREE.MathUtils.lerp(0.2, 0.74, ease);
        boat.position.set(
          boatState.x,
          Math.sin(elapsed * 1.1) * (reducedMotionRef.current ? 0.018 : 0.05),
          boatState.z,
        );
        boat.rotation.set(0, Math.PI + boatState.heading, Math.sin(elapsed * 0.85) * 0.015);

        const sinH = Math.sin(boatState.heading);
        const cosH = Math.cos(boatState.heading);
        const endCamX = boatState.x + sinH * 10.5;
        const endCamZ = boatState.z + cosH * 10.5;

        camera.position.set(
          THREE.MathUtils.lerp(boatState.x, endCamX, ease),
          THREE.MathUtils.lerp(14.5, 2.35, ease),
          THREE.MathUtils.lerp(boatState.z + 24, endCamZ, ease),
        );
        const lookY = THREE.MathUtils.lerp(11, 1.5, ease);
        camera.lookAt(boatState.x - sinH * 35, lookY, boatState.z - cosH * 35);

        if (transition.progress >= 1 && !transition.completed) {
          transition.completed = true;
          callbacksRef.current.onIntroComplete();
        }
      } else if (currentPhase === 'sailing') {
        renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, 0.74, dt * 2.2);

        if (Math.abs(input.wheelImpulse) > 0.0001) {
          boatState.speed = THREE.MathUtils.clamp(boatState.speed + input.wheelImpulse, -2.5, 11.5);
          input.wheelImpulse = 0;
        }

        const accel = 8.5;
        if (input.keys.forward) {
          boatState.speed = Math.min(11.5, boatState.speed + accel * dt);
        } else if (input.keys.backward) {
          boatState.speed = Math.max(-2.6, boatState.speed - accel * 0.8 * dt);
        } else {
          boatState.speed *= Math.exp(-1.15 * dt);
          if (Math.abs(boatState.speed) < 0.02) boatState.speed = 0;
        }

        let turnInput = 0;
        if (input.keys.left) turnInput += 1;
        if (input.keys.right) turnInput -= 1;
        if (turnInput === 0 && input.pointerActive && Math.abs(boatState.speed) > 0.35) {
          const deadzoned = Math.abs(input.pointerX) > 0.14 ? input.pointerX : 0;
          turnInput = -deadzoned * 0.42;
        }

        const targetYawVel = turnInput * 0.92;
        boatState.yawVelocity += (targetYawVel - boatState.yawVelocity) * (1 - Math.exp(-5.0 * dt));
        boatState.heading = normalizeAngle(boatState.heading + boatState.yawVelocity * dt);

        const forwardX = -Math.sin(boatState.heading);
        const forwardZ = -Math.cos(boatState.heading);
        boatState.x += forwardX * boatState.speed * dt;
        boatState.z += forwardZ * boatState.speed * dt;

        for (const dest of sagaraDestinations) {
          const dx = boatState.x - dest.position.x;
          const dz = boatState.z - dest.position.z;
          const dist = Math.hypot(dx, dz);
          const minDist = 11.5;
          if (dist < minDist && dist > 0.001) {
            const push = minDist - dist;
            boatState.x += (dx / dist) * push;
            boatState.z += (dz / dist) * push;
            boatState.speed *= 0.65;
          }
        }

        const speedNorm = THREE.MathUtils.clamp(Math.abs(boatState.speed) / 10, 0, 1);
        const bobAmp = reducedMotionRef.current ? 0.02 : 0.052 + speedNorm * 0.02;
        boat.position.set(boatState.x, Math.sin(elapsed * 1.25) * bobAmp, boatState.z);
        boat.rotation.set(
          Math.sin(elapsed * 0.85) * 0.012 - speedNorm * 0.024,
          Math.PI + boatState.heading,
          Math.sin(elapsed * 1.05) * 0.018 - boatState.yawVelocity * 0.085,
        );

        if (boatState.speed > 1.0 && !reducedMotionRef.current) {
          wakeTimer += dt;
          if (wakeTimer > 0.34) {
            wakeTimer = 0;
            const sternX = boatState.x - forwardX * 2.7;
            const sternZ = boatState.z - forwardZ * 2.7;
            spawnRipple(sternX, sternZ, {
              color: 0x8eb8d4,
              maxAge: 1.9,
              maxScale: 7.5 + speedNorm * 4,
              opacity: 0.16 + speedNorm * 0.1,
            });
          }
        }

        const parallaxX = reducedMotionRef.current ? 0 : input.pointerX * 1.05;
        const parallaxY = reducedMotionRef.current ? 0 : -input.pointerY * 0.25;
        const rightX = Math.cos(boatState.heading);
        const rightZ = -Math.sin(boatState.heading);

        const camDist = 10.5 + speedNorm * 1.2;
        desiredCamPos.set(
          boatState.x - forwardX * camDist + rightX * parallaxX,
          2.35 + parallaxY + speedNorm * 0.2,
          boatState.z - forwardZ * camDist + rightZ * parallaxX,
        );
        camera.position.lerp(desiredCamPos, 1 - Math.exp(-3.0 * dt));

        lookTarget.set(
          boatState.x + forwardX * 30 + rightX * (parallaxX * 1.6),
          1.5 + parallaxY * 0.5,
          boatState.z + forwardZ * 30 + rightZ * (parallaxX * 1.6),
        );
        camera.lookAt(lookTarget);
      } else if (currentPhase === 'approaching') {
        const dest = getDestinationById(activeDestRef.current) ?? sagaraDestinations[0];
        const duration = reducedMotionRef.current ? 0.5 : 2.2;
        transition.progress = Math.min(1, transition.progress + dt / duration);
        const ease = 1 - Math.pow(1 - transition.progress, 3);

        const moorX = dest.position.x + dest.mooringOffset.x;
        const moorZ = dest.position.z + dest.mooringOffset.z;
        const targetHeading = Math.atan2(-(dest.position.x - moorX), -(dest.position.z - moorZ));

        boatState.x = THREE.MathUtils.lerp(transition.startBoatPos.x, moorX, ease);
        boatState.z = THREE.MathUtils.lerp(transition.startBoatPos.z, moorZ, ease);
        boatState.heading =
          transition.startBoatHeading + normalizeAngle(targetHeading - transition.startBoatHeading) * ease;
        boatState.speed = (1 - ease) * 2.5;

        boat.position.set(boatState.x, Math.sin(elapsed * 1.0) * 0.03, boatState.z);
        boat.rotation.set(0, Math.PI + boatState.heading, 0);

        desiredCamPos.set(moorX + 6.5, 3.2 - ease * 0.6, moorZ + 7.5);
        camera.position.lerpVectors(transition.startCamPos, desiredCamPos, ease);
        camera.lookAt(
          THREE.MathUtils.lerp(boatState.x, dest.position.x + 1.5, ease),
          THREE.MathUtils.lerp(1.5, 2.2, ease),
          THREE.MathUtils.lerp(boatState.z - 8, dest.position.z + 2, ease),
        );

        if (transition.progress >= 1 && !transition.completed) {
          transition.completed = true;
          callbacksRef.current.onDockComplete();
        }
      } else if (currentPhase === 'returning') {
        const dest = getDestinationById(activeDestRef.current) ?? sagaraDestinations[0];
        const duration = reducedMotionRef.current ? 0.35 : 1.35;
        transition.progress = Math.min(1, transition.progress + dt / duration);
        const ease = 1 - Math.pow(1 - transition.progress, 3);

        const moorX = dest.position.x + dest.mooringOffset.x;
        const moorZ = dest.position.z + dest.mooringOffset.z;
        boatState.x = moorX;
        boatState.z = moorZ;
        boatState.speed = 0;

        boat.position.set(boatState.x, Math.sin(elapsed * 1.05) * 0.035, boatState.z);
        boat.rotation.set(0, Math.PI + boatState.heading, 0);

        const forwardX = -Math.sin(boatState.heading);
        const forwardZ = -Math.cos(boatState.heading);
        const startPos = new THREE.Vector3(moorX + 5.5, 2.8, moorZ + 6.5);
        const endPos = new THREE.Vector3(
          boatState.x - forwardX * 10.5,
          2.35,
          boatState.z - forwardZ * 10.5,
        );
        camera.position.lerpVectors(startPos, endPos, ease);
        camera.lookAt(boatState.x + forwardX * 30, 1.5, boatState.z + forwardZ * 30);

        if (transition.progress >= 1 && !transition.completed) {
          transition.completed = true;
          callbacksRef.current.onReturnComplete();
        }
      }

      // Keep sky, stars, horizon glow, and water seamlessly centered around the sailor
      sky.position.copy(camera.position);
      stars.position.set(camera.position.x, 0, camera.position.z);
      water.position.x = boatState.x;
      water.position.z = boatState.z;
      const forwardHorizonX = -Math.sin(boatState.heading);
      const forwardHorizonZ = -Math.cos(boatState.heading);
      horizonGlow.position.set(
        boatState.x + forwardHorizonX * 120,
        6,
        boatState.z + forwardHorizonZ * 120,
      );

      // Update destination landmarks & atmosphere mood
      let nearestDest = sagaraDestinations[0];
      let nearestDist = Infinity;
      let maxProximity = 0;
      let discoveredId: string | null = null;
      let inDockRange = false;

      for (const handle of landmarks) {
        const dest = handle.destination;
        const dist = Math.hypot(boatState.x - dest.position.x, boatState.z - dest.position.z);
        const isVisited = visitedSetRef.current.has(dest.id);
        const proximity = THREE.MathUtils.clamp(
          1 - (dist - dest.dockRadius) / Math.max(1, dest.discoveryRadius * 1.35 - dest.dockRadius),
          0,
          1,
        );

        handle.setVisited(isVisited);
        handle.update(elapsed, proximity, isVisited);

        if (dist < nearestDist) {
          nearestDist = dist;
          nearestDest = dest;
        }
        if (proximity > maxProximity) {
          maxProximity = proximity;
        }
        if (dist <= dest.discoveryRadius && (!discoveredId || dist < nearestDist + 0.01)) {
          discoveredId = dest.id;
          if (dist <= dest.dockRadius) {
            inDockRange = true;
          }
        }
      }

      if (nearestDest) {
        const mood = nearestDest.mood;
        destFogCol.setHex(mood.fogColor);
        destAmbCol.setHex(mood.ambientLightColor);
        destMoonCol.setHex(mood.moonColor);

        targetFogCol.copy(defaultFogCol).lerp(destFogCol, maxProximity * 0.7);
        targetAmbCol.copy(defaultAmbCol).lerp(destAmbCol, maxProximity * 0.55);
        targetMoonCol.copy(defaultMoonCol).lerp(destMoonCol, maxProximity * 0.55);

        fog.color.lerp(targetFogCol, dt * 1.5);
        fog.density = THREE.MathUtils.lerp(
          fog.density,
          THREE.MathUtils.lerp(0.0024, 0.0042, maxProximity),
          dt * 1.5,
        );
        hemiLight.color.lerp(targetAmbCol, dt * 1.5);
        moonLight.color.lerp(targetMoonCol, dt * 1.5);
      }

      if (currentPhase === 'sailing' && discoveredId && discoveredId !== lastDiscoveredId) {
        soundEngine.playDiscoveryChime();
      }
      lastDiscoveredId = discoveredId;

      soundEngine.updateOceanAmbience({
        speed: THREE.MathUtils.clamp(Math.abs(boatState.speed) / 10, 0, 1),
        proximity: maxProximity,
        inScene: false,
      });

      for (let i = activeRipples.length - 1; i >= 0; i -= 1) {
        const r = activeRipples[i];
        r.age += dt;
        if (r.age < 0) continue;
        if (r.age >= r.maxAge) {
          scene.remove(r.mesh);
          r.material.dispose();
          activeRipples.splice(i, 1);
          continue;
        }
        const p = r.age / r.maxAge;
        r.mesh.scale.setScalar(0.35 + p * r.maxScale);
        r.material.opacity = r.baseOpacity * (1 - p);
      }

      renderer.render(scene, camera);

      uiTimer += dt;
      if (uiTimer >= 0.085) {
        uiTimer = 0;
        let nearestBearing = 0;
        let discoveredScreenPos: BoatSnapshot['discoveredScreenPos'] = null;

        if (nearestDest) {
          const angleToDest = Math.atan2(
            -(nearestDest.position.x - boatState.x),
            -(nearestDest.position.z - boatState.z),
          );
          nearestBearing = normalizeAngle(angleToDest - boatState.heading);
        }

        if (discoveredId) {
          const d = getDestinationById(discoveredId);
          if (d) {
            destWorldPos.set(d.position.x, 4.8, d.position.z);
            projVec.copy(destWorldPos).project(camera);
            const inFront = projVec.z < 1;
            discoveredScreenPos = {
              x: projVec.x * 0.5 + 0.5,
              y: -projVec.y * 0.5 + 0.5,
              visible: inFront && projVec.x >= -1.1 && projVec.x <= 1.1 && projVec.y >= -1.1 && projVec.y <= 1.1,
            };
          }
        }

        callbacksRef.current.onBoatUpdate({
          x: boatState.x,
          z: boatState.z,
          heading: boatState.heading,
          speed: boatState.speed,
          nearestDestinationId: nearestDest?.id ?? null,
          nearestDistance: nearestDist,
          nearestBearing,
          discoveredDestinationId: discoveredId,
          inDockRange,
          discoveredScreenPos,
        });
      }
    };

    void renderer
      .init()
      .then(() => {
        if (!disposed) rafId = requestAnimationFrame(renderFrame);
      })
      .catch(() => {
        if (!disposed) callbacksRef.current.onGpuFailure();
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      activeRipples.forEach(({ mesh, material }) => {
        scene.remove(mesh);
        material.dispose();
      });
      rippleGeo.dispose();
      waterGeometry.dispose();
      waterMaterial.dispose();
      oceanNormals.dispose();
      skyGeometry.dispose();
      skyMat.dispose();
      glowTexture.dispose();
      glowMaterial.dispose();
      starTexture.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      boatGeometries.forEach((g) => g.dispose());
      boatMaterials.forEach((m) => m.dispose());
      landmarks.forEach((l) => l.dispose());
      renderer.dispose();
    };
  }, [controlsRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 h-full w-full block"
      aria-label="Ananta infinite celestial ocean"
    />
  );
};
