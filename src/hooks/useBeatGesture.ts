import { RefObject, useCallback, useEffect, useRef, useState } from 'react';

export type GestureDirection = 'forward' | 'back';

export interface BeatGestureEvent {
  direction: GestureDirection;
  /** Normalized impulse magnitude (0..1) */
  velocity: number;
  /** Source input modality */
  source: 'wheel' | 'touch' | 'drag' | 'key';
}

interface UseBeatGestureOptions {
  targetRef: RefObject<HTMLElement | null>;
  disabled?: boolean;
  /** Called for continuous forward/back intent (e.g. Beat 1 dolly progress, or stepping back) */
  onIntent: (event: BeatGestureEvent) => void;
  /** Optional horizontal drag handler (e.g. Beat 5 sky rotation) */
  onHorizontalDrag?: (deltaX: number) => void;
  /** Optional pointer move handler (parallax only — never story progress) */
  onPointerMove?: (nx: number, ny: number, clientX: number, clientY: number) => void;
  /** Optional press start/end handlers (e.g. Beat 3 reach-sound, Beat 4 stay-still) */
  onPressChange?: (pressed: boolean, nx: number, ny: number) => void;
}

export interface UseBeatGestureReturn {
  isCoarsePointer: boolean;
  /** Call immediately when a beat transition fires so trackpad momentum never double-skips. */
  lockMomentum: (durationMs?: number) => void;
}

/**
 * Unified gesture hook normalizing wheel, touch swipe, mouse drag, and keyboard
 * into 'forward' / 'back' intent with velocity and trackpad momentum debouncing.
 *
 * Conventions:
 * - Scroll down / Swipe up / Drag up / ArrowDown / W / Space => 'forward'
 * - Scroll up / Swipe down / Drag down / ArrowUp / S => 'back'
 * - Pointer hover/movement alone NEVER emits intent (parallax only).
 */
