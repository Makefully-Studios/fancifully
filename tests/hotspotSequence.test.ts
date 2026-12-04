import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

/** Mirror of HotspotBlock.nextHotspotSequenceAction (avoid TS path imports in node:test). */
function nextHotspotSequenceAction(
  sequenceIndex: number,
  sequence: { targets: string[]; className?: string } | undefined,
): { action: { addClass: { target: string; className: string } }; nextIndex: number } | null {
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

describe('hotspot sequence', () => {
  it('advances one target per tap with default class', () => {
    const sequence = { targets: ['a', 'b', 'c'] };
    const first = nextHotspotSequenceAction(0, sequence);
    assert.deepEqual(first?.action, {
      addClass: { target: 'a', className: 'is-revealed' },
    });
    const second = nextHotspotSequenceAction(first!.nextIndex, sequence);
    assert.deepEqual(second?.action, {
      addClass: { target: 'b', className: 'is-revealed' },
    });
    const third = nextHotspotSequenceAction(second!.nextIndex, {
      ...sequence,
      className: 'is-lit',
    });
    assert.deepEqual(third?.action, {
      addClass: { target: 'c', className: 'is-lit' },
    });
    assert.equal(nextHotspotSequenceAction(third!.nextIndex, sequence), null);
  });
});
