import React from 'react';
import {
  DhruvaCinematicExperience,
  StorySceneProps,
} from '../components/cinematic/DhruvaCinematicExperience';

/**
 * Scene registry mapping destination `sceneId` -> React story scene component.
 * Add future story scenes here without modifying SagaraYatra or ocean code.
 */
const SCENE_REGISTRY: Record<string, React.ComponentType<StorySceneProps>> = {
  'dhruva-maharaj': DhruvaCinematicExperience,
};

export function resolveStoryScene(
  sceneId: string | null | undefined,
): React.ComponentType<StorySceneProps> | null {
  if (!sceneId) return null;
  return SCENE_REGISTRY[sceneId] ?? null;
}
