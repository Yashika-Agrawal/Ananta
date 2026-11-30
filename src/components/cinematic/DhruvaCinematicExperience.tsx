import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  BookOpen,
  ChevronUp,
  Headphones,
  Music,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DHRUVA_CINEMATIC_STORY } from '../../data/dhruvaExperience';
import { AudioSettingsState, soundEngine } from '../../services/soundEngine';
import { BeatGestureEvent, useBeatGesture } from '../../hooks/useBeatGesture';
import { DepthScene, DepthSceneInteractionState } from './DepthScene';
import { ScripturalDrawer } from './ScripturalDrawer';

export interface StorySceneProps {
  reducedMotion?: boolean;
  onReturnToBoat: () => void;
}

export const DhruvaCinematicExperience: React.FC<StorySceneProps> = ({
  reducedMotion = false,
  onReturnToBoat,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const [beatIndex, setBeatIndex] = useState(0);
  const [subtitleVisible, setSubtitleVisible] = useState(false);
  const [showGhostHint, setShowGhostHint] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [usingTempAsset, setUsingTempAsset] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [audioState, setAudioState] = useState<AudioSettingsState>(() => soundEngine.getState());
  const [hasRotatedSky, setHasRotatedSky] = useState(false);

  const progressBarRef = useRef<HTMLDivElement>(null);
  const handleAssetStatus = useCallback((temp: boolean) => setUsingTempAsset(temp), []);
  const handleWebGLFailure = useCallback(() => setWebglFailed(true), []);

  const updateProgressBar = useCallback((value: number) => {
    if (progressBarRef.current) {
      progressBarRef.current.style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
    }
  }, []);

  const beat = DHRUVA_CINEMATIC_STORY.scenes[beatIndex];
  const beatIndexRef = useRef(beatIndex);
  beatIndexRef.current = beatIndex;

  const interactionRef = useRef<DepthSceneInteractionState>({
    pointerX: 0,
    pointerY: 0,
    followProgress: 0,
    mistClearProgress: 0,
    soundReachProgress: 0,
    stillnessProgress: 0,
    skyRotation: 0,
  });

  const isPressedRef = useRef(false);
  const advancingRef = useRef(false);
  const backAccumRef = useRef(0);
  const lastActivityAtRef = useRef(performance.now());
  const lastStepSoundAtRef = useRef(0);
  const veenaNoteIndexRef = useRef(0);
  const lastVeenaAtRef = useRef(0);

  useEffect(() => soundEngine.subscribeState(setAudioState), []);

  // Stop all scene audio cleanly when leaving the scene
  useEffect(() => {
    return () => {
      soundEngine.stopSceneAudio(0.45);
    };
  }, []);

  const markActivity = useCallback(() => {
    lastActivityAtRef.current = performance.now();
    setShowGhostHint(false);
  }, []);

  // Re-show the ghost gesture hint after 5 seconds of idle
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (isDrawerOpen || advancingRef.current) return;
      if (performance.now() - lastActivityAtRef.current >= 5000) {
        setShowGhostHint(true);
      }
    }, 600);
    return () => window.clearInterval(interval);
  }, [isDrawerOpen]);

  const lockMomentumRef = useRef<(ms?: number) => void>(() => {});

  const transitionToBeat = useCallback(
    (nextIdx: number) => {
      if (advancingRef.current) return;
      if (nextIdx < 0 || nextIdx >= DHRUVA_CINEMATIC_STORY.scenes.length) return;
      advancingRef.current = true;
      lockMomentumRef.current(980);
      setSubtitleVisible(false);
      setShowGhostHint(false);
      soundEngine.stopVoiceOver();

      window.setTimeout(() => {
        setBeatIndex(nextIdx);
        updateProgressBar(0);
        backAccumRef.current = 0;
        isPressedRef.current = false;
        interactionRef.current.followProgress = 0;
        interactionRef.current.mistClearProgress = 0;
        interactionRef.current.soundReachProgress = 0;
        interactionRef.current.stillnessProgress = 0;
        lastActivityAtRef.current = performance.now();
        setShowGhostHint(true);
        advancingRef.current = false;
      }, reducedMotion ? 120 : 620);
    },
    [reducedMotion],
  );

  // Unified gesture intent handler (scroll, touch swipe, drag, keyboard)
  const handleIntent = useCallback(
    (event: BeatGestureEvent) => {
      if (isDrawerOpen || advancingRef.current) return;
      const idx = beatIndexRef.current;
      const currentBeat = DHRUVA_CINEMATIC_STORY.scenes[idx];
      markActivity();

      // Going BACK to previous beat (swipe down / scroll up / ArrowUp)
      if (event.direction === 'back') {
        if (idx === 0) {
          // On Beat 1, pulling back gently recedes follow progress
          interactionRef.current.followProgress = Math.max(
            0,
            interactionRef.current.followProgress - 0.12 * Math.max(0.35, event.velocity),
          );
          updateProgressBar(interactionRef.current.followProgress);
          return;
        }
        backAccumRef.current += Math.max(0.35, event.velocity);
        if (backAccumRef.current >= 0.85 || event.source === 'key') {
          backAccumRef.current = 0;
          transitionToBeat(idx - 1);
        }
        return;
      }

      // FORWARD intent
      backAccumRef.current = 0;
      const impulse = Math.max(0.28, event.velocity);

      if (currentBeat.beatId === 'court') {
        const gain = event.source === 'key' ? 0.24 : 0.16 * impulse;
        interactionRef.current.followProgress = Math.min(
          1,
          interactionRef.current.followProgress + gain,
        );
        updateProgressBar(interactionRef.current.followProgress);

        const now = performance.now();
        if (now - lastStepSoundAtRef.current > 420) {
          lastStepSoundAtRef.current = now;
          soundEngine.playStepClothCue();
        }

        if (interactionRef.current.followProgress >= 1) {
          transitionToBeat(1);
        }
      } else if (currentBeat.beatId === 'madhuvana') {
        const gain = event.source === 'key' ? 0.22 : 0.14 * impulse;
        interactionRef.current.mistClearProgress = Math.min(
          1,
          interactionRef.current.mistClearProgress + gain,
        );
        updateProgressBar(interactionRef.current.mistClearProgress);
        if (interactionRef.current.mistClearProgress >= 1) {
          transitionToBeat(2);
        }
      } else if (currentBeat.beatId === 'narada') {
        // Intentional movement toward the sound advances Beat 3
        const gain = event.source === 'key' ? 0.22 : 0.15 * impulse;
        interactionRef.current.soundReachProgress = Math.min(
          1,
          interactionRef.current.soundReachProgress + gain,
        );
        updateProgressBar(interactionRef.current.soundReachProgress);
        const now = performance.now();
        if (now - lastVeenaAtRef.current > 700) {
          lastVeenaAtRef.current = now;
          soundEngine.playVeenaHarmonic(veenaNoteIndexRef.current++);
        }
        if (interactionRef.current.soundReachProgress > 0.28) {
          setSubtitleVisible(true);
        }
        if (interactionRef.current.soundReachProgress >= 1) {
          transitionToBeat(3);
        }
      } else if (currentBeat.beatId === 'tapasya' && reducedMotion) {
        // Reduced-motion accessible alternative for hold-to-still
        interactionRef.current.stillnessProgress = Math.min(
          1,
          interactionRef.current.stillnessProgress + 0.25,
        );
        updateProgressBar(interactionRef.current.stillnessProgress);
        soundEngine.setBeatStillness(interactionRef.current.stillnessProgress);
        if (interactionRef.current.stillnessProgress >= 1) {
          soundEngine.playDiscoveryChime();
          transitionToBeat(4);
        }
      } else if (currentBeat.beatId === 'polestar') {
        interactionRef.current.skyRotation += impulse * 0.22;
        setHasRotatedSky(true);
      }
    },
    [isDrawerOpen, markActivity, reducedMotion, transitionToBeat],
  );

  const handleHorizontalDrag = useCallback(
    (deltaX: number) => {
      if (isDrawerOpen || advancingRef.current) return;
      const currentBeat = DHRUVA_CINEMATIC_STORY.scenes[beatIndexRef.current];
      markActivity();

      if (currentBeat.beatId === 'madhuvana') {
        // Sweeping lantern across the mist on drag/touch
        interactionRef.current.mistClearProgress = Math.min(
          1,
          interactionRef.current.mistClearProgress + Math.abs(deltaX) * 0.0022,
        );
        updateProgressBar(interactionRef.current.mistClearProgress);
        if (interactionRef.current.mistClearProgress >= 1) {
          transitionToBeat(2);
        }
      } else if (currentBeat.beatId === 'polestar') {
        interactionRef.current.skyRotation += deltaX * 0.0055;
        if (Math.abs(interactionRef.current.skyRotation) > 0.16) {
          setHasRotatedSky(true);
        }
      }
    },
    [isDrawerOpen, markActivity, transitionToBeat],
  );

  // Pointer movement alone = parallax only (never triggers story progress)
  const handlePointerMove = useCallback((nx: number, ny: number) => {
    interactionRef.current.pointerX = nx;
    interactionRef.current.pointerY = ny;
  }, []);

  const handlePressChange = useCallback(
    (pressed: boolean) => {
      isPressedRef.current = pressed;
      if (pressed) {
        markActivity();
        const currentBeat = DHRUVA_CINEMATIC_STORY.scenes[beatIndexRef.current];
        if (currentBeat.beatId === 'narada') {
          soundEngine.playVeenaHarmonic(veenaNoteIndexRef.current++);
        }
      }
    },
    [markActivity],
  );

  const { isCoarsePointer, lockMomentum } = useBeatGesture({
    targetRef: containerRef,
    disabled: isDrawerOpen,
    onIntent: handleIntent,
    onHorizontalDrag: handleHorizontalDrag,
    onPointerMove: handlePointerMove,
    onPressChange: handlePressChange,
  });

  lockMomentumRef.current = lockMomentum;

  // Enter beat: update soundscape, optional VO, and fade in single subtitle line
  useEffect(() => {
    soundEngine.setBeatSoundscape(beat.beatId);
    soundEngine.playVoiceOver(beat.voId);
    soundEngine.setBeatStillness(0);

    const fadeInTimer = window.setTimeout(() => setSubtitleVisible(true), reducedMotion ? 60 : 320);
    if (beat.beatId === 'narada') {
      window.clearTimeout(fadeInTimer);
      setSubtitleVisible(false);
    }

    return () => {
      window.clearTimeout(fadeInTimer);
      soundEngine.stopVoiceOver();
    };
  }, [beat.beatId, beat.voId, reducedMotion]);

  // Continuous loop: Beat 1 gentle decay when stopped; Beat 3 press-to-listen; Beat 4 press-to-still
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (isDrawerOpen || advancingRef.current) return;

      if (beat.beatId === 'court') {
        // Only decay gently after 1.8s of complete idle so active scrolling stays silky smooth
        const idleMs = now - lastActivityAtRef.current;
        if (idleMs > 1800 && interactionRef.current.followProgress > 0) {
          interactionRef.current.followProgress = Math.max(
            0,
            interactionRef.current.followProgress - dt * 0.1,
          );
          updateProgressBar(interactionRef.current.followProgress);
        }
      } else if (beat.beatId === 'narada') {
        // Requires intentional press/hold (hover alone does NOT advance)
        if (isPressedRef.current) {
          interactionRef.current.soundReachProgress = Math.min(
            1,
            interactionRef.current.soundReachProgress + dt * 0.36,
          );
          if (now - lastVeenaAtRef.current > 850) {
            lastVeenaAtRef.current = now;
            soundEngine.playVeenaHarmonic(veenaNoteIndexRef.current++);
          }
          if (interactionRef.current.soundReachProgress > 0.28) {
            setSubtitleVisible(true);
          }
          updateProgressBar(interactionRef.current.soundReachProgress);
          if (interactionRef.current.soundReachProgress >= 1) {
            transitionToBeat(3);
          }
        }
      } else if (beat.beatId === 'tapasya') {
        if (isPressedRef.current) {
          interactionRef.current.stillnessProgress = Math.min(
            1,
            interactionRef.current.stillnessProgress + dt * 0.32,
          );
        } else if (!reducedMotion) {
          interactionRef.current.stillnessProgress = Math.max(
            0,
            interactionRef.current.stillnessProgress - dt * 0.14,
          );
        }
        soundEngine.setBeatStillness(interactionRef.current.stillnessProgress);
        updateProgressBar(interactionRef.current.stillnessProgress);
        if (interactionRef.current.stillnessProgress >= 1) {
          soundEngine.playDiscoveryChime();
          transitionToBeat(4);
        }
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [beat.beatId, isDrawerOpen, reducedMotion, transitionToBeat, updateProgressBar]);

  const handleLeaveScene = () => {
    soundEngine.stopSceneAudio(0.4);
    onReturnToBoat();
  };

  // Device-adapted gesture hint copy
  const getHintCopy = (): string => {
    switch (beat.beatId) {
      case 'court':
        return isCoarsePointer ? 'Swipe up to follow him' : 'Scroll to follow him';
      case 'madhuvana':
        return isCoarsePointer ? 'Drag to part the mist' : 'Scroll or drag to part the mist';
      case 'narada':
        return isCoarsePointer ? 'Press and hold to listen' : 'Press and hold, or scroll toward the sound';
      case 'tapasya':
        return isCoarsePointer ? 'Press and hold to stay still' : 'Hold pointer or Space to stay still';
      case 'polestar':
        return isCoarsePointer ? 'Drag to turn the night sky' : 'Drag to turn the sky around the fixed star';
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-screen h-dvh overflow-hidden bg-[#050915] text-[#f0e5ce] select-none touch-none overscroll-none"
      style={{ touchAction: 'none', overscrollBehavior: 'none' }}
    >
      {/* 1. Layered 2.5D Interactive DepthScene */}
      {webglFailed ? (
        <div
          className="fixed inset-0 bg-[radial-gradient(ellipse_at_center,#10203a_0%,#050b16_68%,#02050c_100%)]"
          aria-label="Dhruva story atmosphere fallback"
        />
      ) : (
        <DepthScene
          assetFolder="dhruva"
          beatId={beat.beatId}
          reducedMotion={reducedMotion}
          interactionRef={interactionRef}
          onAssetStatus={handleAssetStatus}
          onWebGLFailure={handleWebGLFailure}
        />
      )}

      {/* Subtle atmospheric vignette */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,transparent_54%,rgba(2,5,12,0.58)_100%)]" />

      {/* 2. Minimal Top Controls */}
      <header className="relative z-30 flex items-center justify-between px-5 py-5 sm:px-9 sm:py-7">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleLeaveScene}
            className="inline-flex items-center gap-2 border border-[#e0c38c]/30 bg-[#060d1b]/60 px-3.5 py-2 text-[10px] uppercase tracking-[0.2em] text-[#e6d7ba] transition hover:border-[#f3e6cc] hover:text-white"
          >
            <ArrowLeft size={13} strokeWidth={1.5} />
            <span>Return to Boat</span>
          </button>

          {usingTempAsset && (
            <span
              className="border border-amber-300/35 bg-[#0a1324]/70 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-amber-200/80"
              title="Supply files in public/assets/dhruva/ (see ASSETS.md)"
            >
              TEMPORARY ASSET
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 border border-[#e0c38c]/30 bg-[#060d1b]/60 px-3 py-2 text-[10px] uppercase tracking-[0.18em] text-[#e6d7ba] transition hover:border-[#f3e6cc] hover:text-white"
          >
            <BookOpen size={13} strokeWidth={1.5} />
            <span className="hidden sm:inline">Sources</span>
          </button>

          <button
            type="button"
            onClick={() => soundEngine.toggleMusic()}
            title={audioState.musicEnabled ? 'Disable ambience' : 'Enable ambience'}
            aria-label={audioState.musicEnabled ? 'Disable ambience' : 'Enable ambience'}
            className={`border px-2.5 py-2 transition ${
              audioState.musicEnabled && !audioState.muted
                ? 'border-[#e0c38c]/35 bg-[#060d1b]/60 text-[#e8ca92]'
                : 'border-white/15 bg-[#060d1b]/45 text-white/40'
            }`}
          >
            <Music size={13} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => soundEngine.toggleNarration()}
            title={audioState.narrationEnabled ? 'Disable narration' : 'Enable narration'}
            aria-label={audioState.narrationEnabled ? 'Disable narration' : 'Enable narration'}
            className={`border px-2.5 py-2 transition ${
              audioState.narrationEnabled && !audioState.muted
                ? 'border-[#e0c38c]/35 bg-[#060d1b]/60 text-[#e8ca92]'
                : 'border-white/15 bg-[#060d1b]/45 text-white/40'
            }`}
          >
            <Headphones size={13} strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => soundEngine.toggleMute()}
            title={audioState.muted ? 'Unmute all' : 'Mute all'}
            aria-label={audioState.muted ? 'Unmute all' : 'Mute all'}
            className="border border-[#e0c38c]/30 bg-[#060d1b]/60 px-2.5 py-2 text-[#e6d7ba] transition hover:border-[#f3e6cc]"
          >
            {audioState.muted ? <VolumeX size={13} strokeWidth={1.5} /> : <Volume2 size={13} strokeWidth={1.5} />}
          </button>
        </div>
      </header>

      {/* 3. Single Short Subtitle Line + Animated Ghost Gesture Cue + Non-Interactive Progress Marks */}
      <div className="pointer-events-none fixed inset-x-0 bottom-9 z-20 flex flex-col items-center px-6 text-center sm:bottom-11">
        {/* Single subtitle line (<= 14 words) */}
        <p
          aria-live="polite"
          className={`max-w-xl font-cormorant text-lg italic tracking-wide text-[#f4ead5] transition-opacity duration-700 sm:text-xl ${
            subtitleVisible ? 'opacity-95' : 'opacity-0'
          }`}
        >
          {beat.subtitle}
        </p>

        {/* Animated ghost swipe/scroll cue (shows on entry & after 5s idle, fades when interacting) */}
        <div
          className={`mt-4 flex flex-col items-center gap-1.5 transition-opacity duration-500 ${
            showGhostHint ? 'opacity-85' : 'opacity-0'
          }`}
        >
          {isCoarsePointer ? (
            <ChevronUp
              size={15}
              strokeWidth={1.4}
              className={`text-[#e6c993]/80 ${reducedMotion ? '' : 'animate-bounce'}`}
              aria-hidden="true"
            />
          ) : (
            <span
              className="inline-flex h-5 w-3 items-start justify-center rounded-full border border-[#e6c993]/55 p-0.5"
              aria-hidden="true"
            >
              <span
                className={`h-1.5 w-1 rounded-full bg-[#e6c993]/85 ${reducedMotion ? '' : 'animate-bounce'}`}
              />
            </span>
          )}
          <p className="text-[10px] uppercase tracking-[0.24em] text-[#d9ccb3]/80">
            {getHintCopy()}
          </p>
        </div>

        {/* Subtle progress hairline (Beats 1-4) or Return to Boat (Beat 5) */}
        {beat.beatId !== 'polestar' ? (
          <div className="mt-3 h-px w-24 overflow-hidden bg-white/15">
            <div
              ref={progressBarRef}
              className="h-full bg-[#e6c993] transition-[width] duration-75"
              style={{ width: '0%' }}
            />
          </div>
        ) : (
          <div
            className={`pointer-events-auto mt-4 transition-opacity duration-700 ${
              hasRotatedSky || reducedMotion ? 'opacity-100' : 'opacity-65'
            }`}
          >
            <button
              type="button"
              onClick={handleLeaveScene}
              className="inline-flex items-center gap-2 border border-[#e6c993]/55 bg-[#060e1d]/70 px-6 py-2.5 font-cinzel text-[11px] uppercase tracking-[0.24em] text-[#f5ebd6] transition hover:border-[#f5ebd6] hover:bg-[#e6c993]/15"
            >
              <Anchor size={13} strokeWidth={1.5} />
              <span>Return to Boat</span>
            </button>
          </div>
        )}

        {/* Five tiny non-interactive progress marks (pointer-events: none) */}
        <div
          className="pointer-events-none mt-4 flex items-center gap-2"
          aria-label={`Beat ${beatIndex + 1} of ${DHRUVA_CINEMATIC_STORY.scenes.length}`}
        >
          {DHRUVA_CINEMATIC_STORY.scenes.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1 rounded-full transition-all duration-300 ${
                idx === beatIndex
                  ? 'w-4 bg-[#e6c993]/90'
                  : idx < beatIndex
                  ? 'w-1 bg-[#e6c993]/40'
                  : 'w-1 bg-white/20'
              }`}
            />
          ))}
        </div>
      </div>

      {/* 4. Scriptural Sources Drawer */}
      <ScripturalDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title={`${DHRUVA_CINEMATIC_STORY.title} — ${beat.stageName}`}
        devanagariTitle={beat.devanagariTitle}
        sanskritVerse={beat.sanskritVerse}
        sourceText={beat.scriptureReference}
        verified={beat.verified}
        sourceUrl={beat.sourceUrl}
        narration={beat.narration}
        sourceLayers={beat.sourceLayers}
      />
    </div>
  );
};
