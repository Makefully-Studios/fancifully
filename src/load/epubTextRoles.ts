import { decodeHtmlEntities, plainTextToHtml } from '../layout/layoutUnits.js';
import type { StoryPage } from '../schema/story.js';

export type PageSize = { width: number; height: number };

/**
 * Default authored page for reflowable EPUB → Fanci (2:3 portrait).
 * Narrow enough for a comfortable reading column; tall enough to hold a few
 * paragraphs per page without looking like a phone screenshot.
 */
export const DEFAULT_REFLOWABLE_PAGE_SIZE: PageSize = { width: 600, height: 900 };

/**
 * Match editor guide-rail defaults (`BookGuides` / editor `DEFAULT_GUIDE_RAILS`).
 * Reflow text boxes are laid out to these insets so rulers and content align.
 */
export const DEFAULT_REFLOWABLE_GUIDES = {
  marginTop: 48,
  marginRight: 48,
  marginBottom: 48,
  marginLeft: 48,
  gutterBand: 8,
} as const;

export type PageMargins = {
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  marginLeft: number;
};

/** Extra inset for quote blocks inside the content column (px). */
const QUOTE_INSET_PX = 24;

export type EpubTextRole = 'title' | 'heading' | 'quote' | 'small' | 'body';

export type ClassifiedEpubBlock = {
  role: EpubTextRole;
  plain: string;
  /** Estimated block height in CSS px for the content column. */
  estHeight: number;
  textAlign?: 'left' | 'center' | 'right';
  uppercase?: boolean;
};

type TextStyle = NonNullable<Extract<StoryPage['blocks'][number], { type: 'text' }>['style']>;

const FONT_STACK = 'Calibri, "Segoe UI", sans-serif';
/** Gap between stacked text boxes (not baked into each estimate). */
const BLOCK_GAP_PX = 10;
/** Slight pad so wrapping underestimates don't collide with the next box. */
const HEIGHT_PAD = 1.06;

/** Scale factor vs a 900-tall reference page. */
function scaleForPage(pageSize: PageSize): number {
  return Math.max(0.75, Math.min(1.35, pageSize.height / 900));
}

export function styleForRole(
  role: EpubTextRole,
  pageSize: PageSize,
  textAlign?: 'left' | 'center' | 'right',
): TextStyle {
  const s = scaleForPage(pageSize);
  const base: TextStyle = {
    fontFamily: FONT_STACK,
    textAlign: textAlign ?? 'left',
    lineHeight: 1.35,
  };
  switch (role) {
    case 'title':
      return {
        ...base,
        fontSize: `${Math.round(34 * s)}px`,
        fontWeight: '700',
        lineHeight: 1.15,
      };
    case 'heading':
      return {
        ...base,
        fontSize: `${Math.round(20 * s)}px`,
        fontWeight: '700',
        lineHeight: 1.25,
      };
    case 'quote':
      return {
        ...base,
        fontSize: `${Math.round(15 * s)}px`,
        fontStyle: 'italic',
        lineHeight: 1.4,
      };
    case 'small':
      return {
        ...base,
        fontSize: `${Math.round(12 * s)}px`,
        lineHeight: 1.35,
      };
    default:
      return {
        ...base,
        fontSize: `${Math.round(16 * s)}px`,
        fontWeight: '400',
      };
  }
}

function contentWidthPx(pageSize: PageSize, margins: PageMargins, role: EpubTextRole): number {
  const column =
    pageSize.width - margins.marginLeft - margins.marginRight;
  const quoteTrim = role === 'quote' ? QUOTE_INSET_PX * 2 : 0;
  return Math.max(40, column - quoteTrim);
}

