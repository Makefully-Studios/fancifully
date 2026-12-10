import { isAutoplayOnlyHotspot } from '../render/blocks/HotspotBlock.js';
import type {
  PageTrigger,
  ReadAloudAutoPlay,
  StoryPage,
} from '../schema/story.js';

/** Whether a trigger should run for the current host autoplay mode. */
export function triggerMatchesAutoPlay(
  trigger: Pick<PageTrigger, 'whenAutoPlay'>,
  mode: ReadAloudAutoPlay,
): boolean {
  const modes = trigger.whenAutoPlay;
  if (!modes || modes.length === 0) return true;
  return modes.includes(mode);
}

/** Default attention targets: hotspots and areas on the page. */
export function defaultHighlightTargets(page: StoryPage): string[] {
  return page.blocks
    .filter((block) => block.type === 'hotspot' || block.type === 'area')
    .map((block) => block.id);
}

export function resolveHighlightTargets(
  page: StoryPage,
  trigger: PageTrigger,
): string[] {
  const listed = trigger.highlight?.targets;
  if (listed && listed.length > 0) return listed;
  return defaultHighlightTargets(page);
}

export function resolveHighlightClassName(trigger: PageTrigger): string {
  return trigger.highlight?.className?.trim() || 'fc-attention';
}

/**
 * Drop page prompts (highlight / instruction VO) when the reader already
 * completed the page interaction (e.g. tapped the hotspot during story VO).
 */
export function filterTriggersForUnmetInteraction<
  T extends { page: Pick<StoryPage, 'id'> },
>(items: readonly T[], interactedPageIds: ReadonlySet<string>): T[] {
  return items.filter(({ page }) => !interactedPageIds.has(page.id));
}

/**
 * True when the page has a reader action that should finish before a
 * page-turn pulse (requireComplete areas, or hotspots other than autoplay toggles).
 */
export function pageRequiresAction(page: StoryPage): boolean {
  return page.blocks.some((block) => {
    if (block.type === 'area') return Boolean(block.requireComplete);
    if (block.type === 'hotspot') return !isAutoplayOnlyHotspot(block);
    return false;
  });
}
