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

type HotspotSequence = {
  targets?: string[];
  className?: string;
  steps?: TapAction[][];
};

/**
 * Next sequence step (or null when exhausted). Prefer `steps` (full action
 * lists); otherwise add a class to one authored `targets` block per tap.
 */
export function nextHotspotSequenceAction(
  sequenceIndex: number,
  sequence: HotspotSequence | undefined,
): { actions: TapAction[]; nextIndex: number } | null {
  if (!sequence) return null;
  if (sequence.steps?.length) {
    if (sequenceIndex < 0 || sequenceIndex >= sequence.steps.length) return null;
    const step = sequence.steps[sequenceIndex];
    if (!step?.length) return null;
    return { actions: [...step], nextIndex: sequenceIndex + 1 };
  }
  if (!sequence.targets?.length) return null;
  if (sequenceIndex < 0 || sequenceIndex >= sequence.targets.length) return null;
  const target = sequence.targets[sequenceIndex];
  if (!target) return null;
  return {
    actions: [
      {
        addClass: {
          target,
          className: sequence.className?.trim() || 'is-revealed',
        },
      },
    ],
    nextIndex: sequenceIndex + 1,
  };
}

export type HotspotTapMeta = {
  /** True when this tap finishes the hotspot's authored goal (not a wrong choice / mid-sequence). */
  goalComplete: boolean;
};

function actionsIncludeClass(actions: TapAction[], className: string): boolean {
  const re = new RegExp(`(?:^|\\s)${className}(?:\\s|$)`);
  return actions.some(
    (action) =>
      'addClass' in action && re.test(action.addClass.className),
  );
}

/** Autoplay toggle-only hotspots are not page "actions" for turn prompts. */
export function isAutoplayOnlyHotspot(
  block: Extract<StoryBlock, { type: 'hotspot' }>,
): boolean {
  const actions = [...(block.onTap ?? []), ...(block.onComplete ?? [])];
  if (block.sequence || block.requiredTaps != null) return false;
  if (actions.length === 0) return false;
  return actions.every((action) => 'toggleReadAloudAutoPlay' in action);
}

/**
 * Whether a tap finishes this hotspot's goal (sequence / required taps /
 * correct choice / simple tap). Wrong-choice taps (`is-wrong` without
 * `is-correct`) never count.
 */
export function hotspotGoalCompleteAfterTap(args: {
  block: Extract<StoryBlock, { type: 'hotspot' }>;
  sequenceIndexAfter: number;
  fireComplete: boolean;
  actions: TapAction[];
}): boolean {
  const { block, sequenceIndexAfter, fireComplete, actions } = args;
  if (isAutoplayOnlyHotspot(block)) return false;
  if (actionsIncludeClass(actions, 'is-wrong') && !actionsIncludeClass(actions, 'is-correct')) {
    return false;
  }
  if (fireComplete) return true;
  const sequence = block.sequence;
  if (sequence?.steps?.length) return sequenceIndexAfter >= sequence.steps.length;
  if (sequence?.targets?.length) return sequenceIndexAfter >= sequence.targets.length;
  if (block.requiredTaps != null) return false;
  return true;
}

export function renderHotspotBlock(
  block: Extract<StoryBlock, { type: 'hotspot' }>,
  onActions: (actions: TapAction[], meta: HotspotTapMeta) => void,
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
      actions.push(...step.actions);
      sequenceIndex = step.nextIndex;
    }
    const next = advanceHotspotTaps(taps, completed, block.requiredTaps);
    taps = next.taps;
    completed = next.completed;
    if (next.fireComplete) {
      actions.push(...(block.onComplete ?? []));
    }
    const goalComplete = hotspotGoalCompleteAfterTap({
      block,
      sequenceIndexAfter: sequenceIndex,
      fireComplete: next.fireComplete,
      actions,
    });
    onActions(actions, { goalComplete });
  });

  return el;
}
