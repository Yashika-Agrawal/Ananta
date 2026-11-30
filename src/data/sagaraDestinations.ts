/**
 * Ocean destinations are data, separate from the scene renderer.
 * Every destination declares its own type, world-space anchor, discovery/dock
 * radii, atmospheric mood, sound preset, and scene identifier so new realms
 * can be added without modifying the ocean renderer.
 */

export type DestinationType =
  | 'island'
  | 'forest'
  | 'temple'
  | 'palace'
  | 'divine-realm'
  | 'mountain'
  | 'celestial-event'
  | 'lake';

export type DestinationStatus = 'locked' | 'discoverable' | 'visited';

export type AmbientSoundPreset =
  | 'ocean-calm'
  | 'madhuvana-forest'
  | 'pillar-hall'
  | 'lotus-lake';

export interface DestinationMood {
  fogColor: number;
  fogDensity: number;
  horizonColor: number;
  waterColor: number;
  glowColor: number;
  ambientLightColor: number;
  ambientIntensity: number;
  moonColor: number;
  moonIntensity: number;
}

export interface SagaraDestination {
  id: string;
  title: string;
  devanagariTitle: string;
  type: DestinationType;
  /** World-space position on the ocean plane (units: meters) */
  position: { x: number; y: number; z: number };
  /** Offset from position where the boat comes to rest when mooring */
  mooringOffset: { x: number; y: number; z: number };
  /** Distance from boat at which the destination emerges & shows diegetic intro */
  discoveryRadius: number;
  /** Distance from boat at which approach/dock becomes prominent */
  dockRadius: number;
  /** Short one-to-two-line diegetic introduction */
  introLine: string;
  /** Lighting, fog, and water tint blended as the boat nears this realm */
  mood: DestinationMood;
  ambientSoundPreset: AmbientSoundPreset;
  /** Scene identifier resolved by the scene registry */
  sceneId: string;
  status: DestinationStatus;
  relatedStories: string[];
  relatedCharacters: string[];
}

export const DEFAULT_OCEAN_MOOD: DestinationMood = {
  fogColor: 0x061124,
  fogDensity: 0.0085,
  horizonColor: 0x4b3f39,
  waterColor: 0x071d36,
  glowColor: 0xe6c28b,
  ambientLightColor: 0x8da9cf,
  ambientIntensity: 1.25,
  moonColor: 0xb7cde8,
  moonIntensity: 1.7,
};

export const sagaraDestinations: SagaraDestination[] = [
  {
    id: 'dhruva-maharaj',
    title: 'Madhuvana — Dhruva Maharaj',
    devanagariTitle: 'ध्रुवचरितम्',
    type: 'forest',
    position: { x: -12, y: 0, z: -58 },
    mooringOffset: { x: 4.5, y: 0, z: 12.5 },
    discoveryRadius: 42,
    dockRadius: 20,
    introLine: 'A quiet forest bank beneath a single steady star — where a five-year-old prince sought what nothing could shake.',
    mood: {
      fogColor: 0x06171d,
      fogDensity: 0.0095,
      horizonColor: 0x5c4b3a,
      waterColor: 0x06202e,
      glowColor: 0xf0c987,
      ambientLightColor: 0x7cb0b8,
      ambientIntensity: 1.35,
      moonColor: 0xd9e6f5,
      moonIntensity: 1.9,
    },
    ambientSoundPreset: 'madhuvana-forest',
    sceneId: 'dhruva-maharaj',
    status: 'discoverable',
    relatedStories: ['dhruva-maharaj'],
    relatedCharacters: ['dhruva', 'narada-muni', 'vishnu', 'suniti', 'uttanapada'],
  },
];

export function getDestinationById(id: string | null | undefined): SagaraDestination | undefined {
  if (!id) return undefined;
  return sagaraDestinations.find((dest) => dest.id === id);
}