export function estimateTextHeight(
  plain: string,
  role: EpubTextRole,
  pageSize: PageSize,
  textAlign?: 'left' | 'center' | 'right',
  margins: PageMargins = DEFAULT_REFLOWABLE_GUIDES,
): number {
  const style = styleForRole(role, pageSize, textAlign);
  const fontSize = parseFloat(String(style.fontSize ?? '16')) || 16;
  const lineHeight =
    typeof style.lineHeight === 'number' ? style.lineHeight : parseFloat(String(style.lineHeight)) || 1.35;
  const contentW = contentWidthPx(pageSize, margins, role);
  // Calibri/Segoe average advance ~0.45–0.5em; lean slightly narrow so we don't
  // invent extra wrapped lines (which left huge empty box bottoms).
  const avgCharEm = role === 'title' || role === 'heading' ? 0.55 : 0.46;
  const charsPerLine = Math.max(18, Math.floor(contentW / (fontSize * avgCharEm)));
  const lines = countWrappedLines(plain, charsPerLine);
  // Space after the block before the next one is BLOCK_GAP_PX, not a large
  // per-role margin (that stacked into cavernous gaps when coalescing).
  const after =
    role === 'title' ? fontSize * 0.35 : role === 'heading' ? fontSize * 0.25 : fontSize * 0.1;
  return Math.ceil(lines * fontSize * lineHeight * HEIGHT_PAD + after);
}

function countWrappedLines(plain: string, charsPerLine: number): number {
  const normalized = plain.replace(/\r\n/g, '\n').trim();
  if (!normalized) return 1;
  let lines = 0;
  for (const segment of normalized.split('\n')) {
    const text = segment.trim();
    if (!text) {
      lines += 1;
      continue;
    }
    lines += Math.max(1, Math.ceil(text.length / charsPerLine));
  }
  return Math.max(1, lines);
}

export function classifyEpubHtmlBlock(
  html: string,
  pageSize: PageSize,
  margins: PageMargins = DEFAULT_REFLOWABLE_GUIDES,
): ClassifiedEpubBlock {
  const trimmed = html.trim();
  const open = trimmed.match(/^<([a-zA-Z][\w:-]*)\b([^>]*)>/);
  const tag = (open?.[1] ?? 'p').toLowerCase();
  const attrs = open?.[2] ?? '';
  const className =
    matchAttr(attrs, /\bclass\s*=\s*"([^"]*)"/i) ||
    matchAttr(attrs, /\bclass\s*=\s*'([^']*)'/i) ||
    '';
  const classes = className.toLowerCase().split(/\s+/).filter(Boolean);

  let role: EpubTextRole = 'body';
  let uppercase = false;
  let textAlign: 'left' | 'center' | 'right' | undefined;

  if (tag === 'h1' || classes.includes('head1')) {
    role = 'title';
    uppercase = true;
  } else if (/^h[2-6]$/.test(tag) || classes.some((c) => /^head[2-6]$/.test(c) || c === 'grey-head2')) {
    role = 'heading';
    uppercase = classes.includes('head3') || tag === 'h3';
  } else if (tag === 'blockquote' || classes.some((c) => c.startsWith('quote'))) {
    role = 'quote';
  } else if (classes.includes('footnote') || classes.includes('imprint')) {
    role = 'small';
  }

  if (classes.includes('body-center') || classes.includes('center')) textAlign = 'center';
  else if (classes.includes('body-right') || classes.includes('right')) textAlign = 'right';

  let plain = plainTextFromHtml(trimmed);
  if (uppercase) plain = plain.toUpperCase();

  return {
    role,
    plain,
    estHeight: estimateTextHeight(plain, role, pageSize, textAlign, margins),
    textAlign,
    uppercase,
  };
}

function marginLayoutBox(
  pageSize: PageSize,
  margins: PageMargins,
  role: EpubTextRole,
): { xPct: number; widthPct: number } {
  const quote = role === 'quote' ? QUOTE_INSET_PX : 0;
  const x = margins.marginLeft + quote;
  const width = Math.max(40, pageSize.width - margins.marginLeft - margins.marginRight - quote * 2);
  return {
    xPct: (x / pageSize.width) * 100,
    widthPct: (width / pageSize.width) * 100,
  };
}

function fullMarginTextLayout(pageSize: PageSize, margins: PageMargins) {
  const { xPct, widthPct } = marginLayoutBox(pageSize, margins, 'body');
  const yPct = (margins.marginTop / pageSize.height) * 100;
  const heightPct =
    ((pageSize.height - margins.marginTop - margins.marginBottom) / pageSize.height) * 100;
  return {
    x: `${round1(xPct)}%`,
    y: `${round1(yPct)}%`,
    width: `${round1(widthPct)}%`,
    height: `${round1(Math.max(heightPct, 2.2))}%`,
  };
}

