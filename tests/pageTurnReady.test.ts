import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StoryPage } from '../src/schema/story.ts';
import {
  createPageTurnRegister,
  isPageTurnRegisterReady,
  pageHasInstructionVo,
  pageHasStoryVo,
  satisfyPageTurnGate,
  satisfyPageTurnGateAll,
} from '../src/sync/pageTurnReady.ts';

function page(partial: Partial<StoryPage> & Pick<StoryPage, 'id'>): StoryPage {
  return {
    blocks: [],
    ...partial,
  };
}

describe('pageTurnReady register', () => {
  it('detects story and instruction VO gates', () => {
    const withStory = page({
      id: 's',
      readAloud: { audio: 'a.mp3' },
    });
    const withTextVo = page({
      id: 't',
      blocks: [
        {
          id: 'b1',
          type: 'text',
          html: '<p>Hi</p>',
          layout: {},
          readAloud: { audio: 't.mp3' },
        },
      ],
    });
    const withIx = page({
      id: 'i',
      triggers: [
        {
          when: 'afterReadAloud',
          delayMs: 0,
          readAloud: { audio: 'ix.mp3' },
          whenAutoPlay: ['page', 'book'],
        },
      ],
    });
    assert.equal(pageHasStoryVo(withStory), true);
    assert.equal(pageHasStoryVo(withTextVo), true);
    assert.equal(pageHasStoryVo(withIx), false);
    assert.equal(pageHasInstructionVo(withIx, 'page'), true);
    assert.equal(pageHasInstructionVo(withIx, 'off'), false);
  });

  it('arms story, instruction, and action gates per page', () => {
    const left = page({
      id: 'left',
      readAloud: { audio: 'story.mp3' },
      triggers: [
        {
          when: 'afterReadAloud',
          delayMs: 0,
          readAloud: { audio: 'ix.mp3' },
        },
      ],
      blocks: [
        {
          id: 'h1',
          type: 'hotspot',
          layout: {},
          onTap: [{ play: 'sfx.mp3' }],
          onComplete: [],
        },
      ],
    });
    const right = page({
      id: 'right',
      blocks: [
        {
          id: 'a1',
          type: 'area',
          layout: {},
          game: 'demo',
          requireComplete: true,
        },
      ],
    });
    const reg = createPageTurnRegister([left, right], 'page');
    assert.deepEqual([...reg.get('left')!].sort(), [
      'action',
      'instructionVo',
      'storyVo',
    ]);
    assert.deepEqual([...reg.get('right')!], ['action']);
    assert.equal(isPageTurnRegisterReady(reg), false);
  });

  it('is ready only when every visible page has cleared all gates', () => {
    const a = page({
      id: 'a',
      readAloud: { audio: 'a.mp3' },
      blocks: [
        {
          id: 'h1',
          type: 'hotspot',
          layout: {},
          onTap: [{ play: 'sfx.mp3' }],
          onComplete: [],
        },
      ],
    });
    const b = page({
      id: 'b',
      blocks: [
        {
          id: 'h2',
          type: 'hotspot',
          layout: {},
          onTap: [{ play: 'sfx.mp3' }],
          onComplete: [],
        },
      ],
    });
    const reg = createPageTurnRegister([a, b], 'page');
    satisfyPageTurnGate(reg, 'a', 'storyVo');
    satisfyPageTurnGate(reg, 'a', 'action');
    assert.equal(isPageTurnRegisterReady(reg), false);
    satisfyPageTurnGate(reg, 'b', 'action');
    assert.equal(isPageTurnRegisterReady(reg), true);
  });

  it('waiving instruction VO leaves story + action as the remaining gates', () => {
    const p = page({
      id: 'p',
      readAloud: { audio: 'story.mp3' },
      triggers: [
        {
          when: 'afterReadAloud',
          delayMs: 0,
          readAloud: { audio: 'ix.mp3' },
        },
      ],
      blocks: [
        {
          id: 'h1',
          type: 'hotspot',
          layout: {},
          onTap: [{ play: 'sfx.mp3' }],
          onComplete: [],
        },
      ],
    });
    const reg = createPageTurnRegister([p], 'page');
    satisfyPageTurnGate(reg, 'p', 'instructionVo');
    assert.deepEqual([...reg.get('p')!].sort(), ['action', 'storyVo']);
    satisfyPageTurnGateAll(reg, 'storyVo');
    assert.deepEqual([...reg.get('p')!], ['action']);
    satisfyPageTurnGate(reg, 'p', 'action');
    assert.equal(isPageTurnRegisterReady(reg), true);
  });

  it('empty register is not ready (unarmed)', () => {
    assert.equal(isPageTurnRegisterReady(new Map()), false);
  });
});
