import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

type TapAction =
  | { addClass: { target: string; className: string } }
  | { removeClass: { target: string; className: string } }
  | { play: string };

/** Mirror of HotspotBlock.nextHotspotSequenceAction (avoid TS path imports in node:test). */
function nextHotspotSequenceAction(
  sequenceIndex: number,
  sequence:
    | { targets?: string[]; className?: string; steps?: TapAction[][] }
    | undefined,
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

describe('hotspot sequence', () => {
  it('advances one target per tap with default class', () => {
    const sequence = { targets: ['a', 'b', 'c'] };
    const first = nextHotspotSequenceAction(0, sequence);
    assert.deepEqual(first?.actions, [
      { addClass: { target: 'a', className: 'is-revealed' } },
    ]);
    const second = nextHotspotSequenceAction(first!.nextIndex, sequence);
    assert.deepEqual(second?.actions, [
      { addClass: { target: 'b', className: 'is-revealed' } },
    ]);
    const third = nextHotspotSequenceAction(second!.nextIndex, {
      ...sequence,
      className: 'is-lit',
    });
    assert.deepEqual(third?.actions, [
      { addClass: { target: 'c', className: 'is-lit' } },
    ]);
    assert.equal(nextHotspotSequenceAction(third!.nextIndex, sequence), null);
  });

  it('runs multi-action steps with play and removeClass', () => {
    const sequence = {
      steps: [
        [
          { addClass: { target: 'unit-1', className: 'is-revealed' } },
          { addClass: { target: 'num-1', className: 'is-revealed' } },
          { play: 'count-one' },
        ],
        [
          { addClass: { target: 'unit-2', className: 'is-revealed' } },
          { removeClass: { target: 'num-1', className: 'is-revealed' } },
          { addClass: { target: 'num-2', className: 'is-revealed' } },
          { play: 'count-two' },
        ],
      ],
    };
    const first = nextHotspotSequenceAction(0, sequence);
    assert.equal(first?.actions.length, 3);
    assert.deepEqual(first?.actions[2], { play: 'count-one' });
    const second = nextHotspotSequenceAction(first!.nextIndex, sequence);
    assert.equal(second?.actions.length, 4);
    assert.deepEqual(second?.actions[1], {
      removeClass: { target: 'num-1', className: 'is-revealed' },
    });
    assert.equal(nextHotspotSequenceAction(second!.nextIndex, sequence), null);
  });
});