/**
 * Paginate classified EPUB flow into pages of stacked Fanci text blocks.
 * One EPUB block → one text box (no coalescing) so heights stay tight and
 * headings don't collide with overflowing body boxes.
 * Horizontal/vertical insets follow `margins` (story guide rails).
 */
export function paginateReflowableToBlockPages(
  html: string,
  pageSize: PageSize,
  margins: PageMargins = DEFAULT_REFLOWABLE_GUIDES,
): StoryPage['blocks'][] {
  const rawBlocks = splitTopLevelBlocks(html);
  if (!rawBlocks.length) {
    return [
      [
        {
          id: 'text-empty',
          type: 'text',
          layout: fullMarginTextLayout(pageSize, margins),
          html: '<p></p>',
          style: styleForRole('body', pageSize),
        },
      ],
    ];
  }

  const classified: ClassifiedEpubBlock[] = [];
  for (const raw of rawBlocks) {
    if (/^<(br|hr)\b/i.test(raw.trim())) continue;
    if (/^<img\b/i.test(raw.trim())) {
      const alt =
        matchAttr(raw, /\balt\s*=\s*"([^"]*)"/i) || matchAttr(raw, /\balt\s*=\s*'([^']*)'/i);
      if (alt?.trim()) {
        classified.push(classifyEpubHtmlBlock(`<p>${alt}</p>`, pageSize, margins));
      }
      continue;
    }
    const piece = classifyEpubHtmlBlock(raw, pageSize, margins);
    if (!piece.plain.trim()) continue;
    const columnH = pageSize.height - margins.marginTop - margins.marginBottom;
    if (piece.estHeight > columnH * 0.82 && piece.plain.length > 80) {
      classified.push(...splitPlainByBudget(piece, pageSize, margins));
    } else {
      classified.push(piece);
    }
  }

  if (!classified.length) {
    return [
      [
        {
          id: 'text-empty',
          type: 'text',
          layout: fullMarginTextLayout(pageSize, margins),
          html: '<p></p>',
          style: styleForRole('body', pageSize),
        },
      ],
    ];
  }

  const contentTop = margins.marginTop;
  const contentBottom = pageSize.height - margins.marginBottom;
  const maxHeight = contentBottom - contentTop;

  const pages: ClassifiedEpubBlock[][] = [];
  let current: ClassifiedEpubBlock[] = [];
  let used = 0;

  const flush = () => {
    if (!current.length) return;
    pages.push(current);
    current = [];
    used = 0;
  };

  for (const block of classified) {
    const need = block.estHeight + (current.length ? BLOCK_GAP_PX : 0);
    if (current.length && used + need > maxHeight) flush();
    current.push(block);
    used += need;
  }
  flush();

  return pages.map((pageBlocks, pageIndex) =>
    materializePageBlocks(pageBlocks, pageSize, pageIndex, margins),
  );
}

function materializePageBlocks(
  pageBlocks: ClassifiedEpubBlock[],
  pageSize: PageSize,
  pageIndex: number,
  margins: PageMargins,
): StoryPage['blocks'] {
  const blocks: StoryPage['blocks'] = [];
  let yPx = margins.marginTop;
  const bottom = pageSize.height - margins.marginBottom;

  pageBlocks.forEach((item, i) => {
    if (i > 0) yPx += BLOCK_GAP_PX;
    const { xPct, widthPct } = marginLayoutBox(pageSize, margins, item.role);
    // Recompute so split/pack drift doesn't leave cavernous empty boxes.
    const heightPx = Math.min(
      estimateTextHeight(item.plain, item.role, pageSize, item.textAlign, margins),
      Math.max(22, bottom - yPx),
    );
    const yPct = (yPx / pageSize.height) * 100;
    const hPct = (heightPx / pageSize.height) * 100;
    blocks.push({
      id: `page-${pageIndex + 1}-text-${i}`,
      type: 'text',
      layout: {
        x: `${round1(xPct)}%`,
        y: `${round1(yPct)}%`,
        width: `${round1(widthPct)}%`,
        height: `${round1(Math.max(hPct, 2.2))}%`,
      },
      html: plainTextToHtml(item.plain),
      style: styleForRole(item.role, pageSize, item.textAlign),
    });
    yPx += heightPx;
  });

  return blocks;
}

