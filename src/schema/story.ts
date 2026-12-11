import { z } from 'zod';

export const lengthValueSchema = z.union([z.number(), z.string()]);

export const layoutBoxSchema = z.object({
  x: lengthValueSchema.optional().default(0),
  y: lengthValueSchema.optional().default(0),
  width: lengthValueSchema.optional(),
  height: lengthValueSchema.optional(),
  fit: z.enum(['contain', 'cover', 'fill', 'none']).optional(),
  horizontalAlign: z.enum(['left', 'center', 'right']).optional(),
  verticalAlign: z.enum(['top', 'center', 'bottom']).optional(),
  /** Clockwise rotation in degrees around the box center (CSS `transform`). */
  rotation: z.number().optional(),
});

export const cueSchema = z.object({
  id: z.string(),
  start: z.number(),
  end: z.number(),
  text: z.string().optional(),
});

export const assetSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('image'),
    src: z.string(),
  }),
  z.object({
    type: z.literal('audio'),
    src: z.string(),
    channel: z.enum(['vo', 'sfx', 'music']).optional().default('vo'),
  }),
  z.object({
    type: z.literal('vtt'),
    src: z.string(),
  }),
  z.object({
    type: z.literal('html'),
    src: z.string(),
  }),
]);

const classTargetSchema = z.object({
  target: z.string(),
  className: z.string(),
});

export const readAloudAutoPlaySchema = z.enum(['off', 'page', 'book']);

const setAssetTargetSchema = z.object({
  /** Image (or other `<img>`-hosting) block id. */
  target: z.string(),
  /** Story asset id to show. */
  asset: z.string(),
});

export const tapActionSchema = z.union([
  z.object({ play: z.string() }),
  z.object({ toggleClass: classTargetSchema }),
  z.object({ addClass: classTargetSchema }),
  z.object({ removeClass: classTargetSchema }),
  /** Remove then re-add on the next frame so CSS bursts can fire every tap. */
  z.object({ replayClass: classTargetSchema }),
  /** Swap the `<img>` src on a target image block to another loaded asset. */
  z.object({ setAsset: setAssetTargetSchema }),
  /**
   * Cycle host read-aloud auto-play through the listed modes
   * (e.g. `["page","off"]`).
   */
  z.object({
    toggleReadAloudAutoPlay: z.array(readAloudAutoPlaySchema).min(2),
  }),
]);

const readAloudSpecSchema = z.object({
  audio: z.string(),
  cues: z.union([z.string(), z.array(cueSchema)]).optional(),
  /**
   * Timed visual events VTT (or inline cues). Cue text matches attention-art
   * `items[].id` to show that layer while the cue is active.
   */
  events: z.union([z.string(), z.array(cueSchema)]).optional(),
});

/** One positioned attention-art layer (`highlight.mode: 'art'`). */
export const pageHighlightArtItemSchema = z.object({
  /**
   * Stable id for timed `readAloud.events` cues (cue text === id).
   * Items whose ids appear in the events track are hidden until their cue fires.
   */
  id: z.string().optional(),
  asset: z.string().min(1),
  /** Page-relative box — same `LayoutBox` units as blocks. Omit only via top-level `asset` full-bleed. */
  layout: layoutBoxSchema,
  /** Stack order among page layers (e.g. under pieces, over background). */
  zIndex: z.number().int().optional(),
});

export const pageHighlightSchema = z.object({
  /** Block ids to mark; default: all hotspot + area ids on the page. */
  targets: z.array(z.string()).optional(),
  /**
   * `rect` = bordered pulse on targets (default).
   * `art` = image overlay(s) from `items` and/or `asset` (falls back to rect if missing).
   */
  mode: z.enum(['rect', 'art']).optional().default('rect'),
  /**
   * Single art asset. Full-bleed when `layout` is omitted; otherwise positioned
   * like a page image. Prefer `items` when multiple layers are needed.
   */
  asset: z.string().optional(),
  /** Position for single `asset` (omit = full-page bleed). */
  layout: layoutBoxSchema.optional(),
  /** Stack order for single `asset`, or default when an item omits `zIndex`. */
  zIndex: z.number().int().optional(),
  /** Positioned art layers (layout + optional zIndex each). */
  items: z.array(pageHighlightArtItemSchema).optional(),
  /** CSS class applied to targets in `rect` mode (default `fc-attention`). */
  className: z.string().min(1).optional().default('fc-attention'),
});

/**
 * Page-level trigger: attention highlight and/or instruction VO after story
 * read-aloud, or after a delay on page enter (e.g. when autoplay is off).
 */
