import type { Cue } from '../schema/story.js';

/** Event cue payload used to match attention-art item ids (prefer cue text). */
export function eventCueLabel(cue: Cue): string {
  const text = cue.text?.trim();
  if (text) return text;
  return cue.id.trim();
}

/** All distinct event labels in a track — items with these ids are event-gated. */
export function eventGateIds(cues: Cue[]): Set<string> {
  const ids = new Set<string>();
  for (const cue of cues) {
    const label = eventCueLabel(cue);
    if (label) ids.add(label);
  }
  return ids;
}

/** Active event labels at `timeSeconds` (usually 0–1 cues). */
export function activeEventIds(cues: Cue[], timeSeconds: number): string[] {
  const active: string[] = [];
  for (const cue of cues) {
    if (timeSeconds >= cue.start && timeSeconds < cue.end) {
      const label = eventCueLabel(cue);
      if (label) active.push(label);
    }
  }
  return active;
}
