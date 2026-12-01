import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { strFromU8 } from 'fflate';
import { packEpub } from '../src/pack/packEpub.ts';
import { loadEpubFromBytes } from '../src/load/loadEpub.ts';
import { unpackZip } from '../src/load/zipArchive.ts';
import { parseStory } from '../src/schema/story.ts';

describe('packEpub', () => {
  it('writes a pre-paginated FXL package and drops hotspots', async () => {
    const story = parseStory({
      id: 'demo',
      title: 'Demo Book',
      language: 'es',
      creator: 'Ada Example',
      pageSize: { width: 640, height: 480 },
      frontCover: true,
      fonts: [],
      assets: {
        hero: { type: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' },
      },
      pages: [
        {
          id: 'page-1',
          title: 'Cover',
          background: { color: '#fff' },
          blocks: [
            {
              id: 'img',
              type: 'image',
              asset: 'hero',
              layout: { x: '0%', y: '0%', width: '100%', height: '100%', fit: 'contain' },
            },
            {
              id: 'hot',
              type: 'hotspot',
              layout: { x: '10%', y: '10%', width: '20%', height: '20%' },
              onTap: [{ play: 'x' }],
            },
          ],
        },
        {
          id: 'page-2',
          title: 'Chapter One',
          background: { color: '#eee' },
          blocks: [
            {
              id: 't1',
              type: 'text',
              layout: { x: '10%', y: '10%', width: '80%', height: '40%' },
              html: '<p>Hello export</p>',
              style: { fontSize: '24px', fontWeight: '700' },
            },
          ],
        },
      ],
    });

    const blob = await packEpub(story, {
      files: {
        'OEBPS/Images/hero.png': new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      },
    });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const entries = unpackZip(bytes);
    const opf = strFromU8(entries.get('OEBPS/content.opf')!);
    assert.match(opf, /rendition:layout/);
    assert.match(opf, /pre-paginated/);
    assert.match(opf, /width=640, height=480/);
    assert.match(opf, /idref="page-1"/);
    assert.match(opf, /idref="page-2"/);
    assert.match(opf, /<dc:language>es<\/dc:language>/);
    assert.match(opf, /<dc:creator>Ada Example<\/dc:creator>/);
    assert.match(opf, /meta name="cover" content="cover-image"/);
    assert.match(opf, /properties="cover-image"/);

    const nav = strFromU8(entries.get('OEBPS/nav.xhtml')!);
    assert.match(nav, /lang="es"/);
    assert.match(nav, />Cover</);
    assert.match(nav, />Chapter One</);

    const page2 = strFromU8(entries.get('OEBPS/Text/page-2.xhtml')!);
    assert.match(page2, /Hello export/);
    assert.match(page2, /font-weight:700/);
    assert.match(page2, /lang="es"/);
    assert.doesNotMatch(page2, /hotspot/i);

    const page1 = strFromU8(entries.get('OEBPS/Text/page-1.xhtml')!);
    assert.doesNotMatch(page1, /hotspot|onTap/i);

    const reimported = loadEpubFromBytes(bytes);
    assert.equal(reimported.story.pageSize.width, 640);
    assert.equal(reimported.story.pageSize.height, 480);
    assert.equal(reimported.story.pages.length, 2);
    assert.equal(reimported.story.language, 'es');
    assert.equal(reimported.story.creator, 'Ada Example');
    assert.equal(reimported.story.frontCover, true);
  });
});
