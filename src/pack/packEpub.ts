import { strToU8, zipSync } from 'fflate';
import { boxToPixels } from '../layout/layoutUnits.js';
import { FANCI_EPUB_SIDECAR } from '../load/hybridEpub.js';
import { resolveUrl } from '../load/resolveUrl.js';
import type { Story, StoryBlock, StoryPage } from '../schema/story.js';

export type PackEpubOptions = {
  /** Already-fetched files keyed by zip path (POSIX). */
  files?: Record<string, Uint8Array>;
  /** Base URL for resolving relative asset `src` values. */
  baseUrl?: string;
  /** Override `story.language` for `dc:language` / xhtml lang. */
  language?: string;
  /** Override `story.creator` for `dc:creator`. */
  creator?: string;
  /** Override package identifier (`dc:identifier`). */
  identifier?: string;
  /**
   * Embed `OEBPS/fancifully/story.json` (+ non-image assets) for full-fidelity
   * reopen in Fancifully. Images/fonts stay shared under OEBPS/Images|Fonts.
   * Default true.
   */
  includeFancifully?: boolean;
};

function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function extensionFromUrl(url: string, fallback: string): string {
  try {
    const path = new URL(url, 'http://local/').pathname;
    const ext = path.split('.').pop()?.toLowerCase();
    if (ext && /^[a-z0-9]{1,8}$/.test(ext)) return ext;
  } catch {
    // ignore
  }
  return fallback;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch asset ${url}: ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'book'
  );
}

function plainTextFromHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Nav / TOC label for a page: explicit title, cover labels, first text snippet, or Page N. */
export function epubNavLabel(story: Story, page: StoryPage, index: number): string {
  if (page.title?.trim()) return page.title.trim().slice(0, 80);
  if (story.frontCover && index === 0) return 'Cover';
  if (story.backCover && index === story.pages.length - 1) return 'Back Cover';
  for (const block of page.blocks) {
    if (block.type !== 'text' || !block.html) continue;
    const text = plainTextFromHtml(block.html);
    if (text) return text.slice(0, 80);
  }
  return `Page ${index + 1}`;
}

/**
 * Pack a Fanci story as a fixed-layout (pre-paginated) EPUB.
 * XHTML spine exports text and images only (hotspots/games dropped for other readers).
 * By default also writes `OEBPS/fancifully/story.json` so Fancifully can reopen full fidelity,
 * sharing Images/Fonts without duplicating those bytes.
 */
