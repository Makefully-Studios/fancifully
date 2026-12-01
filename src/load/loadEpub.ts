import { decodeHtmlEntities } from '../layout/layoutUnits.js';
import { parseStory, type Cue, type Story, type StoryAsset, type StoryPage } from '../schema/story.js';
import {
  DEFAULT_REFLOWABLE_GUIDES,
  DEFAULT_REFLOWABLE_PAGE_SIZE,
  paginateReflowableToBlockPages,
  styleForRole,
} from './epubTextRoles.js';
import {
  createBlobUrl,
  findZipEntry,
  normalizeZipPath,
  readZipText,
  unpackZip,
  type ZipEntries,
} from './zipArchive.js';

export type EpubPackage = {
  story: Story;
  blobUrls: string[];
};

type ManifestItem = {
  id: string;
  href: string;
  mediaType: string;
  mediaOverlay?: string;
  properties?: string;
};

type PageSize = { width: number; height: number };

/**
 * Import an EPUB into a Fancifully Story.
 * Fixed-layout packages keep one spine document per page.
 * Reflowable packages paginate chapter HTML into page-sized text blocks.
 * Supports spine pages, images, audio, and a simplified Media Overlay → cue mapping.
 * Hotspots and rich Fancifully layout are not present in EPUB and are omitted.
 */
export function loadEpubFromBytes(data: ArrayBuffer | Uint8Array): EpubPackage {
  return loadEpubFromZip(unpackZip(data));
}

