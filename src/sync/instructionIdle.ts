import type { PageTrigger } from '../schema/story.js';

/** Default idle instruction VO repeat interval (Platypus-style hint loop). */
export const DEFAULT_INSTRUCTION_IDLE_MS = 8000;

/**
 * Resolve idle repeat for a trigger: per-trigger override, else host default.
 * `false` or `0` disables idle repeats.
 */
export function resolveInstructionIdleMs(
  trigger: Pick<PageTrigger, 'idleRepeatMs'>,
  hostDefault: number | false,
): number | false {
  const raw =
    trigger.idleRepeatMs !== undefined ? trigger.idleRepeatMs : hostDefault;
  if (raw === false || raw === 0) return false;
  return raw;
}