function splitPlainByBudget(
  block: ClassifiedEpubBlock,
  pageSize: PageSize,
  margins: PageMargins,
): ClassifiedEpubBlock[] {
  const maxH = pageSize.height - margins.marginTop - margins.marginBottom;
  const style = styleForRole(block.role, pageSize, block.textAlign);
  const fontSize = parseFloat(String(style.fontSize ?? '16')) || 16;
  const lineHeight =
    typeof style.lineHeight === 'number' ? style.lineHeight : parseFloat(String(style.lineHeight)) || 1.35;
  const contentW = contentWidthPx(pageSize, margins, block.role);
  const charsPerLine = Math.max(18, Math.floor(contentW / (fontSize * 0.46)));
  const maxChars = Math.max(
    40,
    Math.floor((maxH * 0.8 / (fontSize * lineHeight)) * charsPerLine * 0.92),
  );

  const parts: ClassifiedEpubBlock[] = [];
  let remaining = block.plain;
  while (remaining.length) {
    if (remaining.length <= maxChars) {
      const plain = remaining;
      parts.push({
        ...block,
        plain,
        estHeight: estimateTextHeight(plain, block.role, pageSize, block.textAlign, margins),
      });
      break;
    }
    let cut = remaining.lastIndexOf(' ', maxChars);
    if (cut < maxChars * 0.5) cut = maxChars;
    const slice = remaining.slice(0, cut).trim();
    remaining = remaining.slice(cut).trim();
    if (slice) {
      parts.push({
        ...block,
        plain: slice,
        estHeight: estimateTextHeight(slice, block.role, pageSize, block.textAlign, margins),
      });
    }
  }
  return parts.length ? parts : [block];
}

export function splitTopLevelBlocks(html: string): string[] {
  const source = html.trim();
  if (!source) return [];
  const blocks: string[] = [];
  let i = 0;

  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i]!)) i += 1;
    if (i >= source.length) break;

    if (source[i] !== '<') {
      const next = source.indexOf('<', i);
      const text = source.slice(i, next < 0 ? source.length : next).trim();
      if (text) blocks.push(`<p>${text}</p>`);
      i = next < 0 ? source.length : next;
      continue;
    }

    const voidMatch = source
      .slice(i)
      .match(/^<(br|hr|img|meta|link|input|source|area|col|wbr)\b[^>]*\/?>/i);
    if (voidMatch) {
      blocks.push(voidMatch[0]);
      i += voidMatch[0].length;
      continue;
    }

    const open = source.slice(i).match(/^<([a-zA-Z][\w:-]*)\b[^>]*>/);
    if (!open) {
      blocks.push(source.slice(i));
      break;
    }

    const tag = open[1]!;
    let depth = 1;
    let cursor = i + open[0].length;
    const openRe = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
    const closeRe = new RegExp(`</${tag}\\s*>`, 'gi');

    while (cursor < source.length && depth > 0) {
      openRe.lastIndex = cursor;
      closeRe.lastIndex = cursor;
      const nextOpen = openRe.exec(source);
      const nextClose = closeRe.exec(source);
      if (!nextClose) {
        cursor = source.length;
        break;
      }
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth += 1;
        cursor = nextOpen.index + nextOpen[0].length;
      } else {
        depth -= 1;
        cursor = nextClose.index + nextClose[0].length;
      }
    }

    blocks.push(source.slice(i, cursor));
    i = cursor;
  }

  return blocks;
}

function plainTextFromHtml(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    // Repair "word.Word" artifacts when tags were stripped between sentences.
    .replace(/([a-z])\.([A-Z])/g, '$1. $2')
    .trim();
}

function matchAttr(source: string, re: RegExp): string | null {
  const m = source.match(re);
  return m ? m[1]! : null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