export function loadEpubFromZip(entries: ZipEntries): EpubPackage {
  const containerXml = readZipText(entries, 'META-INF/container.xml');
  const rootfile =
    matchAttr(containerXml, /full-path\s*=\s*"([^"]+)"/i) ||
    matchAttr(containerXml, /full-path\s*=\s*'([^']+)'/i);
  if (!rootfile) {
    throw new Error('Invalid EPUB: missing rootfile in container.xml');
  }

  const opfPath = normalizeZipPath(rootfile);
  const opfDir = opfPath.includes('/') ? opfPath.replace(/\/[^/]+$/, '/') : '';
  const opfXml = readZipText(entries, opfPath);

  const title =
    textContent(opfXml, 'dc:title') || textContent(opfXml, 'title') || 'EPUB Story';
  const language = textContent(opfXml, 'dc:language') || undefined;
  const creator = textContent(opfXml, 'dc:creator') || undefined;
  const opfPageSize = parseViewport(opfXml);
  const fixedLayout = isFixedLayoutPackage(opfXml, opfPageSize);

  const manifest = parseManifest(opfXml, opfDir);
  const guideHrefs = parseGuideHrefs(opfXml, opfDir);
  const coverHref = resolveCoverDocumentHref(opfXml, opfDir, manifest, guideHrefs);
  const spineIds = reorderSpineForStorybook(parseSpine(opfXml), manifest, coverHref, guideHrefs);

  const blobUrls: string[] = [];
  const hrefToUrl = new Map<string, string>();

  const materialize = (href: string): string => {
    const path = normalizeZipPath(href);
    if (hrefToUrl.has(path)) return hrefToUrl.get(path)!;
    const data = findZipEntry(entries, path);
    if (!data) {
      throw new Error(`EPUB missing file: ${path}`);
    }
    const url = createBlobUrl(data, path);
    blobUrls.push(url);
    hrefToUrl.set(path, url);
    return url;
  };

  const tryMaterialize = (href: string): string | null => {
    try {
      return materialize(href);
    } catch {
      return null;
    }
  };

  const assets: Record<string, StoryAsset> = {};
  const fonts: Story['fonts'] = [];
  const pages: StoryPage[] = [];
  // Reflowable books get a 2:3 reading frame; FXL overrides via viewport.
  let storyPageSize: PageSize = opfPageSize ?? { ...DEFAULT_REFLOWABLE_PAGE_SIZE };
  let pageSizeFromViewport = Boolean(opfPageSize);
  let pageCounter = 0;
  let markedFrontCover = false;

  for (const item of manifest.values()) {
    if (!isFontManifestItem(item)) continue;
    const url = tryMaterialize(item.href);
    if (!url) continue;
    const base = item.href.split('/').pop() || item.id;
    const family = base.replace(/\.[^.]+$/, '') || item.id;
    fonts.push({
      family,
      src: url,
      weight: /bold|black|heavy/i.test(base) ? '700' : undefined,
      style: /italic|oblique/i.test(base) ? 'italic' : undefined,
    });
  }

  spineIds.forEach((id, index) => {
    const item = manifest.get(id);
    if (!item) return;
    if (!/html|xml/i.test(item.mediaType) && !item.href.match(/\.x?html?$/i)) return;

    const pagePath = item.href;
    const pageHtml = readZipText(entries, pagePath);
    const pageDir = pagePath.includes('/') ? pagePath.replace(/\/[^/]+$/, '/') : '';
    const pageViewport = parseViewport(pageHtml);
    if (pageViewport && !pageSizeFromViewport) {
      storyPageSize = pageViewport;
      pageSizeFromViewport = true;
    }
    const pageFixed = fixedLayout || Boolean(pageViewport);

    const bodyHtml = extractBody(pageHtml);
    const { html: rewrittenHtml, imageHrefs } = rewriteHtmlResources(
      bodyHtml,
      pageDir,
      (abs) => tryMaterialize(abs) ?? abs,
    );

    const plainLen = plainTextLength(rewrittenHtml);
    // Reflowable cover/title plates: image with little/no caption → one image page.
    // Fixed-layout pages keep image blocks + any caption text together.
    const imageOnly = !pageFixed && imageHrefs.length > 0 && plainLen < 48;
    const promoteImages = pageFixed || imageOnly;

    const buildImageBlocks = (
      pageId: string,
      opts?: { positionedHtml?: string },
    ): StoryPage['blocks'] => {
      const blocks: StoryPage['blocks'] = [];
      const promoted = new Set<string>();
      const positioned = opts?.positionedHtml
        ? parsePositionedImages(opts.positionedHtml, storyPageSize)
        : [];

      imageHrefs.forEach((href, imageIndex) => {
        if (promoted.has(href)) return;
        const src = tryMaterialize(href);
        if (!src) return;
        promoted.add(href);
        const assetId = `img-${index}-${imageIndex}`;
        assets[assetId] = { type: 'image', src };
        // Prefer document order after rewrite (blob srcs); fall back to full-page.
        const layout = positioned[imageIndex]?.layout ?? {
          x: '0%',
          y: '0%',
          width: '100%',
          height: '100%',
          fit: 'contain' as const,
        };
        blocks.push({
          id: `${pageId}-image-${imageIndex}`,
          type: 'image',
          asset: assetId,
          layout,
        });
      });
      return blocks;
    };

    let readAloud: StoryPage['readAloud'];
    if (item.mediaOverlay) {
      const overlayItem = manifest.get(item.mediaOverlay);
      if (overlayItem) {
        const overlay = parseMediaOverlay(
          readZipText(entries, overlayItem.href),
          overlayItem.href,
        );
        if (overlay.audioHref) {
          const audioId = `vo-${index}`;
          const audioPath = normalizeZipPath(
            overlay.audioHref.includes('/') || overlay.audioHref.startsWith('.')
              ? resolveAgainst(overlayItem.href, overlay.audioHref)
              : `${opfDir}${overlay.audioHref}`,
          );
          const audioSrc = tryMaterialize(audioPath);
          if (audioSrc) {
            assets[audioId] = { type: 'audio', src: audioSrc, channel: 'vo' };
            readAloud = overlay.cues.length
              ? { audio: audioId, cues: overlay.cues }
              : { audio: audioId };
          }
        }
      }
    }

    const isCoverDoc =
      (coverHref != null && pagePath === coverHref) ||
      /\bcover-image\b/i.test(item.properties ?? '') ||
      (/cover/i.test(item.id) && imageOnly);

    if (promoteImages && imageOnly) {
      pageCounter += 1;
      const pageId = `page-${pageCounter}`;
      const blocks = buildImageBlocks(pageId);
      if (blocks.length === 0) {
        blocks.push({
          id: `${pageId}-text`,
          type: 'text',
          layout: { x: '5%', y: '5%', width: '90%', height: '90%' },
          html: '<p></p>',
        });
      }
      pages.push({
        id: pageId,
        background: { color: '#ffffff' },
        readAloud: pages.length === 0 ? readAloud : undefined,
        triggers: [],
        blocks,
      });
      if (isCoverDoc && pages.length === 1) markedFrontCover = true;
      return;
    }

    const textHtml = promoteImages
      ? stripImages(rewrittenHtml, new Set(imageHrefs))
      : rewrittenHtml;

    const imageBlocksForFixed =
      promoteImages && !imageOnly
        ? buildImageBlocks(`page-${pageCounter + 1}`, {
            positionedHtml: pageFixed ? rewrittenHtml : undefined,
          })
        : [];

    if (!pageFixed && hasVisibleText(textHtml)) {
      const blockPages = paginateReflowableToBlockPages(
        textHtml,
        storyPageSize,
        DEFAULT_REFLOWABLE_GUIDES,
      );
      blockPages.forEach((blocks, chunkIndex) => {
        pageCounter += 1;
        const pageId = `page-${pageCounter}`;
        const numbered = blocks.map((block, i) =>
          block.type === 'text'
            ? { ...block, id: `${pageId}-text-${i}` }
            : { ...block, id: `${pageId}-block-${i}` },
        );
        pages.push({
          id: pageId,
          background: { color: '#ffffff' },
          readAloud: chunkIndex === 0 ? readAloud : undefined,
          triggers: [],
          blocks: numbered,
        });
      });
      if (isCoverDoc && pages.length === 1) markedFrontCover = true;
      return;
    }

    pageCounter += 1;
    const pageId = `page-${pageCounter}`;
    const blocks: StoryPage['blocks'] = [...imageBlocksForFixed];
    if (hasVisibleText(textHtml)) {
      const positionedText = pageFixed
        ? parsePositionedText(textHtml, storyPageSize, pageId)
        : null;
      if (positionedText?.length) {
        blocks.push(...positionedText);
      } else {
        blocks.push({
          id: `${pageId}-text`,
          type: 'text',
          layout: marginPercentBox(storyPageSize, DEFAULT_REFLOWABLE_GUIDES),
          html: textHtml,
          style: styleForRole('body', storyPageSize),
        });
      }
    }
    if (blocks.length === 0) {
      blocks.push({
        id: `${pageId}-text`,
        type: 'text',
        layout: marginPercentBox(storyPageSize, DEFAULT_REFLOWABLE_GUIDES),
        html: textHtml || '<p></p>',
        style: styleForRole('body', storyPageSize),
      });
    }
    const pageTitle = isCoverDoc
      ? 'Cover'
      : firstHeadingText(rewrittenHtml) || undefined;

    pages.push({
      id: pageId,
      title: pageTitle,
      background: { color: '#ffffff' },
      readAloud,
      triggers: [],
      blocks,
    });
    if (isCoverDoc && pages.length === 1) markedFrontCover = true;
  });

  if (pages.length === 0) {
    throw new Error('Invalid EPUB: no spine HTML documents found');
  }

  if (!markedFrontCover && pages.length > 1) {
    const first = pages[0]!;
    const onlyImages =
      first.blocks.length > 0 && first.blocks.every((block) => block.type === 'image');
    if (onlyImages) {
      markedFrontCover = true;
      if (!first.title) first.title = 'Cover';
    }
  }

  const story = parseStory({
    id: `epub-${slugify(title)}`,
    title,
    language,
    creator,
    pageSize: storyPageSize,
    frontCover: markedFrontCover || undefined,
    // Keep editor margin rulers aligned with reflow text-box insets.
    guides: { ...DEFAULT_REFLOWABLE_GUIDES },
    fonts,
    assets,
    pages,
  });

  return { story, blobUrls };
}