export const pageTriggerSchema = z.object({
  when: z.enum(['afterReadAloud', 'pageEnter']),
  /** Delay after the when-condition before firing. */
  delayMs: z.number().nonnegative().optional().default(0),
  /** If set, only fire when host autoplay mode is one of these. */
  whenAutoPlay: z.array(readAloudAutoPlaySchema).optional(),
  highlight: pageHighlightSchema.optional(),
  /** Optional instruction / prompt VO (separate from story text-block VO). */
  readAloud: readAloudSpecSchema.optional(),
  /**
   * After instruction VO finishes, replay it on this interval (ms) while the
   * page action is still incomplete. `false` disables idle for this trigger.
   * When omitted, the host `instructionIdleRepeatMs` default applies (8000).
   */
  idleRepeatMs: z.union([z.number().nonnegative(), z.literal(false)]).optional(),
});

const textBlockSchema = z.object({
  id: z.string(),
  type: z.literal('text'),
  layout: layoutBoxSchema.optional().default({}),
  html: z.string().optional(),
  htmlSrc: z.string().optional(),
  style: z
    .object({
      fontFamily: z.string().optional(),
      fontSize: z.string().optional(),
      color: z.string().optional(),
      textAlign: z.enum(['left', 'center', 'right']).optional(),
      lineHeight: z.union([z.string(), z.number()]).optional(),
      /** Set only when a real bold face of this family is embedded. */
      fontWeight: z.string().optional(),
      /** Set only when a real italic face of this family is embedded. */
      fontStyle: z.string().optional(),
    })
    .optional(),
  /** Per-textbox VO. Preferred over page-level `readAloud` when present. */
  readAloud: readAloudSpecSchema.optional(),
  /** Play order among VO textboxes on the page (ascending). Default: blocks array order. */
  voOrder: z.number().optional(),
  /**
   * Optional paint order (CSS `z-index`). Stock default for text is 7
   * (above attention-art).
   */
  zIndex: z.number().int().optional(),
});

/** Optional paint order override (CSS `z-index`). Stock defaults: image 1, text 7, hotspot 3, area 4. */
const zIndexSchema = z.number().int().optional();

const imageBlockSchema = z.object({
  id: z.string(),
  type: z.literal('image'),
  asset: z.string(),
  /**
   * Named alternate assets for this image (e.g. `{ open: 'door-open' }`).
   * Runtime swaps still use the `setAsset` tap action; this map is for
   * authoring / editor convenience.
   */
  states: z.record(z.string().min(1)).optional(),
  layout: layoutBoxSchema.optional().default({}),
  className: z.string().optional(),
  zIndex: zIndexSchema,
});

/**
 * Per-tap advance over authored image (or other) blocks: each tap adds
 * `className` to the next `targets` id (e.g. reveal hearts one-by-one),
 * or runs a full `steps[N]` action list when `steps` is set.
 */
export const hotspotSequenceSchema = z
  .object({
    /** Block ids in tap order (simple reveal). Ignored when `steps` is set. */
    targets: z.array(z.string().min(1)).min(1).optional(),
    /** Class added to the next target each tap (default `is-revealed`). */
    className: z.string().min(1).optional().default('is-revealed'),
    /**
     * Explicit per-tap action lists (e.g. reveal unit + swap number + play VO).
     * When present, takes precedence over `targets`.
     */
    steps: z.array(z.array(tapActionSchema).min(1)).min(1).optional(),
  })
  .refine((value) => Boolean(value.steps?.length || value.targets?.length), {
    message: 'hotspot sequence requires targets or steps',
  });

const hotspotBlockSchema = z.object({
  id: z.string(),
  type: z.literal('hotspot'),
  layout: layoutBoxSchema.optional().default({}),
  className: z.string().optional(),
  zIndex: zIndexSchema,
  onTap: z.array(tapActionSchema).optional().default([]),
  /**
   * When set, each tap still runs `onTap`. After this many taps, `onComplete`
   * runs once.
   */
  requiredTaps: z.number().int().positive().optional(),
  onComplete: z.array(tapActionSchema).optional().default([]),
  /**
   * Ordered reveal/advance: tap N adds `sequence.className` to
   * `sequence.targets[N-1]`. Targets are normal page blocks (layout +
   * rotation editable in the maker).
   */
  sequence: hotspotSequenceSchema.optional(),
  ariaLabel: z.string().optional(),
});

/** Host-registered minigame slot. Fancifully owns the rectangle; the host mounts the game. */
const areaBlockSchema = z.object({
  id: z.string(),
  type: z.literal('area'),
  layout: layoutBoxSchema.optional().default({}),
  /** Registry id passed to {@link registerPageGame} / `StorybookOptions.pageGames`. */
  game: z.string().min(1),
  params: z.record(z.unknown()).optional(),
  ariaLabel: z.string().optional(),
  /** When true, reader nav stays locked until the game calls `onComplete`. */
  requireComplete: z.boolean().optional().default(false),
  zIndex: zIndexSchema,
});

export const blockSchema = z.discriminatedUnion('type', [
  textBlockSchema,
  imageBlockSchema,
  hotspotBlockSchema,
  areaBlockSchema,
]);

