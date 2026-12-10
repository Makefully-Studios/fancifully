import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { strFromU8 } from 'fflate';
import { packEpub } from '../src/pack/packEpub.ts';
import { FANCI_EPUB_SIDECAR, isFancifullyEpubZip } from '../src/load/hybridEpub.ts';
import { loadEpubFromBytes, isEpubZip } from '../src/load/loadEpub.ts';
import { findStoryJsonPath, loadFanciFromZip } from '../src/load/loadFanci.ts';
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

    assert.equal(isFancifullyEpubZip(entries), true);
    assert.ok(entries.has(FANCI_EPUB_SIDECAR));

    const reimported = loadEpubFromBytes(bytes);
    assert.equal(reimported.story.pageSize.width, 640);
    assert.equal(reimported.story.pageSize.height, 480);
    assert.equal(reimported.story.pages.length, 2);
    assert.equal(reimported.story.language, 'es');
    assert.equal(reimported.story.creator, 'Ada Example');
    assert.equal(reimported.story.frontCover, true);
  });

  it('writes a hybrid sidecar that reuses Images and keeps hotspots/audio', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const mp3 = new Uint8Array([1, 2, 3, 4]);
    const story = parseStory({
      id: 'hybrid',
      title: 'Hybrid',
      pageSize: { width: 400, height: 300 },
      fonts: [{ family: 'KidFont', src: 'fonts/KidFont.woff2' }],
      assets: {
        art: { type: 'image', src: 'assets/art.png' },
        vo1: { type: 'audio', src: 'assets/vo1.mp3', channel: 'vo' },
      },
      pages: [
        {
          id: 'p1',
          background: { color: '#fff' },
          blocks: [
            {
              id: 'img',
              type: 'image',
              asset: 'art',
              layout: { x: 0, y: 0, width: 400, height: 300 },
            },
            {
              id: 'hot',
              type: 'hotspot',
              layout: { x: 10, y: 10, width: 40, height: 40 },
              onTap: [{ play: 'vo1' }],
            },
            {
              id: 'txt',
              type: 'text',
              layout: { x: 20, y: 200, width: 200, height: 40 },
              html: '<p>Hi</p>',
              readAloud: { audio: 'vo1' },
            },
          ],
        },
      ],
    });

    const blob = await packEpub(story, {
      files: {
        'assets/art.png': png,
        'assets/vo1.mp3': mp3,
        'fonts/KidFont.woff2': new Uint8Array([10, 11, 12]),
      },
    });
    const entries = unpackZip(new Uint8Array(await blob.arrayBuffer()));

    assert.equal(isEpubZip(entries), true);
    assert.equal(isFancifullyEpubZip(entries), true);
    assert.ok(entries.has('OEBPS/Images/art.png'));
    assert.ok(entries.has('OEBPS/Fonts/KidFont.woff2'));
    assert.ok(entries.has('OEBPS/fancifully/audio/vo1.mp3'));
    assert.equal(entries.has('OEBPS/fancifully/Images/art.png'), false);

    const sidecar = JSON.parse(strFromU8(entries.get(FANCI_EPUB_SIDECAR)!));
    assert.equal(sidecar.assets.art.src, '../Images/art.png');
    assert.equal(sidecar.assets.vo1.src, 'audio/vo1.mp3');
    assert.equal(sidecar.fonts[0].src, '../Fonts/KidFont.woff2');
    assert.ok(sidecar.pages[0].blocks.some((b: { type: string }) => b.type === 'hotspot'));

    assert.equal(findStoryJsonPath(entries), FANCI_EPUB_SIDECAR);
    const pack = loadFanciFromZip(entries);
    assert.equal(pack.storyDir, 'OEBPS/fancifully/');
    assert.ok(pack.story.pages[0]!.blocks.some((b) => b.type === 'hotspot'));
    assert.equal(pack.story.assets.vo1?.type, 'audio');
    assert.match(pack.story.assets.art.src, /^blob:/);
    assert.match(pack.story.assets.vo1.src, /^blob:/);
  });

  it('can pack a plain EPUB without sidecar', async () => {
    const story = parseStory({
      id: 'plain',
      pageSize: { width: 100, height: 100 },
      fonts: [],
      assets: {
        a: { type: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' },
      },
      pages: [
        {
          id: 'p1',
          background: { color: '#fff' },
          blocks: [
            {
              id: 'img',
              type: 'image',
              asset: 'a',
              layout: { x: 0, y: 0, width: 100, height: 100 },
            },
          ],
        },
      ],
    });
    const blob = await packEpub(story, {
      includeFancifully: false,
      files: { 'OEBPS/Images/a.png': new Uint8Array([137, 80, 78, 71]) },
    });
    const entries = unpackZip(new Uint8Array(await blob.arrayBuffer()));
    assert.equal(isFancifullyEpubZip(entries), false);
    assert.equal(entries.has(FANCI_EPUB_SIDECAR), false);
  });
});
