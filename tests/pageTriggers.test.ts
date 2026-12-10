import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StoryPage } from '../src/schema/story.ts';
import {
  defaultHighlightTargets,
  filterTriggersForUnmetInteraction,
  pageRequiresAction,
  resolveHighlightClassName,
  resolveHighlightTargets,
  triggerMatchesAutoPlay,
} from '../src/sync/pageTriggers.ts';

const page: StoryPage = {
  id: 'p1',
  triggers: [],
  blocks: [
    { id: 't1', type: 'text', html: '<p>Hi</p>', layout: {} },
    { id: 'h1', type: 'hotspot', layout: {}, onTap: [], onComplete: [] },
    { id: 'a1', type: 'area', layout: {}, game: 'demo', requireComplete: false },
  ],
};

describe('pageTriggers helpers', () => {
  it('matches whenAutoPlay filters', () => {
    assert.equal(triggerMatchesAutoPlay({}, 'off'), true);
    assert.equal(triggerMatchesAutoPlay({ whenAutoPlay: ['off'] }, 'off'), true);
    assert.equal(triggerMatchesAutoPlay({ whenAutoPlay: ['off'] }, 'page'), false);
    assert.equal(
      triggerMatchesAutoPlay({ whenAutoPlay: ['page', 'book'] }, 'book'),
      true,
    );
  });

  it('defaults highlight targets to hotspots and areas', () => {
    assert.deepEqual(defaultHighlightTargets(page), ['h1', 'a1']);
    assert.deepEqual(
      resolveHighlightTargets(page, {
        when: 'pageEnter',
        delayMs: 0,
        highlight: { mode: 'rect', className: 'fc-attention' },
      }),
      ['h1', 'a1'],
    );
    assert.deepEqual(
      resolveHighlightTargets(page, {
        when: 'pageEnter',
        delayMs: 0,
        highlight: {
          mode: 'rect',
          className: 'fc-attention',
          targets: ['h1'],
        },
      }),
      ['h1'],
    );
  });

  it('resolves highlight class name', () => {
    assert.equal(
      resolveHighlightClassName({
        when: 'pageEnter',
        delayMs: 0,
        highlight: { mode: 'rect', className: 'fc-attention' },
      }),
      'fc-attention',
    );
    assert.equal(
      resolveHighlightClassName({
        when: 'pageEnter',
        delayMs: 0,
        highlight: { mode: 'rect', className: 'my-pulse' },
      }),
      'my-pulse',
    );
  });

  it('accepts art highlight asset on the trigger shape', () => {
    const trigger = {
      when: 'afterReadAloud' as const,
      delayMs: 0,
      highlight: {
        mode: 'art' as const,
        asset: 'art-page-01-highlight',
        targets: ['h1'],
      },
    };
    assert.equal(trigger.highlight.mode, 'art');
    assert.equal(trigger.highlight.asset, 'art-page-01-highlight');
    assert.deepEqual(resolveHighlightTargets(page, trigger), ['h1']);
  });

  it('accepts positioned art highlight items', () => {
    const trigger = {
      when: 'pageEnter' as const,
      delayMs: 0,
      highlight: {
        mode: 'art' as const,
        items: [
          {
            asset: 'hl-a',
            layout: { x: '10%', y: '20%', width: '30%', height: '25%' },
            zIndex: 3,
          },
        ],
      },
    };
    assert.equal(trigger.highlight.items?.[0]?.asset, 'hl-a');
    assert.equal(trigger.highlight.items?.[0]?.zIndex, 3);
  });

  it('detects pages that require an action before page-turn pulse', () => {
    assert.equal(pageRequiresAction(page), true);
    assert.equal(
      pageRequiresAction({
        id: 'cover',
        triggers: [],
        blocks: [
          {
            id: 'ap',
            type: 'hotspot',
            layout: {},
            onTap: [{ toggleReadAloudAutoPlay: ['page', 'off'] }],
            onComplete: [],
          },
        ],
      }),
      false,
    );
    assert.equal(
      pageRequiresAction({
        id: 'sort',
        triggers: [],
        blocks: [
          {
            id: 'area',
            type: 'area',
            layout: {},
            game: 'drag-match',
            requireComplete: true,
          },
        ],
      }),
      true,
    );
  });

  it('filters prompts for pages already interacted with', () => {
    const items = [
      { page: { id: 'page-01' }, trigger: { when: 'afterReadAloud' as const } },
      { page: { id: 'page-02' }, trigger: { when: 'afterReadAloud' as const } },
    ];
    assert.deepEqual(
      filterTriggersForUnmetInteraction(items, new Set(['page-01'])).map(
        (x) => x.page.id,
      ),
      ['page-02'],
    );
    assert.deepEqual(
      filterTriggersForUnmetInteraction(items, new Set(['page-01', 'page-02'])),
      [],
    );
  });
});
