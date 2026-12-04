import type { StoryBlock, TapAction } from '../../schema/story.js';
import { applyLayout, applyZIndex } from '../layout.js';

/** Advance tap count; `fireComplete` is true only on the first crossing of `required`. */
export function advanceHotspotTaps(
  taps: number,
  completed: boolean,
  required: number | undefined,
): { taps: number; completed: boolean; fireComplete: boolean } {
  const nextTaps = taps + 1;
  if (required != null && !completed && nextTaps >= required) {
    return { taps: nextTaps, completed: true, fireComplete: true };
  }
  return { taps: nextTaps, completed, fireComplete: false };
}

/**
 * Next sequence step (or null when exhausted). Used by hotspot taps to add a
 * class to one authored target block per tap.
 */
export function nextHotspotSequenceAction(
  sequenceIndex: number,
  sequence: { targets: string[]; className?: string } | undefined,
): { action: TapAction; nextIndex: number } | null {
  if (!sequence?.targets?.length) return null;
  if (sequenceIndex < 0 || sequenceIndex >= sequence.targets.length) return null;
  const target = sequence.targets[sequenceIndex];
  if (!target) return null;
  return {
    action: {
      addClass: {
        target,
        className: sequence.className?.trim() || 'is-revealed',
      },
    },
    nextIndex: sequenceIndex + 1,
  };
}

export function renderHotspotBlock(
  block: Extract<StoryBlock, { type: 'hotspot' }>,
  onActions: (actions: TapAction[]) => void,
): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = ['fc-block', 'fc-block-hotspot', block.className].filter(Boolean).join(' ');
  el.dataset.blockId = block.id;
  el.setAttribute('aria-label', block.ariaLabel ?? block.id);
  applyLayout(el, block.layout);
  applyZIndex(el, block.zIndex);

  let taps = 0;
  let completed = false;
  let sequenceIndex = 0;

  el.addEventListener('click', (event) => {
    event.stopPropagation();
    const actions = [...(block.onTap ?? [])];
    const step = nextHotspotSequenceAction(sequenceIndex, block.sequence);
    if (step) {
      actions.push(step.action);
      sequenceIndex = step.nextIndex;
    }
    onActions(actions);
    const next = advanceHotspotTaps(taps, completed, block.requiredTaps);
    taps = next.taps;
    completed = next.completed;
    if (next.fireComplete) {
      onActions(block.onComplete ?? []);
    }
  });

  return el;
}
