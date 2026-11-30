import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, Compass, Info, Volume2, VolumeX, X } from 'lucide-react';
import { getDestinationById, sagaraDestinations } from '../../data/sagaraDestinations';
import { SagaraOceanScene, SailingControlsInput } from './SagaraOceanScene';
import { resolveStoryScene } from '../../world/sceneRegistry';
import { soundEngine } from '../../services/soundEngine';
import {
  BoatSnapshot,
  computeInitialWorldState,
  markVisitorSeen,
  parseDestinationFromHash,
  persistVisitedDestination,
  setDestinationHash,
  WorldState,
} from '../../world/worldState';

const FALLBACK_OCEAN_IMAGE = '/images/sagara-ocean.png';

interface SagaraYatraProps {
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
}

export const SagaraYatra: React.FC<SagaraYatraProps> = ({
  reducedMotion,
  onToggleReducedMotion,
}) => {
  const [world, setWorld] = useState<WorldState>(() => computeInitialWorldState());
  const [gpuFailed, setGpuFailed] = useState(false);
  const [isMuted, setIsMuted] = useState<boolean>(() => soundEngine.getMuted());
  const [showAbout, setShowAbout] = useState(false);
  const [boat, setBoat] = useState<BoatSnapshot>({
    x: 0,
    z: 6,
    heading: 0.14,
    speed: 0,
    nearestDestinationId: sagaraDestinations[0]?.id ?? null,
    nearestDistance: 65,
    nearestBearing: 0,
    discoveredDestinationId: null,
    inDockRange: false,
    discoveredScreenPos: null,
  });

  const controlsRef = useRef<SailingControlsInput>({
    pointerX: 0,
    pointerY: 0,
    pointerActive: false,
    wheelImpulse: 0,
    keys: { forward: false, backward: false, left: false, right: false },
  });
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => soundEngine.subscribe((muted) => setIsMuted(muted)), []);

  // Ensure audio starts cleanly for returning visitors on their first gesture
  const ensureAudioStarted = useCallback(() => {
    setWorld((prev) => {
      if (prev.audioUnlocked) return prev;
      const ok = soundEngine.unlock();
      if (ok) {
        soundEngine.startOceanAmbience();
      }
      return { ...prev, audioUnlocked: ok };
    });
  }, []);

  // Clean up ocean audio on full unmount
  useEffect(() => {
    return () => {
      soundEngine.stopOceanAmbience(0.6);
    };
  }, []);

  // Duck ocean ambience gently when inside a story scene
  useEffect(() => {
    if (world.phase === 'in-scene') {
      soundEngine.updateOceanAmbience({ speed: 0, proximity: 1, inScene: true });
    }
  }, [world.phase]);

  // Listen to browser Back / Forward hash changes for deep links
  useEffect(() => {
    const onHashChange = () => {
      const destId = parseDestinationFromHash(window.location.hash);
      setWorld((prev) => {
        if (destId && prev.phase !== 'in-scene') {
          const nextVisited = persistVisitedDestination(destId);
          return {
            ...prev,
            phase: 'in-scene',
            activeDestinationId: destId,
            visitedIds: nextVisited,
          };
        }
        if (!destId && prev.phase === 'in-scene') {
          return {
            ...prev,
            phase: 'returning',
          };
        }
        return prev;
      });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleBegin = useCallback(() => {
    markVisitorSeen();
    const ok = soundEngine.unlock();
    if (ok) {
      soundEngine.startOceanAmbience();
      soundEngine.playDiscoveryChime();
    }
    setWorld((prev) => ({
      ...prev,
      phase: reducedMotion ? 'sailing' : 'intro',
      audioUnlocked: ok,
      isReturningVisitor: true,
    }));
  }, [reducedMotion]);

  const handleIntroComplete = useCallback(() => {
    setWorld((prev) => (prev.phase === 'intro' ? { ...prev, phase: 'sailing' } : prev));
  }, []);

  const handleApproachDestination = useCallback(
    (destinationId: string) => {
      ensureAudioStarted();
      soundEngine.playDockChime();
      setWorld((prev) => {
        if (prev.phase !== 'sailing') return prev;
        return {
          ...prev,
          phase: 'approaching',
          activeDestinationId: destinationId,
        };
      });
    },
    [ensureAudioStarted],
  );

  const handleDockComplete = useCallback(() => {
    setWorld((prev) => {
      if (prev.phase !== 'approaching' || !prev.activeDestinationId) return prev;
      const nextVisited = persistVisitedDestination(prev.activeDestinationId);
      setDestinationHash(prev.activeDestinationId);
      return {
        ...prev,
        phase: 'in-scene',
        visitedIds: nextVisited,
      };
    });
  }, []);

  const handleReturnToBoat = useCallback(() => {
    setDestinationHash(null);
    setWorld((prev) => ({
      ...prev,
      phase: 'returning',
    }));
  }, []);

  const handleReturnComplete = useCallback(() => {
    setWorld((prev) => (prev.phase === 'returning' ? { ...prev, phase: 'sailing' } : prev));
  }, []);

  const handleReplayOpening = useCallback(() => {
    setShowAbout(false);
    setDestinationHash(null);
    setWorld((prev) => ({
      ...prev,
      phase: 'opening',
      activeDestinationId: null,
    }));
  }, []);

  const handleToggleMute = useCallback(() => {
    ensureAudioStarted();
    soundEngine.toggleMute();
  }, [ensureAudioStarted]);

  const handleGpuFailure = useCallback(() => setGpuFailed(true), []);

  // Keyboard & wheel sailing controls
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (world.phase !== 'sailing' || showAbout) return;
      event.preventDefault();
      ensureAudioStarted();
      // Scroll down or up sails forward gently (down = forward, up = reverse/slow)
      controlsRef.current.wheelImpulse += event.deltaY * 0.012;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (showAbout) {
        if (event.key === 'Escape') setShowAbout(false);
        return;
      }

      if (world.phase === 'opening' && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        handleBegin();
        return;
      }

      if (world.phase !== 'sailing') return;

      const key = event.key.toLowerCase();
      if (key === 'w' || event.key === 'ArrowUp') {
        event.preventDefault();
        ensureAudioStarted();
        controlsRef.current.keys.forward = true;
      } else if (key === 's' || event.key === 'ArrowDown') {
        event.preventDefault();
        ensureAudioStarted();
        controlsRef.current.keys.backward = true;
      } else if (key === 'a' || event.key === 'ArrowLeft') {
        event.preventDefault();
        ensureAudioStarted();
        controlsRef.current.keys.left = true;
      } else if (key === 'd' || event.key === 'ArrowRight') {
        event.preventDefault();
        ensureAudioStarted();
        controlsRef.current.keys.right = true;
      } else if ((event.key === 'Enter' || key === 'e') && boat.discoveredDestinationId) {
        event.preventDefault();
        handleApproachDestination(boat.discoveredDestinationId);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'w' || event.key === 'ArrowUp') controlsRef.current.keys.forward = false;
      else if (key === 's' || event.key === 'ArrowDown') controlsRef.current.keys.backward = false;
      else if (key === 'a' || event.key === 'ArrowLeft') controlsRef.current.keys.left = false;
      else if (key === 'd' || event.key === 'ArrowRight') controlsRef.current.keys.right = false;
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    world.phase,
    showAbout,
    boat.discoveredDestinationId,
    ensureAudioStarted,
    handleBegin,
    handleApproachDestination,
  ]);

  const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (world.phase !== 'sailing') return;
    const rect = event.currentTarget.getBoundingClientRect();
    controlsRef.current.pointerX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    controlsRef.current.pointerY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    controlsRef.current.pointerActive = true;
  };

  const onPointerLeave = () => {
    controlsRef.current.pointerActive = false;
    controlsRef.current.pointerX = 0;
    controlsRef.current.pointerY = 0;
  };

  const onTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (world.phase !== 'sailing') return;
    ensureAudioStarted();
    const touch = event.touches[0];
    if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    if (world.phase !== 'sailing') return;
    const touch = event.touches[0];
    if (!touch) return;
    controlsRef.current.pointerX = (touch.clientX / window.innerWidth) * 2 - 1;
    controlsRef.current.pointerY = (touch.clientY / window.innerHeight) * 2 - 1;
    controlsRef.current.pointerActive = true;

    const start = touchStartRef.current;
    if (start) {
      const dy = start.y - touch.clientY;
      controlsRef.current.wheelImpulse += dy * 0.015;
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const onTouchEnd = () => {
    touchStartRef.current = null;
    controlsRef.current.pointerActive = false;
  };

  const discoveredDest = getDestinationById(boat.discoveredDestinationId);
  const nearestDest = getDestinationById(boat.nearestDestinationId);
  const approachingDest = getDestinationById(world.activeDestinationId);
  const isDiscoveredVisited = discoveredDest ? world.visitedIds.includes(discoveredDest.id) : false;

  // Convert bearing radians to CSS rotation degrees for the minimal compass indicator
  const compassDegrees = (-boat.nearestBearing * 180) / Math.PI;

  return (
    <main
      className="fixed inset-0 isolate overflow-hidden bg-[#03060d] text-[#f0e5ce] select-none"
      aria-label="Ananta celestial ocean"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      {/* 1. Persistent WebGL Ocean World (stays mounted across all phases) */}
      {gpuFailed ? (
        <div
          className="fixed inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${FALLBACK_OCEAN_IMAGE})` }}
          role="img"
          aria-label="Infinite celestial ocean with a waiting wooden skiff"
        />
      ) : (
        <SagaraOceanScene
          phase={world.phase}
          activeDestinationId={world.activeDestinationId}
          visitedIds={world.visitedIds}
          reducedMotion={reducedMotion}
          controlsRef={controlsRef}
          onBoatUpdate={setBoat}
          onIntroComplete={handleIntroComplete}
          onDockComplete={handleDockComplete}
          onReturnComplete={handleReturnComplete}
          onGpuFailure={handleGpuFailure}
        />
      )}

      {/* Subtle atmospheric edge vignette */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(2,6,15,0.62)_100%)]" />

      {/* 2. Opening Veil — pure black, wind/water unlocked by a single "Begin" gesture */}
      {world.phase === 'opening' && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#03060d] px-6 text-center transition-opacity duration-1000">
          <p className="font-rozha text-lg tracking-[0.24em] text-[#d9bc86]/80">अनन्त</p>
          <h1 className="mt-2 font-cinzel text-3xl tracking-[0.38em] text-[#f3e6cc] sm:text-5xl">
            ANANTA
          </h1>
          <p className="mt-5 max-w-md font-cormorant text-base italic tracking-wide text-[#c7bca7]/80 sm:text-lg">
            An infinite night ocean. A waiting skiff. Distant shores of sacred story.
          </p>
          <button
            type="button"
            onClick={handleBegin}
            className="mt-10 border border-[#e0c38c]/45 px-9 py-3 font-cinzel text-xs uppercase tracking-[0.32em] text-[#f3e6cc] transition duration-500 hover:border-[#f3e6cc] hover:bg-[#e0c38c]/10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#f3e6cc]"
          >
            Begin
          </button>
        </div>
      )}

      {/* 3. Intro Cinematic Fade */}
      {world.phase === 'intro' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-center pb-14">
          <p className="font-cormorant text-sm italic tracking-[0.18em] text-[#e5d5b5]/75 animate-fade-in">
            The stars awaken. Your vessel waits upon the dark water.
          </p>
        </div>
      )}

      {/* 4. Minimal Sailing HUD (hidden during opening and inside story scene) */}
      {(world.phase === 'sailing' || world.phase === 'approaching' || world.phase === 'returning') && (
        <>
          <header className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-5 sm:px-9 sm:py-7">
            <div className="flex items-center gap-5">
              <div>
                <p className="font-cinzel text-xs tracking-[0.36em] text-[#efe0c2] sm:text-sm">ANANTA</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAbout(true)}
                className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em] text-[#cfc4ae]/70 transition hover:text-[#f3e6cc]"
              >
                <Info size={13} strokeWidth={1.4} />
                <span>About this journey</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute ambient sound' : 'Mute ambient sound'}
              className="inline-flex items-center gap-2 border border-[#e0c38c]/25 px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] text-[#e4d5b7]/80 transition hover:border-[#e0c38c]/65 hover:text-[#f7ecd6]"
            >
              {isMuted ? <VolumeX size={14} strokeWidth={1.5} /> : <Volume2 size={14} strokeWidth={1.5} />}
              <span className="hidden sm:inline">{isMuted ? 'Muted' : 'Sound'}</span>
            </button>
          </header>

          {/* Diegetic Discovery Overlay — light typographic presence, never a heavy card */}
          {world.phase === 'sailing' && discoveredDest && (
            <div
              className="fixed left-1/2 top-[22%] z-20 w-[min(28rem,calc(100vw-3rem))] -translate-x-1/2 text-center animate-fade-in"
              aria-live="polite"
            >
              <p className="font-rozha text-lg tracking-[0.14em] text-[#e8ca92]/90">
                {discoveredDest.devanagariTitle}
              </p>
              <h2 className="mt-1 font-cinzel text-xl tracking-[0.18em] text-[#f7ecd7] sm:text-2xl">
                {discoveredDest.title}
              </h2>
              <p className="mt-3 font-cormorant text-base italic leading-relaxed text-[#e0d4be]/90 sm:text-lg">
                {discoveredDest.introLine}
              </p>
              <div className="mt-5 flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => handleApproachDestination(discoveredDest.id)}
                  className="inline-flex items-center gap-2 border border-[#e6c993]/60 bg-[#081322]/55 px-6 py-2.5 font-cinzel text-[11px] uppercase tracking-[0.24em] text-[#f7ecd7] transition hover:border-[#f7ecd7] hover:bg-[#e6c993]/15 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#f7ecd7]"
                >
                  <Anchor size={13} strokeWidth={1.5} />
                  <span>{isDiscoveredVisited ? 'Return to Shore' : 'Approach & Dock'}</span>
                </button>
              </div>
              {isDiscoveredVisited && (
                <p className="mt-2.5 text-[10px] uppercase tracking-[0.24em] text-[#d9bc86]/65">
                  Visited • Its lamp remains lit
                </p>
              )}
            </div>
          )}

          {/* Static Fallback Direct Entry (when WebGL is unavailable) */}
          {gpuFailed && world.phase === 'sailing' && !discoveredDest && sagaraDestinations[0] && (
            <div className="fixed left-1/2 top-1/2 z-20 w-[min(26rem,calc(100vw-3rem))] -translate-x-1/2 -translate-y-1/2 text-center">
              <p className="font-rozha text-lg text-[#e8ca92]">{sagaraDestinations[0].devanagariTitle}</p>
              <h2 className="mt-1 font-cinzel text-2xl tracking-[0.16em] text-[#f7ecd7]">
                {sagaraDestinations[0].title}
              </h2>
              <p className="mt-3 font-cormorant text-base italic text-[#dfd3bc]/90">
                {sagaraDestinations[0].introLine}
              </p>
              <button
                type="button"
                onClick={() => handleApproachDestination(sagaraDestinations[0].id)}
                className="mt-6 inline-flex items-center gap-2 border border-[#e6c993]/60 bg-[#07111f]/75 px-6 py-2.5 font-cinzel text-[11px] uppercase tracking-[0.24em] text-[#f7ecd7] transition hover:border-[#f7ecd7]"
              >
                <Anchor size={13} />
                <span>Enter Story Shore</span>
              </button>
            </div>
          )}

          {/* Approaching / Mooring Whisper */}
          {world.phase === 'approaching' && approachingDest && (
            <div className="pointer-events-none fixed inset-x-0 bottom-14 z-20 text-center animate-fade-in">
              <p className="text-[10px] uppercase tracking-[0.3em] text-[#e6c993]/80">
                Mooring at {approachingDest.title}
              </p>
            </div>
          )}

          {/* Minimal Diegetic Compass & Controls Hint */}
          {world.phase === 'sailing' && !gpuFailed && (
            <footer className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex flex-col items-center gap-2.5 px-4 text-center sm:bottom-8">
              {nearestDest && (
                <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-[#e6d7ba]/75">
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#e0c38c]/35"
                    aria-hidden="true"
                  >
                    <Compass
                      size={14}
                      strokeWidth={1.3}
                      className="text-[#e8ca92] transition-transform duration-150"
                      style={{ transform: `rotate(${compassDegrees}deg)` }}
                    />
                  </span>
                  <span>
                    {boat.discoveredDestinationId
                      ? `${nearestDest.title} ahead`
                      : `A distant glow • ${Math.max(1, Math.round(boat.nearestDistance))}m`}
                  </span>
                </div>
              )}
              <p className="text-[9px] uppercase tracking-[0.2em] text-[#c7bca7]/55 sm:text-[10px]">
                Scroll or W/A/S/D to sail • Move pointer to steer • Click water to ripple
              </p>
            </footer>
          )}
        </>
      )}

      {/* 5. Story Scene Overlay via Scene Registry (WebGL ocean remains mounted & paused beneath) */}
      {world.phase === 'in-scene' && (() => {
        const activeDest = getDestinationById(world.activeDestinationId);
        const SceneComponent = resolveStoryScene(activeDest?.sceneId);
        if (!SceneComponent) return null;
        return (
          <div className="fixed inset-0 z-40 animate-fade-in">
            <SceneComponent
              reducedMotion={reducedMotion}
              onReturnToBoat={handleReturnToBoat}
            />
          </div>
        );
      })()}

      {/* 6. "About this journey" Overlay (Framing Note + Accessibility + Replay) */}
      {showAbout && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050c]/82 px-5"
          role="dialog"
          aria-modal="true"
          aria-label="About this journey"
        >
          <div className="relative w-full max-w-lg border border-[#e0c38c]/25 bg-[#071120] p-7 text-left sm:p-9">
            <button
              type="button"
              onClick={() => setShowAbout(false)}
              aria-label="Close about overlay"
              className="absolute right-5 top-5 text-[#c7bca7]/70 transition hover:text-[#f5e9d3]"
            >
              <X size={18} strokeWidth={1.4} />
            </button>

            <p className="font-rozha text-sm tracking-[0.2em] text-[#d9bc86]/80">अनन्त • यात्रा</p>
            <h2 className="mt-1 font-cinzel text-lg tracking-[0.2em] text-[#f5e9d3]">
              About This Journey
            </h2>

            <p className="mt-4 font-cormorant text-base leading-relaxed text-[#ddd1bc]">
              The infinite cosmic ocean is a creative navigation metaphor — a way to drift between
              sacred stories and realms at your own pace. It does not imply that every scriptural
              narrative literally takes place upon an ocean; each story unfolds in its own setting,
              such as a royal court, a quiet forest bank, or a temple hall.
            </p>
            <p className="mt-3 font-cormorant text-base leading-relaxed text-[#c9bda6]">
              Visited shores remain softly illuminated so the ocean remembers where you have been.
              Narration and dialogue are retellings, kept distinct from scriptural references.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#e0c38c]/15 pt-5 text-[10px] uppercase tracking-[0.2em]">
              <button
                type="button"
                onClick={onToggleReducedMotion}
                className="text-[#d9bc86] transition hover:text-[#f7ecd7]"
              >
                Motion: {reducedMotion ? 'Reduced' : 'Full'}
              </button>
              <button
                type="button"
                onClick={handleReplayOpening}
                className="text-[#c7bca7]/80 transition hover:text-[#f7ecd7]"
              >
                Replay opening
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
