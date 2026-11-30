import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  BookOpen,
  Headphones,
  Music,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DHRUVA_CINEMATIC_STORY } from '../../data/dhruvaExperience';
import { AudioSettingsState, soundEngine } from '../../services/soundEngine';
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
  const [beatIndex, setBeatIndex] = useState(0);
  const [subtitleVisible, setSubtitleVisible] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [usingTempAsset, setUsingTempAsset] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [audioState, setAudioState] = useState<AudioSettingsState>(() => soundEngine.getState());
  const [beatProgress, setBeatProgress] = useState(0); // 0..1 subtle hairline indicator
  const [hasRotatedSky, setHasRotatedSky] = useState(false);

  const beat = DHRUVA_CINEMATIC_STORY.scenes[beatIndex];

  const interactionRef = useRef<DepthSceneInteractionState>({
    pointerX: 0,
    pointerY: 0,
    followProgress: 0,
    mistClearProgress: 0,
    soundReachProgress: 0,
    stillnessProgress: 0,
    skyRotation: 0,
  });

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const isHoldingRef = useRef(false);
  const isReachingSoundRef = useRef(false);
  const advancingRef = useRef(false);
  const veenaNoteIndexRef = useRef(0);
  const lastVeenaAtRef = useRef(0);

  useEffect(() => soundEngine.subscribeState(setAudioState), []);

  // Stop all scene audio cleanly when leaving the scene
  useEffect(() => {
    return () => {
      soundEngine.stopSceneAudio(0.45);
    };
  }, []);

  const advanceToBeat = useCallback((nextIdx: number) => {
    if (advancingRef.current) return;
    if (nextIdx < 0 || nextIdx >= DHRUVA_CINEMATIC_STORY.scenes.length) return;
    advancingRef.current = true;
    setSubtitleVisible(false);
    soundEngine.stopVoiceOver();

    window.setTimeout(() => {
      setBeatIndex(nextIdx);
      setBeatProgress(0);
      isHoldingRef.current = false;
      isReachingSoundRef.current = false;
      interactionRef.current.followProgress = 0;
      interactionRef.current.mistClearProgress = 0;
      interactionRef.current.soundReachProgress = 0;
      interactionRef.current.stillnessProgress = 0;
      advancingRef.current = false;
    }, reducedMotion ? 120 : 650);
  }, [reducedMotion]);

  // Enter beat: update soundscape, optional VO, and fade in single subtitle line
  useEffect(() => {
    soundEngine.setBeatSoundscape(beat.beatId);
    soundEngine.playVoiceOver(beat.voId);
    soundEngine.setBeatStillness(0);

    const fadeInTimer = window.setTimeout(() => setSubtitleVisible(true), reducedMotion ? 60 : 320);
    // Keep Beat 3 subtitle hidden until the visitor reaches/listens to the veena sound
    if (beat.beatId === 'narada') {
      window.clearTimeout(fadeInTimer);
      setSubtitleVisible(false);
    }

    return () => {
      window.clearTimeout(fadeInTimer);
      soundEngine.stopVoiceOver();
    };
  }, [beat.beatId, beat.voId, reducedMotion]);

  // Smooth continuous loop for holding interactions (Beat 3 reach-sound & Beat 4 stay-still)
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (isDrawerOpen || advancingRef.current) return;

      if (beat.beatId === 'narada') {
        const distFromCenter = Math.hypot(interactionRef.current.pointerX, interactionRef.current.pointerY);
        const nearSound = isReachingSoundRef.current || distFromCenter < 0.36;
        if (nearSound) {
          interactionRef.current.soundReachProgress = Math.min(
            1,
            interactionRef.current.soundReachProgress + dt * 0.34,
          );
          if (now - lastVeenaAtRef.current > 900) {
            lastVeenaAtRef.current = now;
            soundEngine.playVeenaHarmonic(veenaNoteIndexRef.current++);
          }
          if (interactionRef.current.soundReachProgress > 0.32) {
            setSubtitleVisible(true);
          }
          setBeatProgress(interactionRef.current.soundReachProgress);
          if (interactionRef.current.soundReachProgress >= 1) {
            advanceToBeat(3);
          }
        }
      } else if (beat.beatId === 'tapasya') {
        if (isHoldingRef.current) {
          interactionRef.current.stillnessProgress = Math.min(
            1,
            interactionRef.current.stillnessProgress + dt * 0.32,
          );
        } else {
          interactionRef.current.stillnessProgress = Math.max(
            0,
            interactionRef.current.stillnessProgress - dt * 0.14,
          );
        }
        soundEngine.setBeatStillness(interactionRef.current.stillnessProgress);
        setBeatProgress(interactionRef.current.stillnessProgress);
        if (interactionRef.current.stillnessProgress >= 1) {
          soundEngine.playDiscoveryChime();
          advanceToBeat(4);
        }
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [beat.beatId, isDrawerOpen, advanceToBeat]);

  // Wheel & keyboard interactions per beat (accessible without pointer)
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (isDrawerOpen || advancingRef.current) return;
      if (beat.beatId === 'court') {
        event.preventDefault();
        const delta = Math.abs(event.deltaY) * 0.0018;
        interactionRef.current.followProgress = Math.min(1, interactionRef.current.followProgress + delta);
        setBeatProgress(interactionRef.current.followProgress);
        if (interactionRef.current.followProgress >= 1) advanceToBeat(1);
      } else if (beat.beatId === 'polestar') {
        event.preventDefault();
        interactionRef.current.skyRotation += event.deltaY * 0.0022;
        setHasRotatedSky(true);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (isDrawerOpen) {
        if (event.key === 'Escape') setIsDrawerOpen(false);
        return;
      }
      if (advancingRef.current) return;

      const key = event.key.toLowerCase();
      if (beat.beatId === 'court' && (key === 'w' || event.key === 'ArrowUp' || event.key === 'Enter')) {
        event.preventDefault();
        interactionRef.current.followProgress = Math.min(1, interactionRef.current.followProgress + 0.22);
        setBeatProgress(interactionRef.current.followProgress);
        if (interactionRef.current.followProgress >= 1) advanceToBeat(1);
      } else if (beat.beatId === 'madhuvana' && (event.key === 'ArrowRight' || event.key === 'ArrowLeft' || event.key === ' ')) {
        event.preventDefault();
        interactionRef.current.mistClearProgress = Math.min(1, interactionRef.current.mistClearProgress + 0.18);
        setBeatProgress(interactionRef.current.mistClearProgress);
        if (interactionRef.current.mistClearProgress >= 1) advanceToBeat(2);
      } else if (beat.beatId === 'narada' && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        isReachingSoundRef.current = true;
      } else if (beat.beatId === 'tapasya' && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        isHoldingRef.current = true;
      } else if (beat.beatId === 'polestar' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        interactionRef.current.skyRotation += event.key === 'ArrowRight' ? 0.18 : -0.18;
        setHasRotatedSky(true);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') {
        isHoldingRef.current = false;
        isReachingSoundRef.current = false;
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [beat.beatId, isDrawerOpen, advanceToBeat]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDrawerOpen || advancingRef.current) return;
    dragStartRef.current = { x: event.clientX, y: event.clientY };

    if (beat.beatId === 'tapasya') {
      isHoldingRef.current = true;
    } else if (beat.beatId === 'narada') {
      isReachingSoundRef.current = true;
      soundEngine.playVeenaHarmonic(veenaNoteIndexRef.current++);
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    const prevX = interactionRef.current.pointerX;
    const prevY = interactionRef.current.pointerY;
    interactionRef.current.pointerX = nx;
    interactionRef.current.pointerY = ny;

    if (isDrawerOpen || advancingRef.current) return;

    // Beat 1: Drag or swipe to follow the child outward
    if (beat.beatId === 'court' && dragStartRef.current) {
      const dist = Math.hypot(event.clientX - dragStartRef.current.x, event.clientY - dragStartRef.current.y);
      dragStartRef.current = { x: event.clientX, y: event.clientY };
      interactionRef.current.followProgress = Math.min(
        1,
        interactionRef.current.followProgress + dist * 0.0032,
      );
      setBeatProgress(interactionRef.current.followProgress);
      if (interactionRef.current.followProgress >= 1) {
        dragStartRef.current = null;
        advanceToBeat(1);
      }
    }

    // Beat 2: Pointer/touch acts like a lantern sweeping away the mist
    if (beat.beatId === 'madhuvana') {
      const moveDelta = Math.hypot(nx - prevX, ny - prevY);
      if (moveDelta > 0.004) {
        interactionRef.current.mistClearProgress = Math.min(
          1,
          interactionRef.current.mistClearProgress + moveDelta * 0.14,
        );
        setBeatProgress(interactionRef.current.mistClearProgress);
        if (interactionRef.current.mistClearProgress >= 1) {
          advanceToBeat(2);
        }
      }
    }

    // Beat 5: Drag to rotate the sky around the fixed Pole Star
    if (beat.beatId === 'polestar' && dragStartRef.current) {
      const dx = event.clientX - dragStartRef.current.x;
      dragStartRef.current = { x: event.clientX, y: event.clientY };
      interactionRef.current.skyRotation += dx * 0.0055;
      if (Math.abs(interactionRef.current.skyRotation) > 0.2) {
        setHasRotatedSky(true);
      }
    }
  };

  const onPointerUp = () => {
    dragStartRef.current = null;
    isHoldingRef.current = false;
    isReachingSoundRef.current = false;
  };

  const handleLeaveScene = () => {
    soundEngine.stopSceneAudio(0.4);
    onReturnToBoat();
  };

  return (
    <div
      className="relative w-screen h-dvh overflow-hidden bg-[#040814] text-[#f0e5ce] select-none touch-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerUp}
    >
      {/* 1. Reusable 2.5D / GLB Interactive DepthScene */}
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
          onAssetStatus={setUsingTempAsset}
          onWebGLFailure={() => setWebglFailed(true)}
        />
      )}

      {/* Soft cinematic vignette */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,transparent_48%,rgba(2,5,12,0.7)_100%)]" />

      {/* 2. Minimal Top Controls (Return to Boat, Temp Asset dev flag, Scriptural Sources, Audio toggles) */}
      <header className="relative z-30 flex items-center justify-between px-5 py-5 sm:px-9 sm:py-7">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleLeaveScene}
            onPointerDown={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-2 border border-[#e0c38c]/30 bg-[#060d1b]/55 px-3.5 py-2 text-[10px] uppercase tracking-[0.2em] text-[#e6d7ba] transition hover:border-[#f3e6cc] hover:text-white"
          >
            <ArrowLeft size={13} strokeWidth={1.5} />
            <span>Return to Boat</span>
          </button>

          {usingTempAsset && (
            <span
              className="border border-amber-300/35 bg-[#0a1324]/70 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-amber-200/80"
              title="Supply files in public/assets/dhruva/ (see ASSETS.md) to replace temporary silhouette"
            >
              TEMPORARY ASSET
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 border border-[#e0c38c]/30 bg-[#060d1b]/55 px-3 py-2 text-[10px] uppercase tracking-[0.18em] text-[#e6d7ba] transition hover:border-[#f3e6cc] hover:text-white"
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
                ? 'border-[#e0c38c]/35 bg-[#060d1b]/55 text-[#e8ca92]'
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
                ? 'border-[#e0c38c]/35 bg-[#060d1b]/55 text-[#e8ca92]'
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
            className="border border-[#e0c38c]/30 bg-[#060d1b]/55 px-2.5 py-2 text-[#e6d7ba] transition hover:border-[#f3e6cc]"
          >
            {audioState.muted ? <VolumeX size={13} strokeWidth={1.5} /> : <Volume2 size={13} strokeWidth={1.5} />}
          </button>
        </div>
      </header>

      {/* 3. Single Short Subtitle Line + Quiet Gesture Affordance (no cards, no Next/Prev) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-10 z-20 flex flex-col items-center px-6 text-center sm:bottom-12">
        {/* Single subtitle line (<= 14 words), fading smoothly with each beat */}
        <p
          aria-live="polite"
          className={`max-w-xl font-cormorant text-lg italic tracking-wide text-[#f2e6cf] transition-opacity duration-700 sm:text-xl ${
            subtitleVisible ? 'opacity-95' : 'opacity-0'
          }`}
        >
          {beat.subtitle}
        </p>

        {/* Quiet interaction whisper & subtle progress hairline */}
        <p className="mt-4 text-[10px] uppercase tracking-[0.26em] text-[#cbbda4]/65">
          {beat.interactionPrompt}
        </p>

        {beat.beatId !== 'polestar' ? (
          <div className="mt-3 h-px w-24 overflow-hidden bg-white/15">
            <div
              className="h-full bg-[#e6c993] transition-[width] duration-150"
              style={{ width: `${Math.round(beatProgress * 100)}%` }}
            />
          </div>
        ) : (
          <div
            className={`pointer-events-auto mt-5 transition-opacity duration-700 ${
              hasRotatedSky || reducedMotion ? 'opacity-100' : 'opacity-55'
            }`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleLeaveScene}
              className="inline-flex items-center gap-2 border border-[#e6c993]/55 bg-[#060e1d]/65 px-6 py-2.5 font-cinzel text-[11px] uppercase tracking-[0.24em] text-[#f5ebd6] transition hover:border-[#f5ebd6] hover:bg-[#e6c993]/15"
            >
              <Anchor size={13} strokeWidth={1.5} />
              <span>Return to Boat</span>
            </button>
          </div>
        )}

        {/* Quiet 5-beat dot indicator (allows gentle revisit without Next/Prev buttons) */}
        <div
          className="pointer-events-auto mt-5 flex items-center gap-2.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {DHRUVA_CINEMATIC_STORY.scenes.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => advanceToBeat(idx)}
              aria-label={s.stageName}
              title={s.stageName}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === beatIndex
                  ? 'w-5 bg-[#e6c993]'
                  : idx < beatIndex
                  ? 'w-1.5 bg-[#e6c993]/45'
                  : 'w-1.5 bg-white/20 hover:bg-white/40'
              }`}
            />
          ))}
        </div>
      </div>

      {/* 4. Scriptural Sources Drawer — all verses, narration, references & source layers live here */}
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