export function useBeatGesture({
  targetRef,
  disabled = false,
  onIntent,
  onHorizontalDrag,
  onPointerMove,
  onPressChange,
}: UseBeatGestureOptions): UseBeatGestureReturn {
  const [isCoarsePointer, setIsCoarsePointer] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches;
  });

  const callbacksRef = useRef({ onIntent, onHorizontalDrag, onPointerMove, onPressChange });
  callbacksRef.current = { onIntent, onHorizontalDrag, onPointerMove, onPressChange };

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  // Momentum guard state: prevents one trackpad flick from skipping >1 beat
  const lockUntilRef = useRef(0);
  const lastWheelAtRef = useRef(0);
  const peakWheelDeltaRef = useRef(0);
  const awaitingWheelDecayRef = useRef(false);

  const lockMomentum = useCallback((durationMs = 950) => {
    lockUntilRef.current = performance.now() + durationMs;
    awaitingWheelDecayRef.current = true;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(pointer: coarse)');
    const onChange = (e: MediaQueryListEvent) => setIsCoarsePointer(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;

    let activePointerId: number | null = null;
    let lastClientX = 0;
    let lastClientY = 0;
    let pointerType: 'touch' | 'drag' = 'drag';
    let dragAccumY = 0;

    const getNormalized = (clientX: number, clientY: number): [number, number] => {
      const rect = el.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      return [nx, ny];
    };

    const onWheel = (event: WheelEvent) => {
      if (disabledRef.current) return;
      // Block browser scroll bounce and horizontal back-swipe
      event.preventDefault();

      const now = performance.now();
      const absY = Math.abs(event.deltaY);
      if (absY < 2) return;

      // Trackpad momentum filter: after a beat transition, ignore decaying inertia tail
      // until either the cooldown expires AND a fresh gesture pause (>140ms) or spike occurs
      if (now < lockUntilRef.current) {
        lastWheelAtRef.current = now;
        return;
      }

      if (awaitingWheelDecayRef.current) {
        const gap = now - lastWheelAtRef.current;
        if (gap < 150 && absY <= peakWheelDeltaRef.current * 1.15) {
          lastWheelAtRef.current = now;
          peakWheelDeltaRef.current = Math.min(peakWheelDeltaRef.current, absY);
          return;
        }
        awaitingWheelDecayRef.current = false;
      }

      lastWheelAtRef.current = now;
      peakWheelDeltaRef.current = absY;

      const direction: GestureDirection = event.deltaY > 0 ? 'forward' : 'back';
      const velocity = Math.min(1, absY / 90);
      callbacksRef.current.onIntent({ direction, velocity, source: 'wheel' });
    };

    const onPointerDown = (event: PointerEvent) => {
      if (disabledRef.current) return;
      // Ignore clicks on interactive buttons/controls
      const target = event.target as HTMLElement | null;
      if (target && target.closest('button, a, [role="dialog"]')) return;

      activePointerId = event.pointerId;
      lastClientX = event.clientX;
      lastClientY = event.clientY;
      dragAccumY = 0;
      pointerType = event.pointerType === 'touch' ? 'touch' : 'drag';

      const [nx, ny] = getNormalized(event.clientX, event.clientY);
      callbacksRef.current.onPressChange?.(true, nx, ny);
    };

    const onPointerMove = (event: PointerEvent) => {
      const [nx, ny] = getNormalized(event.clientX, event.clientY);
      callbacksRef.current.onPointerMove?.(nx, ny, event.clientX, event.clientY);

      if (disabledRef.current) return;
      if (activePointerId !== event.pointerId) return;

      const dx = event.clientX - lastClientX;
      const dy = event.clientY - lastClientY;
      lastClientX = event.clientX;
      lastClientY = event.clientY;

      if (Math.abs(dx) > 0.5) {
        callbacksRef.current.onHorizontalDrag?.(dx);
      }

      // Require deliberate vertical movement before emitting forward/back intent
      dragAccumY += dy;
      if (Math.abs(dragAccumY) >= 6) {
        if (performance.now() >= lockUntilRef.current) {
          // Swipe/drag UP (negative dy) => forward; DOWN (positive dy) => back
          const direction: GestureDirection = dragAccumY < 0 ? 'forward' : 'back';
          const velocity = Math.min(1, Math.abs(dragAccumY) / 42);
          callbacksRef.current.onIntent({ direction, velocity, source: pointerType });
        }
        dragAccumY = 0;
      }
    };

    const endPointer = (event: PointerEvent) => {
      if (activePointerId !== event.pointerId) return;
      activePointerId = null;
      dragAccumY = 0;
      const [nx, ny] = getNormalized(event.clientX, event.clientY);
      callbacksRef.current.onPressChange?.(false, nx, ny);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (disabledRef.current) return;
      const key = event.key.toLowerCase();

      if (event.key === 'ArrowDown' || key === 'w') {
        event.preventDefault();
        if (performance.now() >= lockUntilRef.current) {
          callbacksRef.current.onIntent({ direction: 'forward', velocity: 0.75, source: 'key' });
        }
      } else if (event.key === 'ArrowUp' || key === 's') {
        event.preventDefault();
        if (performance.now() >= lockUntilRef.current) {
          callbacksRef.current.onIntent({ direction: 'back', velocity: 0.75, source: 'key' });
        }
      } else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        callbacksRef.current.onPressChange?.(true, 0, 0);
        if (performance.now() >= lockUntilRef.current) {
          callbacksRef.current.onIntent({ direction: 'forward', velocity: 0.6, source: 'key' });
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        callbacksRef.current.onHorizontalDrag?.(-28);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        callbacksRef.current.onHorizontalDrag?.(28);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') {
        callbacksRef.current.onPressChange?.(false, 0, 0);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', endPointer);
      el.removeEventListener('pointercancel', endPointer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [targetRef]);

  return { isCoarsePointer, lockMomentum };
}