export async function packEpub(story: Story, options: PackEpubOptions = {}): Promise<Blob> {
  const baseUrl = options.baseUrl ?? '';
  const includeFancifully = options.includeFancifully !== false;
  const pageW = story.pageSize.width;
  const pageH = story.pageSize.height;
  const title = story.title || story.id || 'Fancifully Story';
  const language = (options.language || story.language || 'en').trim() || 'en';
  const creator = (options.creator || story.creator || '').trim();
  const bookId =
    (options.identifier || '').trim() ||
    (story.id.startsWith('urn:') ? story.id : `urn:uuid:fanci-${slugify(story.id || 'story')}`);

  const provided = options.files ?? {};
  const files: Record<string, Uint8Array | [Uint8Array, { level: number }]> = {
    ...Object.fromEntries(Object.entries(provided).map(([k, v]) => [normalizeZipPath(k), v])),
  };

  const assetHref = new Map<string, string>();
  const imageExtById = new Map<string, string>();
  const fontRelByFamily = new Map<string, string>();

  for (const [id, asset] of Object.entries(story.assets)) {
    if (asset.type !== 'image') continue;
    const src = asset.src;
    const ext = extensionFromUrl(src, 'png');
    const zipPath = normalizeZipPath(`OEBPS/Images/${id}.${ext}`);
    if (!files[zipPath]) {
      files[zipPath] = await readAssetBytes(src, baseUrl, provided);
    }
    assetHref.set(id, `Images/${id}.${ext}`);
    imageExtById.set(id, ext);
  }

  for (const font of story.fonts) {
    const src = font.src;
    if (!src) continue;
    const ext = extensionFromUrl(src, 'woff2');
    const safe = font.family.replace(/\s+/g, '-');
    const zipPath = normalizeZipPath(`OEBPS/Fonts/${safe}.${ext}`);
    if (!files[zipPath]) {
      files[zipPath] = await readAssetBytes(src, baseUrl, provided);
    }
    fontRelByFamily.set(font.family, `../Fonts/${safe}.${ext}`);
  }

  const pageItems: Array<{ id: string; href: string; label: string }> = [];
  const manifestItems: string[] = [];
  const spineItems: string[] = [];

  story.pages.forEach((page, index) => {
    const id = `page-${index + 1}`;
    const href = `Text/${id}.xhtml`;
    const label = epubNavLabel(story, page, index);
    pageItems.push({ id, href, label });
    files[`OEBPS/${href}`] = strToU8(renderPageXhtml(page, story, assetHref, language, label));
    manifestItems.push(
      `<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`,
    );
    spineItems.push(`<itemref idref="${id}"/>`);
  });

  let coverMeta = '';
  let coverGuide = '';
  if (story.frontCover && story.pages[0]) {
    const coverImage = story.pages[0].blocks.find((b) => b.type === 'image');
    if (coverImage && coverImage.type === 'image' && assetHref.has(coverImage.asset)) {
      const href = assetHref.get(coverImage.asset)!;
      manifestItems.push(
        `<item id="cover-image" href="${href}" media-type="${mimeFromHref(href)}" properties="cover-image"/>`,
      );
      coverMeta = `<meta name="cover" content="cover-image"/>`;
    }
    coverGuide = `<reference type="cover" title="Cover" href="${pageItems[0]!.href}"/>`;
  }

  const fontFaceCss = story.fonts
    .filter((font) => Boolean(font.src))
    .map((font) => {
      const src = font.src!;
      const ext = extensionFromUrl(src, 'woff2');
      const safe = font.family.replace(/\s+/g, '-');
      const format =
        ext === 'woff' ? 'woff' : ext === 'ttf' ? 'truetype' : ext === 'otf' ? 'opentype' : 'woff2';
      return `@font-face{font-family:${JSON.stringify(font.family)};src:url("../Fonts/${safe}.${ext}") format("${format}");font-weight:${font.weight ?? 'normal'};font-style:${font.style ?? 'normal'};}`;
    })
    .join('');

  files['OEBPS/Styles/fanci.css'] = strToU8(
    `${fontFaceCss}
html,body{margin:0;padding:0;width:${pageW}px;height:${pageH}px;overflow:hidden;}
.page{position:relative;width:${pageW}px;height:${pageH}px;overflow:hidden;}
.block{position:absolute;box-sizing:border-box;}
.block-text{overflow:hidden;line-height:1.35;}
.block-text p{margin:0;}
.block-image img{display:block;width:100%;height:100%;object-fit:contain;}
`,
  );
  manifestItems.push(`<item id="css" href="Styles/fanci.css" media-type="text/css"/>`);

  files['OEBPS/nav.xhtml'] = strToU8(`<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(language)}">
<head><title>Navigation</title></head>
<body>
<nav epub:type="toc" id="toc"><h1>Contents</h1>
<ol>
${pageItems.map((p) => `<li><a href="${p.href}">${escapeXml(p.label)}</a></li>`).join('\n')}
</ol>
</nav>
</body>
</html>`);
  manifestItems.push(
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
  );

  const creatorXml = creator
    ? `\n    <dc:creator>${escapeXml(creator)}</dc:creator>`
    : '';

  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package version="3.0" unique-identifier="BookId" xmlns="http://www.idpf.org/2007/opf" prefix="rendition: http://www.idpf.org/vocab/rendition/#">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${escapeXml(bookId)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>${creatorXml}
    <dc:language>${escapeXml(language)}</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:orientation">auto</meta>
    <meta property="rendition:spread">auto</meta>
    <meta name="viewport" content="width=${pageW}, height=${pageH}"/>
    ${coverMeta}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine>
    ${spineItems.join('\n    ')}
  </spine>
  ${coverGuide ? `<guide>\n    ${coverGuide}\n  </guide>` : ''}
</package>`);

  files['META-INF/container.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`);

  if (includeFancifully) {
    await writeFancifullySidecar(story, {
      files,
      provided,
      baseUrl,
      imageExtById,
      fontRelByFamily,
    });
  }

  // EPUB requires uncompressed mimetype as first entry when possible.
  const zipped = zipSync(
    {
      mimetype: [strToU8('application/epub+zip'), { level: 0 }],
      ...files,
    },
    { level: 6 },
  );
  return new Blob([zipped], { type: 'application/epub+zip' });
}

function fileBytes(
  value: Uint8Array | [Uint8Array, { level: number }],
): Uint8Array {
  return Array.isArray(value) ? value[0] : value;
}

async function readAssetBytes(
  src: string,
  baseUrl: string,
  provided: Record<string, Uint8Array>,
): Promise<Uint8Array> {
  const key = normalizeZipPath(src);
  if (provided[key]) return provided[key]!;
  // Hosts sometimes key extraFiles without normalize
  for (const [path, bytes] of Object.entries(provided)) {
    if (normalizeZipPath(path) === key) return bytes;
  }
  const isRemote =
    /^(?:[a-z]+:)?\/\//i.test(src) || src.startsWith('blob:') || src.startsWith('data:');
  return isRemote ? fetchBytes(src) : fetchBytes(resolveUrl(baseUrl, src));
}