export function isEpubZip(entries: ZipEntries): boolean {
  return Boolean(findZipEntry(entries, 'META-INF/container.xml'));
}

function marginPercentBox(
  pageSize: PageSize,
  margins: typeof DEFAULT_REFLOWABLE_GUIDES,
): { x: string; y: string; width: string; height: string } {
  const x = (margins.marginLeft / pageSize.width) * 100;
  const y = (margins.marginTop / pageSize.height) * 100;
  const width =
    ((pageSize.width - margins.marginLeft - margins.marginRight) / pageSize.width) * 100;
  const height =
    ((pageSize.height - margins.marginTop - margins.marginBottom) / pageSize.height) * 100;
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    x: `${r(x)}%`,
    y: `${r(y)}%`,
    width: `${r(width)}%`,
    height: `${r(Math.max(height, 2.2))}%`,
  };
}

type PosLayout = {
  x: string;
  y: string;
  width: string;
  height: string;
  fit?: 'contain' | 'cover' | 'fill' | 'none';
};

/** Parse absolute CSS position from inline style into % layout against pageSize. */
function layoutFromInlineStyle(
  styleAttr: string | null,
  pageSize: PageSize,
): PosLayout | null {
  if (!styleAttr) return null;
  const left = cssLengthPx(styleAttr, 'left');
  const top = cssLengthPx(styleAttr, 'top');
  const width = cssLengthPx(styleAttr, 'width');
  const height = cssLengthPx(styleAttr, 'height');
  if (left == null && top == null && width == null && height == null) return null;
  const x = left ?? 0;
  const y = top ?? 0;
  const w = width ?? pageSize.width;
  const h = height ?? pageSize.height;
  return {
    x: pct(x, pageSize.width),
    y: pct(y, pageSize.height),
    width: pct(w, pageSize.width),
    height: pct(h, pageSize.height),
    fit: 'contain',
  };
}

