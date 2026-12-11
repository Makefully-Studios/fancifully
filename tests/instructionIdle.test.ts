import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_INSTRUCTION_IDLE_MS,
  resolveInstructionIdleMs,
} from '../src/sync/instructionIdle.ts';

describe('instructionIdle', () => {
  it('defaults to the host interval', () => {
    assert.equal(DEFAULT_INSTRUCTION_IDLE_MS, 8000);
    assert.equal(resolveInstructionIdleMs({}, 8000), 8000);
    assert.equal(resolveInstructionIdleMs({}, false), false);
  });

  it('honors per-trigger override and disable', () => {
    assert.equal(resolveInstructionIdleMs({ idleRepeatMs: 12000 }, 8000), 12000);
    assert.equal(resolveInstructionIdleMs({ idleRepeatMs: false }, 8000), false);
    assert.equal(resolveInstructionIdleMs({ idleRepeatMs: 0 }, 8000), false);
  });
});
