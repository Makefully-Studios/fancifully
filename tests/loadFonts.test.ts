import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseStory } from '../src/schema/story.ts';

describe('story font sources', () => {
  it('defaults prefer to web when stylesheet is set', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 10, height: 10 },
      fonts: [
        {
          family: 'sofia-pro',
          stylesheet: 'https://use.typekit.net/sza3zwp.css',
        },
      ],
      pages: [{ id: 'p1', blocks: [] }],
    });
    const font = story.fonts[0]!;
    assert.equal(font.prefer, undefined);
    assert.ok(font.stylesheet);
    assert.equal(font.src, undefined);
  });

  it('keeps classic embed-only fonts valid', () => {
    const story = parseStory({
      id: 't',
      pageSize: { width: 10, height: 10 },
      fonts: [{ family: 'Literata', src: 'fonts/literata.woff2', weight: 400 }],
      pages: [{ id: 'p1', blocks: [] }],
    });
    assert.equal(story.fonts[0]?.src, 'fonts/literata.woff2');
  });
});
