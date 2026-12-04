import type { Story } from '../schema/story.js';
import { resolveUrl } from './resolveUrl.js';

const STYLESHEET_TIMEOUT_MS = 4000;
const FACE_WAIT_MS = 2500;

type StoryFont = Story['fonts'][number];

function fontPrefer(font: StoryFont): 'web' | 'embed' {
  if (font.prefer) return font.prefer;
  return font.stylesheet || font.webSrc ? 'web' : 'embed';
}

function faceDescriptor(font: StoryFont): string {
  const style = font.style ?? 'normal';
  const weight = font.weight != null ? String(font.weight) : 'normal';
  return `${style} ${weight} 16px ${JSON.stringify(font.family)}`;
}

async function waitForFace(font: StoryFont, timeoutMs: number): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  const desc = faceDescriptor(font);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await document.fonts.load(desc);
      if (document.fonts.check(desc)) return true;
    } catch {
      // keep waiting until timeout
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  try {
    return document.fonts.check(desc);
  } catch {
    return false;
  }
}

const stylesheetLoads = new Map<string, Promise<boolean>>();

function ensureStylesheet(href: string): Promise<boolean> {
  const existing = stylesheetLoads.get(href);
  if (existing) return existing;

  const promise = (async () => {
    if (typeof document === 'undefined') return false;
    const abs = href;
    const already = [...document.querySelectorAll('link[data-fc-font-stylesheet]')].find(
      (el) => el instanceof HTMLLinkElement && el.dataset.fcFontStylesheet === abs,
    );
    if (already instanceof HTMLLinkElement) {
      if (already.dataset.fcFontReady === '1') return true;
      if (already.dataset.fcFontFailed === '1') return false;
    }

    const link =
      already instanceof HTMLLinkElement
        ? already
        : Object.assign(document.createElement('link'), {
            rel: 'stylesheet',
            href: abs,
          });
    if (!(already instanceof HTMLLinkElement)) {
      link.dataset.fcFontStylesheet = abs;
      document.head.append(link);
    }

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        link.dataset.fcFontReady = ok ? '1' : '0';
        if (!ok) link.dataset.fcFontFailed = '1';
        resolve(ok);
      };
      const timer = window.setTimeout(() => done(false), STYLESHEET_TIMEOUT_MS);
      link.addEventListener(
        'load',
        () => {
          window.clearTimeout(timer);
          done(true);
        },
        { once: true },
      );
      link.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          done(false);
        },
        { once: true },
      );
    });
  })();

  stylesheetLoads.set(href, promise);
  return promise;
}

async function loadFileFace(
  font: StoryFont,
  url: string,
): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  try {
    const face = new FontFace(font.family, `url(${JSON.stringify(url)})`, {
      weight: font.weight != null ? String(font.weight) : 'normal',
      style: font.style ?? 'normal',
    });
    const loaded = await face.load();
    document.fonts.add(loaded);
    return true;
  } catch {
    return false;
  }
}

/**
 * Load story fonts. Prefer webfont stylesheet / `webSrc` when configured;
 * always fall back to embedded `src` if the preferred remote path fails
 * (offline, blocked, timeout, missing face).
 */
export async function loadFonts(story: Story, baseUrl: string): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return;
  }

  const stylesheets = new Set<string>();
  for (const font of story.fonts) {
    if (font.stylesheet && fontPrefer(font) === 'web') {
      stylesheets.add(font.stylesheet);
    }
  }
  await Promise.all([...stylesheets].map((href) => ensureStylesheet(href)));

  await Promise.all(
    story.fonts.map(async (font) => {
      const prefer = fontPrefer(font);

      if (prefer === 'web') {
        if (font.stylesheet) {
          const sheetOk = await ensureStylesheet(font.stylesheet);
          if (sheetOk && (await waitForFace(font, FACE_WAIT_MS))) return;
        }
        if (font.webSrc) {
          const webUrl = /^(?:[a-z]+:)?\/\//i.test(font.webSrc)
            ? font.webSrc
            : resolveUrl(baseUrl, font.webSrc);
          if (await loadFileFace(font, webUrl)) return;
        }
      }

      if (font.src) {
        const url = resolveUrl(baseUrl, font.src);
        await loadFileFace(font, url);
        return;
      }

      // prefer embed but only web sources — still try web as last resort
      if (prefer === 'embed') {
        if (font.webSrc) {
          const webUrl = /^(?:[a-z]+:)?\/\//i.test(font.webSrc)
            ? font.webSrc
            : resolveUrl(baseUrl, font.webSrc);
          if (await loadFileFace(font, webUrl)) return;
        }
        if (font.stylesheet) {
          const sheetOk = await ensureStylesheet(font.stylesheet);
          if (sheetOk) await waitForFace(font, FACE_WAIT_MS);
        }
      }
    }),
  );
}

/** Test helper: clear stylesheet load memoization between tests. */
export function resetFontStylesheetCache(): void {
  stylesheetLoads.clear();
}
