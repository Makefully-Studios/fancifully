import type { ReadAloudAutoPlay, StoryPage } from '../schema/story.js';
import { pageRequiresAction, triggerMatchesAutoPlay } from './pageTriggers.js';

/**
 * Per-page gates that must all clear before the autoplay page-turn pulse
 * (and book-mode auto-advance). Spread readiness = every visible page's set
 * is empty.
 */
export type PageTurnGate = 'storyVo' | 'instructionVo' | 'action';

export type PageTurnRegister = Map<string, Set<PageTurnGate>>;

/** True when the page has authored story read-aloud (page or text blocks). */
export function pageHasStoryVo(page: StoryPage): boolean {
  if (page.readAloud) return true;
  return page.blocks.some(
    (block) => block.type === 'text' && Boolean(block.readAloud),
  );
}

/** True when an afterReadAloud trigger would play instruction VO in this mode. */
export function pageHasInstructionVo(
  page: StoryPage,
  mode: ReadAloudAutoPlay,
): boolean {
  return (page.triggers ?? []).some(
    (trigger) =>
      trigger.when === 'afterReadAloud' &&
      Boolean(trigger.readAloud) &&
      triggerMatchesAutoPlay(trigger, mode),
  );
}

/**
 * Build the readiness register for the visible spread. Empty gate sets mean
 * that page is already satisfied (e.g. no VO and no action).
 */
export function createPageTurnRegister(
  pages: readonly StoryPage[],
  mode: ReadAloudAutoPlay,
): PageTurnRegister {
  const reg: PageTurnRegister = new Map();
  for (const page of pages) {
    const gates = new Set<PageTurnGate>();
    if (pageHasStoryVo(page)) gates.add('storyVo');
    if (pageHasInstructionVo(page, mode)) gates.add('instructionVo');
    if (pageRequiresAction(page)) gates.add('action');
    reg.set(page.id, gates);
  }
  return reg;
}

export function satisfyPageTurnGate(
  reg: PageTurnRegister,
  pageId: string,
  gate: PageTurnGate,
): void {
  reg.get(pageId)?.delete(gate);
}

export function satisfyPageTurnGateAll(
  reg: PageTurnRegister,
  gate: PageTurnGate,
): void {
  for (const gates of reg.values()) gates.delete(gate);
}

/** True when armed (non-empty map) and every page has cleared all gates. */
export function isPageTurnRegisterReady(reg: PageTurnRegister): boolean {
  if (reg.size === 0) return false;
  for (const gates of reg.values()) {
    if (gates.size > 0) return false;
  }
  return true;
}
