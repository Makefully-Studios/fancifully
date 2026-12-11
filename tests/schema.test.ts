import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseStory } from '../src/schema/story.ts';

describe('parseStory', () => {
  it('accepts a minimal valid story', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 200 },
      pages: [
        {
          id: 'p1',
          blocks: [
            {
              id: 't1',
              type: 'text',
              html: '<p>Hi</p>',
            },
          ],
        },
      ],
    });
    assert.equal(story.id, 't');
    assert.equal('layout' in story, false);
    assert.equal(story.frontCover, false);
    assert.equal(story.backCover, false);
    assert.equal(story.hardback, false);
    assert.equal(story.cueHighlightColor, undefined);
    assert.equal('flip' in story, false);
    assert.equal(story.pages[0].blocks[0].type, 'text');
  });

  it('accepts cueHighlightColor', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 200 },
      cueHighlightColor: '#BBE9F4',
      pages: [{ id: 'p1', blocks: [] }],
    });
    assert.equal(story.cueHighlightColor, '#BBE9F4');
  });

  it('strips legacy story.layout from JSON', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 200 },
      layout: { mode: 'single', singleBreakpoint: 400 },
      pages: [{ id: 'p1', blocks: [] }],
    });
    assert.equal('layout' in story, false);
    assert.equal(story.pages.length, 1);
  });

  it('strips legacy story.flip from JSON', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 200 },
      flip: { style: 'instant', speed: 100 },
      pages: [{ id: 'p1', blocks: [] }],
    });
    assert.equal('flip' in story, false);
  });

  it('rejects empty pages', () => {
    assert.throws(() =>
      parseStory({
        id: 't',
        pageSize: { width: 1, height: 1 },
        pages: [],
      }),
    );
  });

  it('accepts area blocks and richer hotspot actions', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 200 },
      pages: [
        {
          id: 'p1',
          blocks: [
            {
              id: 'h1',
              type: 'hotspot',
              requiredTaps: 3,
              sequence: {
                targets: ['heart-1', 'heart-2', 'heart-3'],
                className: 'is-revealed',
              },
              onTap: [
                { play: 'sfx' },
                { toggleClass: { target: 'img1', className: 'on' } },
                { addClass: { target: 'img1', className: 'revealed' } },
                { removeClass: { target: 'img1', className: 'hidden' } },
                { replayClass: { target: 'hearts', className: 'burst' } },
                { setAsset: { target: 'img1', asset: 'door-open' } },
              ],
              onComplete: [{ play: 'done' }],
            },
            {
              id: 'img1',
              type: 'image',
              asset: 'door-closed',
              states: { open: 'door-open', closed: 'door-closed' },
              layout: { x: '10%', y: '10%', width: '20%', height: '20%', rotation: -18 },
            },
            {
              id: 'a1',
              type: 'area',
              game: 'demo.sort',
              requireComplete: true,
              params: { difficulty: 1 },
              ariaLabel: 'Sort toys',
            },
          ],
        },
      ],
    });
    const hotspot = story.pages[0].blocks[0];
    assert.ok(hotspot && hotspot.type === 'hotspot');
    assert.equal(hotspot.requiredTaps, 3);
    assert.equal(hotspot.onTap?.length, 6);
    assert.deepEqual(hotspot.sequence?.targets, ['heart-1', 'heart-2', 'heart-3']);
    const image = story.pages[0].blocks[1];
    assert.ok(image && image.type === 'image');
    assert.deepEqual(image.states, { open: 'door-open', closed: 'door-closed' });
    assert.equal(image.layout?.rotation, -18);
    assert.equal(hotspot.onComplete?.length, 1);
    const area = story.pages[0].blocks[2];
    assert.ok(area && area.type === 'area');
    assert.equal(area.game, 'demo.sort');
    assert.equal(area.requireComplete, true);
    assert.deepEqual(area.params, { difficulty: 1 });
  });

  it('rejects unknown tap action keys', () => {
    assert.throws(() =>
      parseStory({
        id: 't',
        pageSize: { width: 1, height: 1 },
        pages: [
          {
            id: 'p1',
            blocks: [
              {
                id: 'h1',
                type: 'hotspot',
                onTap: [{ explode: true }],
              },
            ],
          },
        ],
      }),
    );
  });

  it('accepts page triggers for attention and instruction VO', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 100 },
      pages: [
        {
          id: 'p1',
          triggers: [
            {
              when: 'afterReadAloud',
              delayMs: 600,
              whenAutoPlay: ['page', 'book'],
              highlight: { mode: 'rect', targets: ['h1'] },
              readAloud: { audio: 'ix1', cues: 'ixVtt', events: 'ixEvents' },
              idleRepeatMs: 8000,
            },
            {
              when: 'pageEnter',
              delayMs: 5000,
              whenAutoPlay: ['off'],
              highlight: { mode: 'rect' },
              idleRepeatMs: false,
            },
            {
              when: 'pageEnter',
              delayMs: 0,
              highlight: {
                mode: 'art',
                items: [
                  {
                    id: 'toy-big',
                    asset: 'hl-big',
                    layout: { x: '0%', y: '0%', width: '40%', height: '30%' },
                    zIndex: 3,
                  },
                ],
              },
            },
          ],
          blocks: [
            {
              id: 'h1',
              type: 'hotspot',
              onTap: [],
            },
          ],
        },
      ],
      assets: {
        'hl-big': { type: 'image', src: 'hl-big.png' },
      },
    });
    assert.equal(story.pages[0].triggers?.length, 3);
    assert.equal(story.pages[0].triggers?.[0]?.when, 'afterReadAloud');
    assert.equal(story.pages[0].triggers?.[0]?.highlight?.className, 'fc-attention');
    assert.equal(story.pages[0].triggers?.[0]?.idleRepeatMs, 8000);
    assert.equal(story.pages[0].triggers?.[0]?.readAloud?.events, 'ixEvents');
    assert.equal(story.pages[0].triggers?.[1]?.delayMs, 5000);
    assert.equal(story.pages[0].triggers?.[1]?.idleRepeatMs, false);
    assert.equal(story.pages[0].triggers?.[2]?.highlight?.items?.[0]?.zIndex, 3);
  });

  it('accepts authorable zIndex on blocks', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 100 },
      pages: [
        {
          id: 'p1',
          blocks: [
            { id: 'img', type: 'image', asset: 'a', zIndex: 2 },
            { id: 't1', type: 'text', html: '<p>Hi</p>', zIndex: 8 },
            { id: 'h1', type: 'hotspot', zIndex: 5, onTap: [] },
            {
              id: 'a1',
              type: 'area',
              game: 'fc.drag-match',
              zIndex: 4,
            },
          ],
        },
      ],
    });
    assert.equal(story.pages[0].blocks[0]?.zIndex, 2);
    assert.equal(story.pages[0].blocks[1]?.zIndex, 8);
    assert.equal(story.pages[0].blocks[2]?.zIndex, 5);
    assert.equal(story.pages[0].blocks[3]?.zIndex, 4);
  });

  it('accepts webfont stylesheet fonts and requires a source', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 100 },
      fonts: [
        {
          family: 'sofia-pro',
          stylesheet: 'https://use.typekit.net/sza3zwp.css',
          prefer: 'web',
          weight: 400,
        },
        {
          family: 'sofia-pro',
          src: 'fonts/sofia-pro-700.woff2',
          stylesheet: 'https://use.typekit.net/sza3zwp.css',
          prefer: 'web',
          weight: 700,
        },
      ],
      pages: [{ id: 'p1', blocks: [] }],
    });
    assert.equal(story.fonts.length, 2);
    assert.equal(story.fonts[0]?.stylesheet, 'https://use.typekit.net/sza3zwp.css');
    assert.equal(story.fonts[0]?.prefer, 'web');
    assert.equal(story.fonts[1]?.src, 'fonts/sofia-pro-700.woff2');

    assert.throws(() =>
      parseStory({
        id: 't',
        pageSize: { width: 1, height: 1 },
        fonts: [{ family: 'Empty' }],
        pages: [{ id: 'p1', blocks: [] }],
      }),
    );
  });

  it('accepts text-block readAloud, voOrder, and toggleReadAloudAutoPlay', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 100, height: 100 },
      pages: [
        {
          id: 'p1',
          blocks: [
            {
              id: 't1',
              type: 'text',
              html: '<p>Hello</p>',
              readAloud: { audio: 'vo1', cues: 'vtt1' },
              voOrder: 2,
            },
            {
              id: 'h1',
              type: 'hotspot',
              className: 'autoplay-toggle',
              onTap: [{ toggleReadAloudAutoPlay: ['page', 'off'] }],
            },
          ],
        },
      ],
    });
    const text = story.pages[0].blocks[0];
    assert.ok(text && text.type === 'text');
    assert.equal(text.readAloud?.audio, 'vo1');
    assert.equal(text.voOrder, 2);
    const hotspot = story.pages[0].blocks[1];
    assert.ok(hotspot && hotspot.type === 'hotspot');
    assert.equal(hotspot.className, 'autoplay-toggle');
    assert.deepEqual(hotspot.onTap?.[0], {
      toggleReadAloudAutoPlay: ['page', 'off'],
    });
  });
});