async function writeFancifullySidecar(
  story: Story,
  opts: {
    files: Record<string, Uint8Array | [Uint8Array, { level: number }]>;
    provided: Record<string, Uint8Array>;
    baseUrl: string;
    imageExtById: Map<string, string>;
    fontRelByFamily: Map<string, string>;
  },
): Promise<void> {
  const { files, provided, baseUrl, imageExtById, fontRelByFamily } = opts;
  const sidecar = structuredClone(story) as Story;

  for (const [id, asset] of Object.entries(sidecar.assets)) {
    if (asset.type === 'image') {
      const ext = imageExtById.get(id) ?? extensionFromUrl(asset.src, 'png');
      asset.src = `../Images/${id}.${ext}`;
      continue;
    }
    const folder = asset.type === 'vtt' ? 'cues' : asset.type === 'audio' ? 'audio' : 'media';
    const ext =
      asset.type === 'vtt'
        ? 'vtt'
        : asset.type === 'audio'
          ? extensionFromUrl(asset.src, 'mp3')
          : extensionFromUrl(asset.src, 'bin');
    const rel = `${folder}/${id}.${ext}`;
    const zipPath = normalizeZipPath(`OEBPS/fancifully/${rel}`);
    if (!files[zipPath]) {
      files[zipPath] = await readAssetBytes(asset.src, baseUrl, provided);
    }
    asset.src = rel;
  }

  for (const font of sidecar.fonts) {
    if (!font.src) continue;
    const rel = fontRelByFamily.get(font.family);
    if (rel) font.src = rel;
  }

  files[normalizeZipPath(FANCI_EPUB_SIDECAR)] = strToU8(`${JSON.stringify(sidecar, null, 2)}\n`);
}

function mimeFromHref(href: string): string {
  const ext = href.split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  return 'image/png';
}

function renderPageXhtml(
  page: StoryPage,
  story: Story,
  assetHref: Map<string, string>,
  language: string,
  pageTitle: string,
): string {
  const { width: pageW, height: pageH } = story.pageSize;
  const bg = page.background?.color ?? '#ffffff';
  const parts: string[] = [];

  if (page.background?.asset && assetHref.has(page.background.asset)) {
    const href = assetHref.get(page.background.asset)!;
    parts.push(
      `<div class="block block-image" style="left:0;top:0;width:${pageW}px;height:${pageH}px;"><img src="../${href}" alt=""/></div>`,
    );
  }

  for (const block of page.blocks) {
    if (block.type === 'hotspot' || block.type === 'area') continue;
    if (block.type === 'image') {
      const href = assetHref.get(block.asset);
      if (!href) continue;
      const box = boxToPixels(block.layout, story.pageSize);
      const fit = block.layout?.fit ?? 'contain';
      parts.push(
        `<div class="block block-image" style="left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;"><img src="../${href}" alt="" style="object-fit:${fit};"/></div>`,
      );
      continue;
    }
    if (block.type === 'text') {
      const box = boxToPixels(block.layout, story.pageSize);
      const style = cssFromTextStyle(block);
      const html = block.html ?? '<p></p>';
      parts.push(
        `<div class="block block-text" style="left:${box.x}px;top:${box.y}px;width:${Math.max(20, box.width)}px;height:${Math.max(20, box.height)}px;${style}">${html}</div>`,
      );
    }
  }

  return `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(language)}">
<head>
  <title>${escapeXml(pageTitle)}</title>
  <meta name="viewport" content="width=${pageW}, height=${pageH}"/>
  <link rel="stylesheet" type="text/css" href="../Styles/fanci.css"/>
</head>
<body style="background:${escapeXml(bg)};">
  <div class="page">
    ${parts.join('\n    ')}
  </div>
</body>
</html>`;
}

function cssFromTextStyle(block: Extract<StoryBlock, { type: 'text' }>): string {
  const s = block.style;
  if (!s) return '';
  const parts: string[] = [];
  if (s.fontFamily) parts.push(`font-family:${s.fontFamily}`);
  if (s.fontSize) parts.push(`font-size:${s.fontSize}`);
  if (s.color) parts.push(`color:${s.color}`);
  if (s.textAlign) parts.push(`text-align:${s.textAlign}`);
  if (s.lineHeight != null) parts.push(`line-height:${s.lineHeight}`);
  if (s.fontWeight) parts.push(`font-weight:${s.fontWeight}`);
  if (s.fontStyle) parts.push(`font-style:${s.fontStyle}`);
  return parts.join(';');
}
