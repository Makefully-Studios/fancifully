import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import { zipSync, strToU8 } from 'fflate';
import { findStoryJsonPath, isFanciZip, loadFanciFromZip } from '../src/load/loadFanci.ts';
import { isEpubZip, loadEpubFromZip } from '../src/load/loadEpub.ts';
import { unpackZip } from '../src/load/zipArchive.ts';
import { FANCI_EXTENSION } from '../src/load/packageTypes.ts';

describe('package formats', () => {
  const blobUrls: string[] = [];

  before(() => {
    if (typeof URL.createObjectURL !== 'function') {
      URL.createObjectURL = () => {
        const url = `blob:test/${blobUrls.length}`;
        blobUrls.push(url);
        return url;
      };
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      URL.revokeObjectURL = () => undefined;
    }
  });

  after(() => {
    blobUrls.length = 0;
  });

  it('uses .fanci extension (not .fan)', () => {
    assert.equal(FANCI_EXTENSION, '.fanci');
  });

  it('loads a .fanci zip with story.json and rewrites asset paths', () => {
    const zipped = zipSync({
      'story.json': strToU8(
        JSON.stringify({
          id: 'pack',
          pageSize: { width: 100, height: 200 },
          assets: {
            cover: { type: 'image', src: 'images/cover.png' },
          },
          pages: [
            {
              id: 'p1',
              blocks: [{ id: 't', type: 'text', html: '<p>Hi</p>' }],
            },
          ],
        }),
      ),
      'images/cover.png': new Uint8Array([137, 80, 78, 71]),
    });

    const entries = unpackZip(zipped);
    assert.equal(isFanciZip(entries), true);
    assert.equal(isEpubZip(entries), false);
    assert.equal(findStoryJsonPath(entries), 'story.json');

    const pack = loadFanciFromZip(entries);
    assert.equal(pack.story.id, 'pack');
    assert.match(pack.story.assets.cover.src, /^blob:/);
    assert.ok(pack.blobUrls.length >= 1);
  });

  it('imports a minimal EPUB spine into a Story', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package>
          <metadata>
            <dc:title>Tiny EPUB</dc:title>
            <meta name="viewport" content="width=600, height=800"/>
          </metadata>
          <manifest>
            <item id="p1" href="page1.xhtml" media-type="application/xhtml+xml"/>
            <item id="img1" href="images/a.png" media-type="image/png"/>
          </manifest>
          <spine>
            <itemref idref="p1"/>
          </spine>
        </package>`),
      'OEBPS/page1.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><p id="w1">Hello</p><img src="images/a.png" alt=""/></body>
        </html>`),
      'OEBPS/images/a.png': new Uint8Array([137, 80, 78, 71]),
    });

    const entries = unpackZip(zipped);
    assert.equal(isEpubZip(entries), true);
    assert.equal(isFanciZip(entries), false);

    const pack = loadEpubFromZip(entries);
    assert.equal(pack.story.title, 'Tiny EPUB');
    assert.equal(pack.story.pageSize.width, 600);
    assert.equal(pack.story.pages.length, 1);
    const types = pack.story.pages[0].blocks.map((b) => b.type);
    assert.deepEqual(types, ['image', 'text']);
    const text = pack.story.pages[0].blocks.find((b) => b.type === 'text') as {
      html?: string;
    };
    assert.match(String(text.html), /Hello/);
    assert.doesNotMatch(String(text.html), /<img/i);
  });

  it('imports EPUB metadata, fonts, cover meta, and page titles', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package>
          <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>Meta Book</dc:title>
            <dc:creator>Ada Example</dc:creator>
            <dc:language>fr</dc:language>
            <meta name="cover" content="cover"/>
            <meta name="viewport" content="width=500, height=700"/>
          </metadata>
          <manifest>
            <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
            <item id="p2" href="chap.xhtml" media-type="application/xhtml+xml"/>
            <item id="font1" href="Fonts/Literata-Regular.woff2" media-type="font/woff2"/>
            <item id="img1" href="images/c.png" media-type="image/png"/>
          </manifest>
          <spine>
            <itemref idref="cover"/>
            <itemref idref="p2"/>
          </spine>
        </package>`),
      'OEBPS/cover.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><img src="images/c.png" alt=""/></body>
        </html>`),
      'OEBPS/chap.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><h1>Chapitre</h1><p>Bonjour</p></body>
        </html>`),
      'OEBPS/Fonts/Literata-Regular.woff2': new Uint8Array([1, 2, 3, 4]),
      'OEBPS/images/c.png': new Uint8Array([137, 80, 78, 71]),
    });

    const pack = loadEpubFromZip(unpackZip(zipped));
    assert.equal(pack.story.title, 'Meta Book');
    assert.equal(pack.story.creator, 'Ada Example');
    assert.equal(pack.story.language, 'fr');
    assert.equal(pack.story.frontCover, true);
    assert.equal(pack.story.pages[0]?.title, 'Cover');
    assert.equal(pack.story.pages[1]?.title, 'Chapitre');
    assert.equal(pack.story.fonts.length, 1);
    assert.equal(pack.story.fonts[0]?.family, 'Literata-Regular');
    assert.match(String(pack.story.fonts[0]?.src), /^blob:/);
  });

  it('resolves EPUB image hrefs with parent-directory segments', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package>
          <metadata>
            <dc:title>Rel EPUB</dc:title>
            <meta name="viewport" content="width=600, height=800"/>
          </metadata>
          <manifest>
            <item id="p1" href="Text/page1.xhtml" media-type="application/xhtml+xml"/>
            <item id="img1" href="Images/praybig_e.jpg" media-type="image/jpeg"/>
          </manifest>
          <spine>
            <itemref idref="p1"/>
          </spine>
        </package>`),
      'OEBPS/Text/page1.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><img src="../Images/praybig_e.jpg" alt=""/></body>
        </html>`),
      'OEBPS/Images/praybig_e.jpg': new Uint8Array([0xff, 0xd8, 0xff]),
    });

    const pack = loadEpubFromZip(unpackZip(zipped));
    assert.equal(pack.story.pages.length, 1);
    assert.equal(pack.story.pages[0].blocks[0].type, 'image');
    assert.match(String(pack.story.assets['img-0-0']?.src), /^blob:/);
  });

  it('imports every linear spine page and uses page viewport', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <opf:package xmlns:opf="http://www.idpf.org/2007/opf">
          <opf:metadata>
            <dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">Multi</dc:title>
          </opf:metadata>
          <opf:manifest>
            <opf:item id="p1" href="Text/p1.xhtml" media-type="application/xhtml+xml"/>
            <opf:item id="p2" href="Text/p2.xhtml" media-type="application/xhtml+xml"/>
            <opf:item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
          </opf:manifest>
          <opf:spine>
            <opf:itemref idref="p1"/>
            <opf:itemref idref="p2"/>
            <opf:itemref idref="nav" linear="no"/>
          </opf:spine>
        </opf:package>`),
      'OEBPS/Text/p1.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <head><meta name="viewport" content="width=900, height=1200"/></head>
          <body><p>One</p></body>
        </html>`),
      'OEBPS/Text/p2.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><p>Two</p></body>
        </html>`),
      'OEBPS/nav.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml"><body><nav>skip</nav></body></html>`),
    });

    const pack = loadEpubFromZip(unpackZip(zipped));
    assert.equal(pack.story.pages.length, 2);
    assert.equal(pack.story.pageSize.width, 900);
    assert.equal(pack.story.pageSize.height, 1200);
    assert.match(String((pack.story.pages[1].blocks[0] as { html?: string }).html), /Two/);
  });

  it('paginates reflowable EPUB chapters and marks guide cover', () => {
    const longParas = Array.from({ length: 24 }, (_, i) => {
      const words = Array.from({ length: 40 }, () => `word${i}`).join(' ');
      return `<p class="body">${words}</p>`;
    }).join('\n');

    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package>
          <metadata>
            <dc:title>Reflow Book</dc:title>
          </metadata>
          <manifest>
            <item id="cover" href="Text/cover.xhtml" media-type="application/xhtml+xml"/>
            <item id="ch1" href="Text/ch1.xhtml" media-type="application/xhtml+xml"/>
            <item id="img" href="Images/c.jpg" media-type="image/jpeg" properties="cover-image"/>
          </manifest>
          <spine>
            <itemref idref="cover"/>
            <itemref idref="ch1"/>
          </spine>
          <guide>
            <reference type="cover" title="Cover" href="Text/cover.xhtml"/>
          </guide>
        </package>`),
      'OEBPS/Text/cover.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><img src="../Images/c.jpg" alt="Cover"/></body>
        </html>`),
      'OEBPS/Text/ch1.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <body><h1>Chapter</h1>${longParas}</body>
        </html>`),
      'OEBPS/Images/c.jpg': new Uint8Array([0xff, 0xd8, 0xff]),
    });

    const pack = loadEpubFromZip(unpackZip(zipped));
    assert.equal(pack.story.frontCover, true);
    assert.equal(pack.story.pages[0]?.blocks[0]?.type, 'image');
    assert.ok(pack.story.pages.length > 2, `expected paginated pages, got ${pack.story.pages.length}`);
    assert.equal(pack.story.pageSize.width, 600);
    assert.equal(pack.story.pageSize.height, 900);
    assert.equal(pack.story.guides?.marginLeft, 48);
    assert.equal(pack.story.guides?.marginTop, 48);
    const chapterOpen = pack.story.pages[1]!;
    const titleBlock = chapterOpen.blocks.find(
      (b) => b.type === 'text' && b.style?.fontWeight === '700',
    );
    assert.ok(titleBlock, 'expected a styled title/heading text block');
    // 48px / 600 = 8%
    assert.equal(titleBlock?.layout?.x, '8%');
    assert.equal(titleBlock?.layout?.y, '5.3%'); // 48/900
    assert.equal(titleBlock?.layout?.width, '84%'); // (600-96)/600
    for (const page of pack.story.pages.slice(1)) {
      const texts = page.blocks.filter((b) => b.type === 'text') as Array<{ html?: string }>;
      assert.ok(texts.length >= 1);
      const plain = texts.map((t) => String(t.html ?? '').replace(/<[^>]+>/g, ' ')).join(' ').trim();
      assert.ok(plain.length < 5500, 'chunk should fit a page');
    }
  });

  it('skips EPUB3 nav docs and moves imprint/about after cover/title', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package>
          <metadata><dc:title>Order</dc:title></metadata>
          <manifest>
            <item id="cover" href="Text/cover.xhtml" media-type="application/xhtml+xml"/>
            <item id="title" href="Text/titlepage.xhtml" media-type="application/xhtml+xml"/>
            <item id="ch1" href="Text/ch1.xhtml" media-type="application/xhtml+xml"/>
            <item id="about" href="Text/AboutTGBC.xhtml" media-type="application/xhtml+xml"/>
            <item id="imprint" href="Text/imprint.xhtml" media-type="application/xhtml+xml"/>
            <item id="nav" href="Text/nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
            <item id="cimg" href="Images/c.jpg" media-type="image/jpeg" properties="cover-image"/>
          </manifest>
          <spine>
            <itemref idref="cover"/>
            <itemref idref="title"/>
            <itemref idref="ch1"/>
            <itemref idref="about"/>
            <itemref idref="imprint"/>
            <itemref idref="nav"/>
          </spine>
          <guide>
            <reference type="cover" title="Cover" href="Text/cover.xhtml"/>
            <reference type="title-page" title="Title" href="Text/titlepage.xhtml"/>
            <reference type="copyright-page" title="Copyright" href="Text/imprint.xhtml"/>
          </guide>
        </package>`),
      'OEBPS/Text/cover.xhtml': strToU8(
        `<html xmlns="http://www.w3.org/1999/xhtml"><body><img src="../Images/c.jpg" alt=""/></body></html>`,
      ),
      'OEBPS/Text/titlepage.xhtml': strToU8(
        `<html xmlns="http://www.w3.org/1999/xhtml"><body><img src="../Images/c.jpg" alt="Title"/></body></html>`,
      ),
      'OEBPS/Text/ch1.xhtml': strToU8(
        `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Chapter one body</p></body></html>`,
      ),
      'OEBPS/Text/AboutTGBC.xhtml': strToU8(
        `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>About the publisher</p></body></html>`,
      ),
      'OEBPS/Text/imprint.xhtml': strToU8(
        `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Copyright imprint</p></body></html>`,
      ),
      'OEBPS/Text/nav.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
          <body><nav epub:type="toc"><h1>Table of Contents</h1><ol><li><a href="ch1.xhtml">One</a></li></ol></nav></body>
        </html>`),
      'OEBPS/Images/c.jpg': new Uint8Array([0xff, 0xd8, 0xff]),
    });

    const pack = loadEpubFromZip(unpackZip(zipped));
    const plains = pack.story.pages.map((page) =>
      page.blocks
        .filter((b) => b.type === 'text')
        .map((b) => String((b as { html?: string }).html ?? '').replace(/<[^>]+>/g, ' '))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    );
    assert.equal(
      plains.some((t) => /Table of Contents/i.test(t)),
      false,
      'nav document should not become a story page',
    );
    const aboutIdx = plains.findIndex((t) => /About the publisher/i.test(t));
    const imprintIdx = plains.findIndex((t) => /Copyright imprint/i.test(t));
    const chapterIdx = plains.findIndex((t) => /Chapter one body/i.test(t));
    assert.ok(aboutIdx >= 0 && imprintIdx >= 0 && chapterIdx >= 0);
    assert.ok(aboutIdx < chapterIdx, 'about should move before chapter body');
    assert.ok(imprintIdx < chapterIdx, 'imprint should move before chapter body');
  });

  it('imports FXL viewport into story.pageSize and positioned image layout', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8(`<?xml version="1.0"?>
        <container>
          <rootfiles>
            <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
          </rootfiles>
        </container>`),
      'OEBPS/content.opf': strToU8(`<?xml version="1.0"?>
        <package xmlns="http://www.idpf.org/2007/opf" prefix="rendition: http://www.idpf.org/vocab/rendition/#">
          <metadata>
            <dc:title xmlns:dc="http://purl.org/dc/elements/1.1/">FXL</dc:title>
            <meta property="rendition:layout">pre-paginated</meta>
          </metadata>
          <manifest>
            <item id="p1" href="Text/p1.xhtml" media-type="application/xhtml+xml"/>
            <item id="img" href="Images/a.png" media-type="image/png"/>
          </manifest>
          <spine>
            <itemref idref="p1"/>
          </spine>
        </package>`),
      'OEBPS/Text/p1.xhtml': strToU8(`<?xml version="1.0"?>
        <html xmlns="http://www.w3.org/1999/xhtml">
          <head><meta name="viewport" content="width=1200, height=800"/></head>
          <body>
            <img src="../Images/a.png" alt="" style="position:absolute;left:100px;top:50px;width:400px;height:300px;"/>
            <div style="position:absolute;left:100px;top:400px;width:500px;height:200px;"><p>Hello FXL</p></div>
          </body>
        </html>`),
      'OEBPS/Images/a.png': new Uint8Array([137, 80, 78, 71]),
    });

    const pack = loadEpubFromZip(unpackZip(zipped));
    assert.equal(pack.story.pageSize.width, 1200);
    assert.equal(pack.story.pageSize.height, 800);
    const image = pack.story.pages[0]?.blocks.find((b) => b.type === 'image');
    assert.ok(image);
    assert.match(String(image?.layout?.x), /8(\.3)?%/); // 100/1200
    const text = pack.story.pages[0]?.blocks.find((b) => b.type === 'text') as
      | { html?: string }
      | undefined;
    assert.match(String(text?.html), /Hello FXL/);
  });
});

