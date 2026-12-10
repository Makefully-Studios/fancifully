import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hotspotGoalCompleteAfterTap,
  isAutoplayOnlyHotspot,
} from '../src/render/blocks/HotspotBlock.ts';
import type { StoryBlock } from '../src/schema/story.ts';

type Hotspot = Extract<StoryBlock, { type: 'hotspot' }>;

function hotspot(partial: Partial<Hotspot> & Pick<Hotspot, 'id'>): Hotspot {
  return {
    type: 'hotspot',
    layout: {},
    onTap: [],
    onComplete: [],
    ...partial,
  };
}

describe('hotspot goal complete', () => {
  it('treats autoplay-only toggles as non-goals', () => {
    const block = hotspot({
      id: 'ap',
      onTap: [{ toggleReadAloudAutoPlay: ['page', 'off'] }],
    });
    assert.equal(isAutoplayOnlyHotspot(block), true);
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block,
        sequenceIndexAfter: 0,
        fireComplete: false,
        actions: block.onTap,
      }),
      false,
    );
  });

  it('completes simple taps and rejects wrong-choice taps', () => {
    const door = hotspot({
      id: 'door',
      onTap: [{ addClass: { target: 'door', className: 'is-open' } }],
    });
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: door,
        sequenceIndexAfter: 0,
        fireComplete: false,
        actions: door.onTap,
      }),
      true,
    );

    const wrong = hotspot({
      id: 'short',
      onTap: [{ addClass: { target: 'short', className: 'is-wrong' } }],
    });
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: wrong,
        sequenceIndexAfter: 0,
        fireComplete: false,
        actions: wrong.onTap,
      }),
      false,
    );

    const right = hotspot({
      id: 'mid',
      onTap: [{ addClass: { target: 'mid', className: 'is-correct' } }],
    });
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: right,
        sequenceIndexAfter: 0,
        fireComplete: false,
        actions: right.onTap,
      }),
      true,
    );
  });

  it('waits for required taps / sequence end', () => {
    const hearts = hotspot({
      id: 'hearts',
      requiredTaps: 5,
      sequence: { steps: [[{ play: 'count-one' }], [{ play: 'count-two' }]] },
    });
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: hearts,
        sequenceIndexAfter: 1,
        fireComplete: false,
        actions: [{ play: 'count-one' }],
      }),
      false,
    );
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: hearts,
        sequenceIndexAfter: 5,
        fireComplete: true,
        actions: [{ play: 'count-five' }],
      }),
      true,
    );

    const seqOnly = hotspot({
      id: 'seq',
      sequence: { targets: ['a', 'b', 'c'] },
    });
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: seqOnly,
        sequenceIndexAfter: 2,
        fireComplete: false,
        actions: [{ addClass: { target: 'b', className: 'is-revealed' } }],
      }),
      false,
    );
    assert.equal(
      hotspotGoalCompleteAfterTap({
        block: seqOnly,
        sequenceIndexAfter: 3,
        fireComplete: false,
        actions: [{ addClass: { target: 'c', className: 'is-revealed' } }],
      }),
      true,
    );
  });
});