function cssLengthPx(styleAttr: string, prop: string): number | null {
  const re = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([-\\d.]+)px`, 'i');
  const m = styleAttr.match(re);
  return m ? Number(m[1]) : null;
}

function pct(px: number, axis: number): string {
  if (!(axis > 0)) return '0%';
  return `${Math.round((px / axis) * 1000) / 10}%`;
}

function parsePositionedImages(
  html: string,
  pageSize: PageSize,
): Array<{ href: string; layout: PosLayout }> {
  const out: Array<{ href: string; layout: PosLayout }> = [];
  const imgRe = /<img\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = imgRe.exec(html))) {
    const attrs = match[1] ?? '';
    const src =
      matchAttr(attrs, /\bsrc\s*=\s*"([^"]+)"/i) || matchAttr(attrs, /\bsrc\s*=\s*'([^']+)'/i);
    if (!src) continue;
    const style =
      matchAttr(attrs, /\bstyle\s*=\s*"([^"]*)"/i) || matchAttr(attrs, /\bstyle\s*=\s*'([^']*)'/i);
    const layout = layoutFromInlineStyle(style, pageSize) ?? {
      x: '0%',
      y: '0%',
      width: '100%',
      height: '100%',
      fit: 'contain' as const,
    };
    out.push({ href: src, layout });
  }
  return out;
}

function parsePositionedText(
  html: string,
  pageSize: PageSize,
  pageId: string,
): StoryPage['blocks'] | null {
  const candidates: StoryPage['blocks'] = [];
  const re =
    /<(div|p|span|section|article|h[1-6])\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = re.exec(html))) {
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';
    const style =
      matchAttr(attrs, /\bstyle\s*=\s*"([^"]*)"/i) || matchAttr(attrs, /\bstyle\s*=\s*'([^']*)'/i);
    if (!style || !/position\s*:\s*absolute/i.test(style)) continue;
    const layout = layoutFromInlineStyle(style, pageSize);
    if (!layout) continue;
    if (!hasVisibleText(inner)) continue;
    candidates.push({
      id: `${pageId}-text-${i}`,
      type: 'text',
      layout,
      html: inner.trim(),
      style: styleForRole('body', pageSize),
    });
    i += 1;
  }
  return candidates.length ? candidates : null;
}

function isFixedLayoutPackage(opfXml: string, opfPageSize: PageSize | null): boolean {
  if (opfPageSize) return true;
  if (/property\s*=\s*["']rendition:layout["'][^>]*content\s*=\s*["']pre-paginated["']/i.test(opfXml)) {
    return true;
  }
  if (/content\s*=\s*["']pre-paginated["'][^>]*property\s*=\s*["']rendition:layout["']/i.test(opfXml)) {
    return true;
  }
  return false;
}

/**
 * Resolve the spine HTML document that should act as the front cover.
 * Prefers EPUB2 guide `cover`, then `meta name="cover"`, then `properties="cover-image"`
 * on an HTML item (rare), then id/href heuristics.
 */
function resolveCoverDocumentHref(
  opfXml: string,
  opfDir: string,
  manifest: Map<string, ManifestItem>,
  guideHrefs: Map<string, string>,
): string | null {
  const fromGuide = guideHrefs.get('cover');
  if (fromGuide) return fromGuide;

  const coverMetaId =
    matchAttr(opfXml, /<(?:\w+:)?meta\b[^>]*name\s*=\s*["']cover["'][^>]*content\s*=\s*["']([^"']+)["']/i) ||
    matchAttr(opfXml, /<(?:\w+:)?meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']cover["']/i);
  if (coverMetaId) {
    const item = manifest.get(coverMetaId);
    if (item && isHtmlManifestItem(item)) return item.href;
  }

  for (const item of manifest.values()) {
    if (/\bcover-image\b/i.test(item.properties ?? '') && isHtmlManifestItem(item)) {
      return item.href;
    }
  }

  for (const item of manifest.values()) {
    if (isCoverOrTitleSpineItem(item, null, guideHrefs) && /cover/i.test(`${item.id} ${item.href}`)) {
      return item.href;
    }
  }

  return null;
}

function isHtmlManifestItem(item: ManifestItem): boolean {
  return /html|xml/i.test(item.mediaType) || /\.x?html?$/i.test(item.href);
}

function isFontManifestItem(item: ManifestItem): boolean {
  if (/font|woff|opentype|truetype|otf|ttf/i.test(item.mediaType)) return true;
  return /\.(woff2?|ttf|otf)$/i.test(item.href);
}

function firstHeadingText(html: string): string | null {
  const match = html.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]\s*>/i);
  if (!match) return null;
  const text = decodeHtmlEntities(match[1]!.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, 80) : null;
}

/** EPUB guide references keyed by lowercase type (cover, title-page, copyright-page, …). */
function parseGuideHrefs(opfXml: string, opfDir: string): Map<string, string> {
  const map = new Map<string, string>();
  const guide = opfXml.match(/<(?:\w+:)?guide\b[^>]*>([\s\S]*?)<\/(?:\w+:)?guide>/i);
  if (!guide) return map;
  const refRe = /<(?:\w+:)?reference\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = refRe.exec(guide[1]!))) {
    const tag = match[1] ?? '';
    const type =
      matchAttr(tag, /\btype\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\btype\s*=\s*'([^']+)'/i);
    const href =
      matchAttr(tag, /\bhref\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\bhref\s*=\s*'([^']+)'/i);
    if (!type || !href) continue;
    map.set(type.toLowerCase(), normalizeZipPath(`${opfDir}${href}`));
  }
  return map;
}

/**
 * Drop EPUB3 navigation documents (reading-system TOC, not story pages) and
 * pull imprint/about/copyright front matter up behind cover/title when the
 * publisher parked them at the end of the spine.
 */
function reorderSpineForStorybook(
  spineIds: string[],
  manifest: Map<string, ManifestItem>,
  coverHref: string | null,
  guideHrefs: Map<string, string>,
): string[] {
  const head: string[] = [];
  const front: string[] = [];
  const body: string[] = [];

  for (const id of spineIds) {
    const item = manifest.get(id);
    if (!item) continue;
    if (isEpubNavDocument(item)) continue;

    if (isCoverOrTitleSpineItem(item, coverHref, guideHrefs)) {
      head.push(id);
    } else if (isFrontMatterSpineItem(item, guideHrefs)) {
      front.push(id);
    } else {
      body.push(id);
    }
  }

  return [...head, ...front, ...body];
}

function isEpubNavDocument(item: ManifestItem): boolean {
  return /\bnav\b/i.test(item.properties ?? '');
}

function isCoverOrTitleSpineItem(
  item: ManifestItem,
  coverHref: string | null,
  guideHrefs: Map<string, string>,
): boolean {
  if (coverHref && item.href === coverHref) return true;
  if (item.href === guideHrefs.get('cover')) return true;
  if (item.href === guideHrefs.get('title-page')) return true;
  if (/^(cover|titlepage|title-page)(\.xhtml?)?$/i.test(item.id)) return true;
  if (/\/(cover|titlepage)\.x?html?$/i.test(item.href)) return true;
  return false;
}

function isFrontMatterSpineItem(
  item: ManifestItem,
  guideHrefs: Map<string, string>,
): boolean {
  if (item.href === guideHrefs.get('copyright-page')) return true;
  if (item.href === guideHrefs.get('toc')) return true;
  const key = `${item.id} ${item.href}`;
  if (/imprint|copyright|colophon|about/i.test(key)) return true;
  if (/\/(imprint|copyright|colophon|about[^/]*)\.x?html?/i.test(item.href)) return true;
  return false;
}

function parseManifest(opfXml: string, opfDir: string): Map<string, ManifestItem> {
  const map = new Map<string, ManifestItem>();
  const itemRe = /<(?:\w+:)?item\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(opfXml))) {
    const tag = match[1] ?? '';
    const id = matchAttr(tag, /\bid\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\bid\s*=\s*'([^']+)'/i);
    const href =
      matchAttr(tag, /\bhref\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\bhref\s*=\s*'([^']+)'/i);
    const mediaType =
      matchAttr(tag, /\bmedia-type\s*=\s*"([^"]+)"/i) ||
      matchAttr(tag, /\bmedia-type\s*=\s*'([^']+)'/i) ||
      '';
    const mediaOverlay =
      matchAttr(tag, /\bmedia-overlay\s*=\s*"([^"]+)"/i) ||
      matchAttr(tag, /\bmedia-overlay\s*=\s*'([^']+)'/i) ||
      undefined;
    const properties =
      matchAttr(tag, /\bproperties\s*=\s*"([^"]+)"/i) ||
      matchAttr(tag, /\bproperties\s*=\s*'([^']+)'/i) ||
      undefined;
    if (!id || !href) continue;
    map.set(id, {
      id,
      href: normalizeZipPath(`${opfDir}${href}`),
      mediaType,
      mediaOverlay,
      properties,
    });
  }
  return map;
}

function parseSpine(opfXml: string): string[] {
  const spineMatch = opfXml.match(/<(?:\w+:)?spine\b[^>]*>([\s\S]*?)<\/(?:\w+:)?spine>/i);
  if (!spineMatch) return [];
  const ids: string[] = [];
  const itemRefRe = /<(?:\w+:)?itemref\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRefRe.exec(spineMatch[1]!))) {
    const tag = match[1] ?? '';
    const idref =
      matchAttr(tag, /\bidref\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\bidref\s*=\s*'([^']+)'/i);
    const linear =
      matchAttr(tag, /\blinear\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\blinear\s*=\s*'([^']+)'/i);
    if (!idref) continue;
    if (linear && linear.toLowerCase() === 'no') continue;
    ids.push(idref);
  }
  return ids;
}

function parseViewport(xml: string): PageSize | null {
  const meta =
    xml.match(/<(?:\w+:)?meta\b[^>]*name\s*=\s*"viewport"[^>]*content\s*=\s*"([^"]+)"[^>]*>/i) ||
    xml.match(/<(?:\w+:)?meta\b[^>]*content\s*=\s*"([^"]+)"[^>]*name\s*=\s*"viewport"[^>]*>/i) ||
    xml.match(/<(?:\w+:)?meta\b[^>]*name\s*=\s*'viewport'[^>]*content\s*=\s*'([^']+)'[^>]*>/i) ||
    xml.match(/<(?:\w+:)?meta\b[^>]*content\s*=\s*'([^']+)'[^>]*name\s*=\s*'viewport'[^>]*>/i);
  if (!meta) return null;
  const content = meta[1]!;
  const w = content.match(/width\s*=\s*(\d+)/i);
  const h = content.match(/height\s*=\s*(\d+)/i);
  if (!w || !h) return null;
  return { width: Number(w[1]), height: Number(h[1]) };
}

function parseMediaOverlay(smil: string, smilPath: string): { audioHref?: string; cues: Cue[] } {
  const cues: Cue[] = [];
  let audioHref: string | undefined;

  const audioSrc = matchAttr(smil, /<audio\b[^>]*\bsrc\s*=\s*"([^"]+)"/i);
  if (audioSrc) {
    audioHref = resolveAgainst(smilPath, audioSrc);
  }

  const parRe = /<par\b[^>]*>([\s\S]*?)<\/par>/gi;
  let parMatch: RegExpExecArray | null;
  let index = 0;
  while ((parMatch = parRe.exec(smil))) {
    const block = parMatch[1]!;
    const textSrc = matchAttr(block, /<text\b[^>]*\bsrc\s*=\s*"([^"]+)"/i);
    const clipBegin = matchAttr(block, /\bclipBegin\s*=\s*"([^"]+)"/i);
    const clipEnd = matchAttr(block, /\bclipEnd\s*=\s*"([^"]+)"/i);
    const frag = textSrc?.includes('#') ? textSrc.split('#')[1] : `cue-${index}`;
    if (clipBegin == null || clipEnd == null) continue;
    cues.push({
      id: frag || `cue-${index}`,
      start: parseSmilTime(clipBegin),
      end: parseSmilTime(clipEnd),
    });
    index += 1;
  }

  return { audioHref, cues };
}

function parseSmilTime(value: string): number {
  const cleaned = value.replace(/^npt=/i, '').trim();
  if (/^\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  const parts = cleaned.split(':').map(Number);
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  return 0;
}

function extractBody(xhtml: string): string {
  const body = xhtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return body ? body[1]!.trim() : xhtml;
}

function rewriteHtmlResources(
  html: string,
  pageDir: string,
  resolveUrl: (abs: string) => string,
): { html: string; imageHrefs: string[] } {
  const imageHrefs: string[] = [];
  const rewritten = html.replace(
    /\b(src|href)\s*=\s*["']([^"']+)["']/gi,
    (full, attr: string, rel: string) => {
      if (/^(?:[a-z]+:|#|data:)/i.test(rel)) return full;
      const abs = normalizeZipPath(`${pageDir}${rel}`);
      if (/\.(png|jpe?g|gif|webp|svg)$/i.test(rel)) {
        imageHrefs.push(abs);
      }
      const url = resolveUrl(abs);
      return `${attr}="${url}"`;
    },
  );
  return { html: rewritten, imageHrefs };
}

/** Remove <img> tags whose src was promoted to story image blocks. */
function stripImages(html: string, promotedAbsOrBlob: Set<string>): string {
  return html
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const src =
        matchAttr(tag, /\bsrc\s*=\s*"([^"]+)"/i) || matchAttr(tag, /\bsrc\s*=\s*'([^']+)'/i);
      if (!src) return '';
      // Promoted set holds zip paths; rewritten HTML holds blob URLs — strip all
      // images when we promoted any for this page (illustrated FXL pages).
      if (promotedAbsOrBlob.size > 0) return '';
      return tag;
    })
    .trim();
}

function plainTextLength(html: string): number {
  return decodeHtmlEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim().length;
}

function hasVisibleText(html: string): boolean {
  return plainTextLength(html) > 0;
}

function resolveAgainst(basePath: string, rel: string): string {
  if (/^(?:[a-z]+:)/i.test(rel)) return rel;
  const baseDir = basePath.includes('/') ? basePath.replace(/\/[^/]+$/, '/') : '';
  return normalizeZipPath(baseDir + rel);
}

function matchAttr(source: string, re: RegExp): string | null {
  const m = source.match(re);
  return m ? m[1]! : null;
}

function textContent(xml: string, tag: string): string | null {
  const local = tag.includes(':') ? tag.split(':')[1]! : tag;
  const re = new RegExp(
    `<(?:\\w+:)?${local}[^>]*>([^<]*)</(?:\\w+:)?${local}>`,
    'i',
  );
  const m = xml.match(re);
  return m ? m[1]!.trim() : null;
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