export const pageSchema = z.object({
  id: z.string(),
  /** Optional label for TOC / EPUB nav (cover, chapter title, …). */
  title: z.string().optional(),
  background: z
    .object({
      asset: z.string().optional(),
      color: z.string().optional(),
      /**
       * Inside face of a cover. When the book is open, this is the rim around
       * the interior pages (the inside of the cover).
       */
      innerColor: z.string().optional(),
    })
    .optional(),
  /** Legacy page-level VO. Used when no text block on the page has `readAloud`. */
  readAloud: readAloudSpecSchema.optional(),
  /**
   * Post-story / page-enter prompts: attention highlights and optional
   * instruction VO (see `pageTriggerSchema`).
   */
  triggers: z.array(pageTriggerSchema).optional().default([]),
  blocks: z.array(blockSchema).optional().default([]),
});

export const storySchema = z.object({
  id: z.string(),
  title: z.string().optional(),
  /** BCP 47 / EPUB `dc:language` (e.g. `en`, `es`). Used on EPUB export. */
  language: z.string().min(1).optional(),
  /** EPUB `dc:creator` (author). Used on EPUB export. */
  creator: z.string().min(1).optional(),
  pageSize: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  /**
   * First page is a front cover: starts closed (centered); page-flips open to
   * interior content (cover omitted from open spreads).
   */
  frontCover: z.boolean().optional().default(false),
  /**
   * Last page is a back cover: omitted from open spreads; page-flips closed
   * to a centered back cover after the final interior spread.
   */
  backCover: z.boolean().optional().default(false),
  /**
   * Front/back cover boards are larger than interior pages. When open, the
   * cover stays behind the spread so a rim of cover remains visible.
   * Only applies when `frontCover` and/or `backCover` is set.
   */
  hardback: z.boolean().optional().default(false),
  /**
   * CSS color for in-page VO cue highlight (active word/phrase).
   * Applied as `--fc-cue-active-bg` (read state uses a faded mix).
   * Host `StorybookOptions.cueHighlightColor` overrides this when set.
   */
  cueHighlightColor: z.string().min(1).optional(),
  /**
   * Closed cover board size. When hardback is on, the rim is
   * `(coverSize - pageSize) / 2` on each edge. Omitted boards use the default overhang.
   */
  coverSize: z
    .object({
      width: z.number().positive(),
      height: z.number().positive(),
    })
    .optional(),
  /**
   * Editor alignment rails (margins / gutter). The player ignores these.
   * Show/snap toggles are editor prefs, not story fields.
   */
  guides: z
    .object({
      marginTop: z.number().nonnegative().default(48),
      marginRight: z.number().nonnegative().default(48),
      marginBottom: z.number().nonnegative().default(48),
      marginLeft: z.number().nonnegative().default(48),
      /** Snap band around the gutter, in pixels. The split stays at page width. */
      gutterBand: z.number().nonnegative().default(8),
    })
    .optional(),
  fonts: z
    .array(
      z
        .object({
          family: z.string().min(1),
          /**
           * Embedded / local font file (relative to story baseUrl).
           * Used when preferred, or as offline fallback after web fails.
           */
          src: z.string().optional(),
          /** Remote font file URL tried when prefer is `web`. */
          webSrc: z.string().optional(),
          /**
           * Remote CSS kit (e.g. Adobe Fonts / Typekit). Loaded once per URL;
           * if it fails or the face never arrives, falls back to `src`.
           */
          stylesheet: z.string().optional(),
          weight: z.union([z.string(), z.number()]).optional(),
          style: z.string().optional(),
          /**
           * Prefer remote (`web`) or embedded (`embed`).
           * Default: `web` when `stylesheet` / `webSrc` is set, else `embed`.
           */
          prefer: z.enum(['web', 'embed']).optional(),
        })
        .superRefine((font, ctx) => {
          if (!font.src && !font.webSrc && !font.stylesheet) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'font needs src, webSrc, or stylesheet',
            });
          }
        }),
    )
    .optional()
    .default([]),
  assets: z.record(assetSchema).optional().default({}),
  pages: z.array(pageSchema).min(1),
});

export type Story = z.infer<typeof storySchema>;
export type BookGuides = NonNullable<Story['guides']>;
export type StoryPage = z.infer<typeof pageSchema>;
export type StoryBlock = z.infer<typeof blockSchema>;
export type StoryAsset = z.infer<typeof assetSchema>;
export type Cue = z.infer<typeof cueSchema>;
export type LayoutBox = z.infer<typeof layoutBoxSchema>;
export type TapAction = z.infer<typeof tapActionSchema>;
export type HotspotSequence = z.infer<typeof hotspotSequenceSchema>;
export type ReadAloudAutoPlay = z.infer<typeof readAloudAutoPlaySchema>;
export type PageHighlight = z.infer<typeof pageHighlightSchema>;
export type PageHighlightArtItem = z.infer<typeof pageHighlightArtItemSchema>;
export type PageTrigger = z.infer<typeof pageTriggerSchema>;
export type AudioChannel = 'vo' | 'sfx' | 'music';

export function parseStory(data: unknown): Story {
  return storySchema.parse(data);
}
