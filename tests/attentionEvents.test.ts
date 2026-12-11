import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  activeEventIds,
  eventCueLabel,
  eventGateIds,
} from '../src/sync/attentionEvents.js';

describe('attentionEvents', () => {
  it('prefers cue text over id for labels', () => {
    assert.equal(eventCueLabel({ id: '1', start: 0, end: 1, text: 'slot-big' }), 'slot-big');
    assert.equal(eventCueLabel({ id: 'slot-small', start: 0, end: 1 }), 'slot-small');
  });

  it('collects gate ids and active ids by time', () => {
    const cues = [
      { id: '1', start: 5.5, end: 6.7, text: 'slot-big' },
      { id: '2', start: 6.7, end: 8, text: 'slot-small' },
    ];
    assert.deepEqual([...eventGateIds(cues)].sort(), ['slot-big', 'slot-small']);
    assert.deepEqual(activeEventIds(cues, 5.0), []);
    assert.deepEqual(activeEventIds(cues, 5.6), ['slot-big']);
    assert.deepEqual(activeEventIds(cues, 6.7), ['slot-small']);
    assert.deepEqual(activeEventIds(cues, 8), []);
  });
});
