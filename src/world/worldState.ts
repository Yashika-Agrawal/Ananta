import { getDestinationById } from '../data/sagaraDestinations';

export type WorldPhase =
  | 'opening'
  | 'intro'
  | 'sailing'
  | 'approaching'
  | 'in-scene'
  | 'returning';

export interface BoatSnapshot {
  x: number;
  z: number;
  heading: number;
  speed: number;
  nearestDestinationId: string | null;
  nearestDistance: number;
  nearestBearing: number; // radians relative to boat heading (0 = straight ahead)
  discoveredDestinationId: string | null;
  inDockRange: boolean;
  /** Projected screen position (0..1) of the discovered destination if in front of camera */
  discoveredScreenPos: { x: number; y: number; visible: boolean } | null;
}

export interface WorldState {
  phase: WorldPhase;
  activeDestinationId: string | null;
  visitedIds: string[];
  audioUnlocked: boolean;
  isReturningVisitor: boolean;
}

const STORAGE_VISITED_VISITOR = 'ananta:has-visited';
const STORAGE_VISITED_DESTINATIONS = 'ananta:visited-destinations';

export function readReturningVisitorFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_VISITED_VISITOR) === '1';
  } catch {
    return false;
  }
}

export function markVisitorSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_VISITED_VISITOR, '1');
  } catch {
    // ignore storage errors
  }
}

export function readVisitedDestinations(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_VISITED_DESTINATIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function persistVisitedDestination(destinationId: string): string[] {
  const existing = readVisitedDestinations();
  if (existing.includes(destinationId)) return existing;
  const next = [...existing, destinationId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_VISITED_DESTINATIONS, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

/**
 * Parse hash deep links of the form `#/destination/<id>`.
 */
export function parseDestinationFromHash(hash: string): string | null {
  const cleaned = hash.replace(/^#/, '');
  const match = cleaned.match(/^\/?destination\/([a-z0-9-]+)\/?$/i);
  if (!match) return null;
  const dest = getDestinationById(match[1]);
  return dest ? dest.id : null;
}

export function setDestinationHash(destinationId: string | null): void {
  if (typeof window === 'undefined') return;
  const targetHash = destinationId ? `#/destination/${destinationId}` : '#/';
  if (window.location.hash !== targetHash) {
    window.history.pushState(null, '', targetHash);
  }
}

export function computeInitialWorldState(): WorldState {
  const visitedIds = readVisitedDestinations();
  const isReturningVisitor = readReturningVisitorFlag();
  const deepLinkId = typeof window !== 'undefined' ? parseDestinationFromHash(window.location.hash) : null;

  if (deepLinkId) {
    markVisitorSeen();
    return {
      phase: 'in-scene',
      activeDestinationId: deepLinkId,
      visitedIds: visitedIds.includes(deepLinkId) ? visitedIds : persistVisitedDestination(deepLinkId),
      audioUnlocked: false,
      isReturningVisitor: true,
    };
  }

  if (isReturningVisitor) {
    return {
      phase: 'sailing',
      activeDestinationId: null,
      visitedIds,
      audioUnlocked: false,
      isReturningVisitor: true,
    };
  }

  return {
    phase: 'opening',
    activeDestinationId: null,
    visitedIds,
    audioUnlocked: false,
    isReturningVisitor: false,
  };
}
