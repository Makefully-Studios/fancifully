import { AudioBus } from './audio/AudioBus.js';
import { ReadAloudPlayer, type ReadAloudClip } from './audio/ReadAloudPlayer.js';
import type { FlipStyleInput } from './flip/index.js';
import { registerBuiltInPageGames } from './games/builtins.js';
import {
  getRegisteredPageGame,
  isAreaNavGated,
  type AreaBlock,
  type PageGameFactory,
  type PageGameHandle,
} from './games/PageGame.js';
import { bindSwipe } from './interaction/Pointer.js';
import { isBookPackageFile, isFanciFile } from './load/fanciFile.js';
import { isFanciZip } from './load/loadFanci.js';
import {
  loadStory,
  loadStoryFromEntries,
  revokeLoadedStory,
  type LoadedAssets,
  type LoadedStory,
} from './load/loadStory.js';
import type { StorySource } from './load/packageTypes.js';
import type { ZipEntries } from './load/zipArchive.js';
import type { LayoutMode } from './nav/layoutMode.js';
import { Pager, type PagerEvents } from './nav/Pager.js';
import { packEpub, type PackEpubOptions } from './pack/packEpub.js';
import { downloadBlob, packFanci } from './pack/packFanci.js';
import { applyLayout, applyZIndex } from './render/layout.js';
import { SpreadView, type StageZoom } from './render/SpreadView.js';
import type {
  AudioChannel,
  Cue,
  LayoutBox,
  PageHighlightArtItem,
  PageTrigger,
  ReadAloudAutoPlay,
  Story,
  StoryPage,
  TapAction,
} from './schema/story.js';
import {
  bindApplication,
  createSpringrollApplication,
  waitForSpringrollReady,
  type SpringrollLike,
} from './springroll/bindApplication.js';
import {
  reportSpringrollProgress,
  type LoadProgress,
} from './springroll/loading.js';
import type { HotspotTapMeta } from './render/blocks/HotspotBlock.js';
import { eventGateIds } from './sync/attentionEvents.js';
import {
  DEFAULT_INSTRUCTION_IDLE_MS,
  resolveInstructionIdleMs,
} from './sync/instructionIdle.js';
import {
  filterTriggersForUnmetInteraction,
  pageRequiresAction,
  resolveHighlightClassName,
  resolveHighlightTargets,
  triggerMatchesAutoPlay,
} from './sync/pageTriggers.js';
import {
  createPageTurnRegister,
  isPageTurnRegisterReady,
  satisfyPageTurnGate,
  satisfyPageTurnGateAll,
  type PageTurnRegister,
} from './sync/pageTurnReady.js';
import { setButtonIconContent } from './ui/iconifyIcon.js';

export type StorybookChromeOptions = {
  /** Hide built-in chrome (host can call next/prev/playReadAloud). */
  hidden?: boolean;
  /** Extra class(es) on `.fc-chrome` (e.g. `goldipup-chrome fc-chrome--images`). */
  className?: string;
  labels?: { prev?: string; read?: string; next?: string };
  ariaLabels?: { prev?: string; read?: string; next?: string };
};

export type StorybookOptions = {
  /** JSON URL/object, `.fanci` / `.epub` URL, or File/Blob/ArrayBuffer */
  story: StorySource | Story;
  baseUrl?: string;
  /** Filename hint when `story` is raw bytes */
  storyName?: string;
  springroll?: SpringrollLike | null;
  features?: Record<string, boolean>;
  /**
   * @deprecated Use `readAloudAutoPlay: 'page'` instead.
   * When true and `readAloudAutoPlay` is unset, behaves as `'page'`.
   */
  autoPlayReadAloud?: boolean;
  /**
   * Auto-play VO textboxes: `off` (default), `page` (on pagechange), or
   * `book` (page then auto-advance to the next page when clips finish).
   */
  readAloudAutoPlay?: ReadAloudAutoPlay;
  /**
   * When true, tapping a textbox that has `readAloud` starts/stops that clip.
   * Default `false`.
   */
  textTapReadAloud?: boolean;
  /**
   * Show `.fc-captions` during **story** read-aloud (embedded SYLT preferred,
   * else word/phrase cues). Default `true`. Set `false` when in-page `.fc-cue`
   * highlight is enough — instruction VO still uses `.fc-captions` (embedded
   * SYLT or sidecar fallback), gated by SpringRoll `captionsMuted`.
   */
  readAloudCaptions?: boolean;
  /**
   * Override story `cueHighlightColor` for in-page VO cue highlight.
   * When unset, the story value (if any) is used; otherwise CSS defaults apply.
   */
  cueHighlightColor?: string;
  /**
   * Soft-highlight already-spoken in-page cues (`.fc-cue.is-read`).
   * Default `true`. Set `false` to highlight only the active cue word/phrase.
   */
  cueReadHighlight?: boolean;
  /**
   * After instruction VO finishes, replay it every N ms while the page action
   * is still incomplete (Platypus Idler-style). Default `8000`. Pass `false`
   * to disable. Per-trigger `idleRepeatMs` overrides this.
   */
  instructionIdleRepeatMs?: number | false;
  /** Extra progress listener (SpringRoll Container also receives progress/loading). */
  onProgress?: (progress: LoadProgress) => void;
  /** Built-in Prev / Read / Next chrome labels and visibility. */
  chrome?: StorybookChromeOptions;
  /**
   * Page-flip style: registered id (`"default"`), a {@link FlipStyle} subclass,
   * or an instance. Host setting (not part of story JSON).
   */
  flipStyle?: FlipStyleInput;
  /** Flip duration in milliseconds. Host setting (not part of story JSON). */
  flipSpeed?: number;
  /**
   * How pages are presented: one at a time, facing pairs, by orientation, or
   * by stage width. Host setting (not part of story JSON). Default `auto`.
   */
  layoutMode?: LayoutMode;
  /** Stage width in px where `auto` switches to two-page. Default 900. */
  singleBreakpoint?: number;
  /**
   * Host page games keyed by `area.game` id. Overrides global
   * {@link registerPageGame} registrations for this instance.
   */
  pageGames?: Record<string, PageGameFactory>;
};

export type EditableLeaf = {
  side: 'left' | 'right';
  pageIndex: number;
  pageId: string;
  slot: HTMLElement;
};

type StorybookEvents = PagerEvents & {
  ready: { story: Story };
  loading: LoadProgress;
  areacomplete: { pageId: string; blockId: string; game: string };
  /** Story or instruction VO sequence finished naturally. */
  voend: { phase: 'story' | 'instruction' };
};

type Listener<K extends keyof StorybookEvents> = (payload: StorybookEvents[K]) => void;

const DEFAULT_FEATURES = {
  sound: true,
  soundVolume: true,
  vo: true,
  voVolume: true,
  sfx: true,
  sfxVolume: true,
  music: true,
  musicVolume: true,
  captions: true,
};

export class Storybook {
  readonly element: HTMLElement;
  private root: HTMLElement;
  private stage: HTMLElement;
  private chrome: HTMLElement;
  private captionsEl: HTMLElement;
  private loaded: LoadedStory;
  private spreadView: SpreadView;
  private pager: Pager;
  private bus = new AudioBus();
  private readAloud: ReadAloudPlayer;
  private springroll: SpringrollLike | null;
  private bindings: ReturnType<typeof bindApplication> | null = null;
  /** Ephemeral tap/`play` action audio so concurrent SFX (e.g. count + celebrate) can overlap. */
  private tapAudioElements = new Set<HTMLAudioElement>();
  private unbindSwipe: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private listeners = new Map<string, Set<Listener<keyof StorybookEvents>>>();
  private destroyed = false;
  /** Host override for story cueHighlightColor (undefined = use story / CSS default). */
  private cueHighlightOverride: string | undefined;
  private readAloudAutoPlay: ReadAloudAutoPlay = 'off';
  private textTapReadAloud = false;
  /** When false, suppress `.fc-captions` during story VO (instruction still uses CC). */
  private readAloudCaptions = true;
  /** When true, sequence completion may auto-advance (book mode). */
  private bookAdvanceArmed = false;
  /** Distinguishes story VO vs instruction VO for completion handling. */
  private readAloudPhase: 'idle' | 'story' | 'instruction' = 'idle';
  private triggerTimers: ReturnType<typeof setTimeout>[] = [];
  private attentionClassNames = new Set<string>();
  /** Attention-art item ids gated by the current instruction `readAloud.events` track. */
  private attentionEventGateIds = new Set<string>();
  /** Pages where the reader already used the hotspot/area (skip ix prompt). */
  private interactedPageIds = new Set<string>();
  /** Pages whose authored interaction goal finished (hotspot goal / area complete). */
  private actionCompletePageIds = new Set<string>();
  /**
   * Per-visible-page gates (`storyVo` / `instructionVo` / `action`) that must
   * all clear before the autoplay page-turn pulse. Empty map = unarmed.
   */
  private pageTurnRegister: PageTurnRegister = new Map();
  /** Page whose instruction VO is currently playing (for per-page gate clear). */
  private instructionPageId: string | null = null;
  /** Trigger for the in-flight instruction VO (idle re-arm after it ends). */
  private instructionTrigger: PageTrigger | null = null;
  /**
   * Host default for instruction idle repeats. `false` disables unless a
   * trigger sets its own `idleRepeatMs`.
   */
  private instructionIdleRepeatMs: number | false = DEFAULT_INSTRUCTION_IDLE_MS;
  /**
   * Armed idle instruction loops (Platypus Idler-style). `remaining` counts
   * down only while VO is not playing and the reader is not mid-interaction
   * reset; fires instruction VO when it hits 0.
   */
  private instructionIdleByPage = new Map<
    string,
    {
      page: StoryPage;
      trigger: PageTrigger;
      repeatMs: number;
      remaining: number;
    }
  >();
  private instructionIdleRaf = 0;
  private instructionIdleLastTick = 0;
  private btnPrev: HTMLButtonElement;
  private btnRead: HTMLButtonElement;
  private btnNext: HTMLButtonElement;
  private chromeHiddenByOptions = false;
  /** Extra zip paths → bytes (fonts/images added by hosts/editors) for packFanci. */
  private extraFiles: Record<string, Uint8Array> = {};
  private defaultFontFamily: string | null = null;
  /** When true, swipe/keyboard/chrome nav and read-aloud are locked (editor overlay). */
  private navLocked = false;
  /** Instance page-game factories (override the global registry). */
  private pageGames = new Map<string, PageGameFactory>();
  private areaSessions: Array<{
    blockId: string;
    pageId: string;
    game: string;
    requireComplete: boolean;
    complete: boolean;
    abort: AbortController;
    handle: PageGameHandle | null;
  }> = [];

  private constructor(
    container: HTMLElement,
    loaded: LoadedStory,
    springroll: SpringrollLike | null,
    readAloudAutoPlay: ReadAloudAutoPlay,
    chromeOptions: StorybookChromeOptions = {},
    flipStyle?: FlipStyleInput,
    flipSpeed?: number,
    layoutMode?: LayoutMode,
    singleBreakpoint?: number,
    pageGames?: Record<string, PageGameFactory>,
    readAloudCaptions = true,
    cueHighlightColor?: string,
    cueReadHighlight = true,
    textTapReadAloud = false,
    instructionIdleRepeatMs: number | false = DEFAULT_INSTRUCTION_IDLE_MS,
  ) {
    this.root = container;
    this.loaded = loaded;
    this.springroll = springroll;
    this.cueHighlightOverride = cueHighlightColor;
    this.readAloudAutoPlay = readAloudAutoPlay;
    this.textTapReadAloud = textTapReadAloud;
    this.readAloudCaptions = readAloudCaptions;
    this.instructionIdleRepeatMs = instructionIdleRepeatMs;
    this.chromeHiddenByOptions = Boolean(chromeOptions.hidden);
    if (pageGames) {
      for (const [id, factory] of Object.entries(pageGames)) {
        this.pageGames.set(id, factory);
      }
    }

    this.element = document.createElement('div');
    this.element.className = 'fc-root';
    this.element.tabIndex = 0;

    this.stage = document.createElement('div');
    this.stage.className = 'fc-stage';

    this.captionsEl = document.createElement('div');
    this.captionsEl.className = 'fc-captions';
    this.captionsEl.setAttribute('aria-live', 'polite');

    const labels = {
      prev: chromeOptions.labels?.prev ?? 'Prev',
      read: chromeOptions.labels?.read ?? 'Read',
      next: chromeOptions.labels?.next ?? 'Next',
    };
    const ariaLabels = {
      prev: chromeOptions.ariaLabels?.prev ?? 'Previous page',
      read: chromeOptions.ariaLabels?.read ?? 'Read aloud',
      next: chromeOptions.ariaLabels?.next ?? 'Next page',
    };

    this.chrome = document.createElement('div');
    this.chrome.className = ['fc-chrome', chromeOptions.className].filter(Boolean).join(' ');
    this.chrome.hidden = Boolean(chromeOptions.hidden);

    this.btnPrev = document.createElement('button');
    this.btnPrev.type = 'button';
    this.btnPrev.className = 'fc-btn fc-btn-prev';
    this.btnPrev.setAttribute('aria-label', ariaLabels.prev);
    setButtonIconContent(this.btnPrev, {
      icon: 'chevron-left',
      label: labels.prev,
      iconOnly: true,
    });

    this.btnRead = document.createElement('button');
    this.btnRead.type = 'button';
    this.btnRead.className = 'fc-btn fc-btn-read';
    this.btnRead.setAttribute('aria-label', ariaLabels.read);
    setButtonIconContent(this.btnRead, {
      icon: 'book-open-page-variant',
      label: labels.read,
      iconOnly: true,
    });

    this.btnNext = document.createElement('button');
    this.btnNext.type = 'button';
    this.btnNext.className = 'fc-btn fc-btn-next';
    this.btnNext.setAttribute('aria-label', ariaLabels.next);
    setButtonIconContent(this.btnNext, {
      icon: 'chevron-right',
      label: labels.next,
      iconOnly: true,
    });

    this.chrome.append(this.btnPrev, this.btnRead, this.btnNext);

    this.spreadView = new SpreadView(
      loaded.story,
      loaded.assets,
      {
        onTapActions: (actions, pageEl, meta) =>
          this.handleTapActions(actions, pageEl, meta),
        textTapReadAloud: this.textTapReadAloud,
        onTextTapReadAloud: (blockId) => this.handleTextTapReadAloud(blockId),
      },
      {
        flipStyle: flipStyle ?? 'default',
        flipSpeed,
      },
    );
    this.pager = new Pager(loaded.story, this.spreadView, {
      mode: layoutMode,
      singleBreakpoint,
    });
    this.readAloud = new ReadAloudPlayer(this.bus);
    this.readAloud.setCueReadHighlight(cueReadHighlight);
    this.readAloud.onComplete(() => this.handleReadAloudComplete());
    this.stage.appendChild(this.spreadView.element);
    this.element.append(this.stage, this.captionsEl, this.chrome);
    this.root.appendChild(this.element);
    this.applyCueHighlightColor();

    this.wireChrome();
    this.wirePager();
    this.wireSpringroll();
    this.wireResize();
    this.unbindSwipe = bindSwipe(this.stage, {
      onSwipeLeft: () => {
        if (!this.isReaderNavBlocked()) void this.next();
      },
      onSwipeRight: () => {
        if (!this.isReaderNavBlocked()) void this.prev();
      },
    });

    this.element.addEventListener('keydown', (event) => {
      if (this.isReaderNavBlocked()) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        void this.next();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        void this.prev();
      } else if (event.key === ' ') {
        event.preventDefault();
        void this.playReadAloud();
      }
    });

    this.captionsEl.hidden = true;
    // Always wire captions: SpringRoll `captionsMuted` gates the bar; clip
    // `captionCues` (embedded SYLT preferred) choose the line text.
    this.readAloud.onCaption((text) => this.applyCaptionLine(text));
    this.readAloud.onEvent((ids) => this.applyAttentionEvents(ids));
  }

  static async create(container: HTMLElement, options: StorybookOptions): Promise<Storybook> {
    registerBuiltInPageGames();
    const features = { ...DEFAULT_FEATURES, ...options.features };
    let springroll = options.springroll ?? null;
    let loadGate: { resolve: () => void } | null = null;

    if (!springroll) {
      const created = await createSpringrollApplication(features);
      if (created) {
        springroll = created.app;
        loadGate = created.loadGate;
        primeSpringrollListeners(springroll);
      }
    }

    const progressListeners: Array<(p: LoadProgress) => void> = [];
    if (options.onProgress) progressListeners.push(options.onProgress);

    const reportProgress = (progress: LoadProgress) => {
      reportSpringrollProgress(springroll, progress);
      for (const fn of progressListeners) fn(progress);
    };

    reportProgress({ stage: 'fetch', progress: 0, detail: 'start' });

    const loaded = await loadStory(options.story, {
      baseUrl: options.baseUrl,
      name: options.storyName,
      onProgress: reportProgress,
    });

    loadGate?.resolve();
    await waitForSpringrollReady(springroll);

    const book = new Storybook(
      container,
      loaded,
      springroll,
      resolveReadAloudAutoPlay(options),
      options.chrome ?? {},
      options.flipStyle,
      options.flipSpeed,
      options.layoutMode,
      options.singleBreakpoint,
      options.pageGames,
      options.readAloudCaptions ?? true,
      options.cueHighlightColor,
      options.cueReadHighlight ?? true,
      options.textTapReadAloud ?? false,
      options.instructionIdleRepeatMs ?? DEFAULT_INSTRUCTION_IDLE_MS,
    );

    book.pager.updateLayout(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
      false,
    );
    book.layoutStage();
    await book.pager.showInitial();
    await book.syncPageGames();
    book.syncChromeNavState();
    book.emit('ready', { story: loaded.story });
    return book;
  }

  get story(): Story {
    return this.loaded.story;
  }

  get assets(): LoadedAssets {
    return this.loaded.assets;
  }

  get baseUrl(): string {
    return this.loaded.baseUrl;
  }

  /** Mutable list of blob URLs owned by the loaded package (hosts may push). */
  get blobUrls(): string[] {
    return this.loaded.blobUrls;
  }

  get layoutMode() {
    return this.pager.layoutMode;
  }

  /** Host preference (`auto`, `responsive`, …) before it resolves to single or two-page. */
  get layoutPreference(): LayoutMode {
    return this.pager.layoutPreference;
  }

  get pageIds(): string[] {
    return this.pager.currentPageIds;
  }

  get spreadIndex(): number {
    return this.pager.currentSpread.index;
  }

  get isNavLocked(): boolean {
    return this.navLocked;
  }

  /** True when editor lock or an incomplete `requireComplete` area blocks turning. */
  private isReaderNavBlocked(): boolean {
    return this.navLocked || this.hasIncompleteAreaGate();
  }

  private hasIncompleteAreaGate(): boolean {
    return isAreaNavGated(this.areaSessions);
  }

  getDefaultFontFamily(): string | null {
    return this.defaultFontFamily;
  }

  setDefaultFontFamily(family: string | null): void {
    this.defaultFontFamily = family;
  }

  getExtraFiles(): Record<string, Uint8Array> {
    return this.extraFiles;
  }

  putExtraFile(path: string, bytes: Uint8Array): void {
    this.extraFiles[path] = bytes;
  }

  /**
   * Lock player navigation (swipe/keys/chrome) for overlay editors.
   * When locked, also hides book chrome unless the host already hid it.
   */
  setNavLocked(locked: boolean): void {
    this.navLocked = locked;
    if (locked) {
      this.readAloud.stop();
      this.chrome.hidden = true;
    } else {
      this.chrome.hidden = this.chromeHiddenByOptions;
      this.syncChromeNavState();
    }
  }

  /** Visible content leaves for overlay editors (Fabric, etc.). */
  getEditableLeaves(): EditableLeaf[] {
    const spread = this.pager.currentSpread;
    return this.spreadView.getEditableLeaves(this.pager.layoutMode, spread).map((leaf) => ({
      side: leaf.side,
      pageIndex: leaf.pageIndex,
      pageId: this.loaded.story.pages[leaf.pageIndex]?.id ?? '',
      slot: leaf.slot,
    }));
  }

  /** The `.fc-spread` book element — host for a spread-wide editor overlay. */
  getSpreadElement(): HTMLElement {
    return this.spreadView.bookEl;
  }

  get bookState() {
    return this.pager.currentBookState;
  }

  /** Left/right content pages for the current spread (`null` = blank leaf). */
  getSpreadPages(): { left: StoryPage | null; right: StoryPage | null } {
    const spread = this.pager.currentSpread;
    const pages = this.loaded.story.pages;
    return {
      left: spread.left.kind === 'page' ? (pages[spread.left.pageIndex] ?? null) : null,
      right: spread.right.kind === 'page' ? (pages[spread.right.pageIndex] ?? null) : null,
    };
  }

  setPageViewsHidden(hidden: boolean): void {
    this.spreadView.setPageViewsHidden(hidden);
  }

  remountCurrent(): void {
    this.spreadView.remountCurrent();
    this.layoutStage();
    void this.syncPageGames();
  }

  on<K extends keyof StorybookEvents>(event: K, fn: Listener<K>): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn as Listener<keyof StorybookEvents>);
    return () => this.listeners.get(event)?.delete(fn as Listener<keyof StorybookEvents>);
  }

  next(): Promise<void> {
    if (this.isReaderNavBlocked()) return Promise.resolve();
    return this.navigate(() => this.pager.next());
  }

  prev(): Promise<void> {
    if (this.isReaderNavBlocked()) return Promise.resolve();
    return this.navigate(() => this.pager.prev());
  }

  goTo(pageId: string, opts?: { force?: boolean }): Promise<void> {
    // Reader chrome locks navigation while editing; editor page list uses force.
    if (!opts?.force && this.isReaderNavBlocked()) return Promise.resolve();
    return this.navigate(() => this.pager.goTo(pageId));
  }

  /** Editor-only. Does not change single vs two-page layout. */
  setStageZoom(zoom: StageZoom): void {
    this.spreadView.setStageZoom(zoom);
    this.stage.classList.toggle('fc-stage-scroll', zoom.mode === 'percent');
    this.stage.classList.toggle('fc-stage-fit-page', zoom.mode === 'fit-page');
    this.layoutStage();
  }

  setLayoutMode(mode: LayoutMode): void {
    this.pager.setLayoutMode(
      mode,
      this.root.clientWidth || window.innerWidth,
      this.root.clientHeight || window.innerHeight,
    );
    this.layoutStage();
    this.syncChromeNavState();
    this.emit('layoutchange', { layoutMode: this.pager.layoutMode });
  }

  setFlipStyle(style: FlipStyleInput): void {
    this.spreadView.setFlipStyle(style);
  }

  setFlipSpeed(speedMs: number): void {
    this.spreadView.setFlipSpeed(speedMs);
  }

  playReadAloud(): Promise<void> {
    if (this.navLocked) return Promise.resolve();
    const clips = this.buildReadAloudClips();
    this.bookAdvanceArmed = this.readAloudAutoPlay === 'book';
    this.armPageTurnRegister();
    this.readAloudPhase = 'story';
    if (clips.length === 0) {
      this.handleReadAloudComplete();
      return Promise.resolve();
    }
    return this.readAloud.playSequence(clips);
  }

  pause(): void {
    this.readAloud.pause();
    this.bus.setPaused(true);
  }

  resume(): void {
    this.bus.setPaused(false);
    this.readAloud.resume();
  }

  /** Replace the loaded story from a File / URL / Story object. */
  async replaceStory(source: StorySource | Story, storyName?: string): Promise<void> {
    this.readAloudPhase = 'idle';
    this.clearPageTriggers();
    this.readAloud.stop();
    const previous = this.loaded;
    const loaded = await loadStory(source, {
      name: storyName ?? (source instanceof File ? source.name : undefined),
    });
    revokeLoadedStory(previous);

    this.loaded = loaded;
    this.extraFiles = {};
    this.defaultFontFamily = null;

    this.spreadView.setLoaded(loaded.story, loaded.assets);
    this.pager.replaceStory(loaded.story, loaded.story.pages[0]?.id ?? null);
    this.applyCueHighlightColor();
    this.layoutStage();
    await this.syncPageGames();
    this.syncChromeNavState();
    this.emit('ready', { story: loaded.story });
  }

  /**
   * Override or clear the VO cue highlight color at runtime.
   * Pass `null` to fall back to story `cueHighlightColor` / CSS defaults.
   */
  setCueHighlightColor(color: string | null): void {
    this.cueHighlightOverride = color ?? undefined;
    this.applyCueHighlightColor();
  }

  /** Soft-highlight already-spoken in-page cues (`.is-read`). Default true. */
  setCueReadHighlight(enabled: boolean): void {
    this.readAloud.setCueReadHighlight(enabled);
  }

  getReadAloudAutoPlay(): ReadAloudAutoPlay {
    return this.readAloudAutoPlay;
  }

  setReadAloudAutoPlay(mode: ReadAloudAutoPlay): void {
    this.readAloudAutoPlay = mode;
    this.syncAutoplayToggleClasses();
    this.syncPageTurnPulse();
  }

  setTextTapReadAloud(enabled: boolean): void {
    this.textTapReadAloud = enabled;
    this.spreadView.setPageHandlers({
        onTapActions: (actions, pageEl, meta) =>
          this.handleTapActions(actions, pageEl, meta),
      textTapReadAloud: this.textTapReadAloud,
      onTextTapReadAloud: (blockId) => this.handleTextTapReadAloud(blockId),
    });
    this.spreadView.remountCurrent();
    this.layoutStage();
    this.syncAutoplayToggleClasses();
    this.syncPageTurnPulse();
  }

  /** Open a `.fanci` File (validates extension/MIME). */
  async openFanciFile(file: File): Promise<void> {
    if (!isFanciFile(file)) {
      throw new Error(`Expected a .fanci file, got ${file.name}`);
    }
    await this.replaceStory(file, file.name);
  }

  /** Open a `.fanci` or `.epub` File (EPUB imports as a Story subset). */
  async openBookFile(file: File): Promise<void> {
    if (!isBookPackageFile(file)) {
      throw new Error(`Expected a .fanci or .epub file, got ${file.name}`);
    }
    await this.replaceStory(file, file.name);
  }

  /**
   * Open an already-unpacked `.fanci` package (path → bytes).
   * Used for folder drops so hosts skip zip↔unzip.
   */
  async openFanciEntries(
    entries: ZipEntries | Record<string, Uint8Array>,
    name?: string,
  ): Promise<void> {
    const map: ZipEntries =
      entries instanceof Map ? entries : new Map(Object.entries(entries));
    if (!isFanciZip(map)) {
      throw new Error('Invalid .fanci package: missing story.json');
    }
    this.readAloudPhase = 'idle';
    this.clearPageTriggers();
    this.readAloud.stop();
    const previous = this.loaded;
    const loaded = await loadStoryFromEntries(map, { name });
    revokeLoadedStory(previous);

    this.loaded = loaded;
    this.extraFiles = {};
    this.defaultFontFamily = null;

    this.spreadView.setLoaded(loaded.story, loaded.assets);
    this.pager.replaceStory(loaded.story, loaded.story.pages[0]?.id ?? null);
    this.applyCueHighlightColor();
    this.layoutStage();
    await this.syncPageGames();
    this.syncChromeNavState();
    this.emit('ready', { story: loaded.story });
  }

  /** Replace a page in-place and remount the current spread. */
  async updatePage(page: StoryPage): Promise<void> {
    const index = this.loaded.story.pages.findIndex((p) => p.id === page.id);
    if (index < 0) return;
    this.loaded.story.pages[index] = page;
    this.spreadView.setStory(this.loaded.story);
    this.spreadView.remountCurrent();
    this.layoutStage();
  }

  async setPages(pages: StoryPage[], preferPageId?: string | null): Promise<void> {
    this.loaded.story.pages = pages;
    this.spreadView.setStory(this.loaded.story);
    this.pager.rebuildFromStory(preferPageId ?? this.pager.currentPageIds[0] ?? null);
    this.layoutStage();
    this.syncChromeNavState();
  }

  async addPage(): Promise<StoryPage> {
    const page = createBlankPage(this.loaded.story);
    this.loaded.story.pages.push(page);
    this.spreadView.setStory(this.loaded.story);
    this.pager.rebuildFromStory(page.id);
    this.layoutStage();
    this.syncChromeNavState();
    return page;
  }

  async removePage(pageId: string): Promise<void> {
    if (this.loaded.story.pages.length <= 1) return;
    const idx = this.loaded.story.pages.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    this.loaded.story.pages.splice(idx, 1);
    const prefer =
      this.loaded.story.pages[Math.min(idx, this.loaded.story.pages.length - 1)]?.id ?? null;
    this.spreadView.setStory(this.loaded.story);
    this.pager.rebuildFromStory(prefer);
    this.layoutStage();
    this.syncChromeNavState();
  }

  async reorderPages(fromIndex: number, toIndex: number): Promise<void> {
    const pages = this.loaded.story.pages;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= pages.length ||
      toIndex >= pages.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const [moved] = pages.splice(fromIndex, 1);
    if (!moved) return;
    pages.splice(toIndex, 0, moved);
    this.spreadView.setStory(this.loaded.story);
    this.pager.rebuildFromStory(moved.id);
    this.layoutStage();
    this.syncChromeNavState();
  }

  async setFrontCover(enabled: boolean): Promise<void> {
    this.loaded.story.frontCover = enabled;
    this.spreadView.setStory(this.loaded.story);
    this.pager.rebuildFromStory(this.pager.currentPageIds[0] ?? null);
    this.layoutStage();
    this.syncChromeNavState();
  }

  async setBackCover(enabled: boolean): Promise<void> {
    this.loaded.story.backCover = enabled;
    this.spreadView.setStory(this.loaded.story);
    this.pager.rebuildFromStory(this.pager.currentPageIds[0] ?? null);
    this.layoutStage();
    this.syncChromeNavState();
  }

  async setHardback(enabled: boolean): Promise<void> {
    this.loaded.story.hardback = enabled;
    this.spreadView.setStory(this.loaded.story);
    this.layoutStage();
  }

  /** Apply a font family to every text block in the story. */
  applyFontToAllText(family: string): void {
    this.defaultFontFamily = family;
    for (const page of this.loaded.story.pages) {
      for (const block of page.blocks) {
        if (block.type === 'text') {
          block.style = { ...block.style, fontFamily: family };
        }
      }
    }
  }

  async packToBlob(): Promise<Blob> {
    return packFanci(this.loaded.story, {
      baseUrl: this.loaded.baseUrl,
      files: { ...this.extraFiles },
    });
  }

  /**
   * Fixed-layout EPUB for other readers. By default also embeds
   * `OEBPS/fancifully/` (full story; shared Images/Fonts). Pass
   * `{ includeFancifully: false }` for a spine-only package.
   */
  async packEpubToBlob(options?: PackEpubOptions): Promise<Blob> {
    return packEpub(this.loaded.story, {
      baseUrl: this.loaded.baseUrl,
      files: { ...this.extraFiles },
      includeFancifully: true,
      ...options,
    });
  }

  async downloadFanci(filename?: string): Promise<void> {
    const name = filename ?? `${this.loaded.story.id || 'story'}.fanci`;
    const blob = await this.packToBlob();
    downloadBlob(blob, name.endsWith('.fanci') ? name : `${name}.fanci`);
  }

  async downloadEpub(filename?: string, options?: PackEpubOptions): Promise<void> {
    const name = filename ?? `${this.loaded.story.id || 'story'}.epub`;
    const blob = await this.packEpubToBlob(options);
    downloadBlob(blob, name.endsWith('.epub') ? name : `${name}.epub`);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearPageTriggers();
    this.teardownPageGames();
    this.readAloud.destroy();
    for (const el of this.tapAudioElements) {
      el.pause();
      this.bus.unregister(el);
    }
    this.tapAudioElements.clear();
    this.bindings?.destroy();
    this.unbindSwipe?.();
    this.resizeObserver?.disconnect();
    this.spreadView.destroy();
    this.element.remove();
    this.listeners.clear();
    revokeLoadedStory(this.loaded);
  }

  private async navigate(action: () => Promise<void>): Promise<void> {
    this.bookAdvanceArmed = false;
    this.readAloudPhase = 'idle';
    this.clearPageTriggers();
    this.readAloud.stop();
    await action();
    this.layoutStage();
  }

  /** Resolve host override → story field → CSS defaults for cue highlight vars. */
  private applyCueHighlightColor(): void {
    const color =
      this.cueHighlightOverride?.trim() ||
      this.loaded.story.cueHighlightColor?.trim() ||
      '';
    if (!color) {
      this.element.style.removeProperty('--fc-cue-active-bg');
      this.element.style.removeProperty('--fc-cue-read-bg');
      return;
    }
    this.element.style.setProperty('--fc-cue-active-bg', color);
    this.element.style.setProperty(
      '--fc-cue-read-bg',
      `color-mix(in srgb, ${color} 40%, transparent)`,
    );
  }

  private wireChrome(): void {
    this.btnPrev.addEventListener('click', () => void this.prev());
    this.btnNext.addEventListener('click', () => void this.next());
    this.btnRead.addEventListener('click', () => void this.playReadAloud());
  }

  private syncChromeNavState(): void {
    const gated = this.hasIncompleteAreaGate();
    const canPrev = this.pager.canPrev && !gated && !this.navLocked;
    const canNext = this.pager.canNext && !gated && !this.navLocked;
    this.btnPrev.disabled = !canPrev;
    this.btnNext.disabled = !canNext;
    this.btnPrev.classList.toggle('is-disabled', !canPrev);
    this.btnNext.classList.toggle('is-disabled', !canNext);
    this.btnPrev.setAttribute('aria-disabled', String(!canPrev));
    this.btnNext.setAttribute('aria-disabled', String(!canNext));
    this.syncPageTurnPulse();
  }

  /**
   * Pulse the next control when autoplay is on and every visible page has
   * cleared its readiness register (story VO, instruction VO if any, action).
   */
  private syncPageTurnPulse(): void {
    const autoplayOn =
      this.readAloudAutoPlay === 'page' || this.readAloudAutoPlay === 'book';
    const canNext =
      this.pager.canNext && !this.hasIncompleteAreaGate() && !this.navLocked;
    const registerReady = isPageTurnRegisterReady(this.pageTurnRegister);
    const show =
      autoplayOn &&
      canNext &&
      registerReady &&
      !this.readAloud.isPlaying();
    this.btnNext.classList.toggle('fc-page-turn-pulse', show);
    if (registerReady) this.tryBookAdvance();
  }

  /** Arm per-page gates for the current spread when autoplay will drive VO. */
  private armPageTurnRegister(): void {
    if (this.readAloudAutoPlay !== 'page' && this.readAloudAutoPlay !== 'book') {
      this.pageTurnRegister = new Map();
      this.syncPageTurnPulse();
      return;
    }
    this.pageTurnRegister = createPageTurnRegister(
      this.visibleStoryPages(),
      this.readAloudAutoPlay,
    );
    // Preserve completions / early interactions across a mid-page Read replay.
    for (const pageId of this.actionCompletePageIds) {
      satisfyPageTurnGate(this.pageTurnRegister, pageId, 'action');
    }
    for (const pageId of this.interactedPageIds) {
      satisfyPageTurnGate(this.pageTurnRegister, pageId, 'instructionVo');
    }
    this.syncPageTurnPulse();
  }

  private markPageActionComplete(pageId: string): void {
    if (!pageId) return;
    this.actionCompletePageIds.add(pageId);
    satisfyPageTurnGate(this.pageTurnRegister, pageId, 'action');
    this.clearInstructionIdle(pageId);
    this.syncPageTurnPulse();
  }

  private wirePager(): void {
    this.pager.on('pagechange', (payload) => {
      void this.syncPageGames().then(() => {
        this.syncChromeNavState();
        this.syncAutoplayToggleClasses();
        this.clearPageTriggers();
        this.armPageEnterTriggers();
        this.emit('pagechange', payload);
        if (
          (this.readAloudAutoPlay === 'page' || this.readAloudAutoPlay === 'book') &&
          !this.navLocked
        ) {
          void this.playReadAloud();
        }
      });
    });
    this.pager.on('layoutchange', (payload) => {
      this.bookAdvanceArmed = false;
      this.readAloudPhase = 'idle';
      this.clearPageTriggers();
      this.readAloud.stop();
      this.layoutStage();
      void this.syncPageGames().then(() => {
        this.syncChromeNavState();
        this.syncAutoplayToggleClasses();
        this.emit('layoutchange', payload);
      });
    });
  }

  private wireSpringroll(): void {
    this.bindings = bindApplication(this.springroll, this.bus, {
      onCaptionsMuted: (muted) => this.readAloud.setCaptionsMuted(muted),
      onPause: (paused) => {
        if (paused) this.readAloud.pause();
        else this.readAloud.resume();
      },
    });
  }

  private wireResize(): void {
    const onResize = () => {
      this.pager.updateLayout(
        this.root.clientWidth || window.innerWidth,
        this.root.clientHeight || window.innerHeight,
      );
      this.layoutStage();
    };
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(onResize);
      this.resizeObserver.observe(this.root);
    } else {
      window.addEventListener('resize', onResize);
    }
  }

  private layoutStage(): void {
    const width = this.stage.clientWidth || this.root.clientWidth || window.innerWidth;
    let height = this.stage.clientHeight || Math.max(320, this.root.clientHeight - 64);
    this.spreadView.updateStageSize(
      width,
      height,
      this.pager.layoutMode,
      this.pager.currentSpread,
    );
    // Fit page can be wider than the stage. The horizontal scrollbar then
    // shrinks the content box, so measure once more and center in that height.
    if (this.stage.classList.contains('fc-stage-fit-page')) {
      const fitted = this.stage.clientHeight;
      if (fitted > 0 && fitted !== height) {
        height = fitted;
        this.spreadView.updateStageSize(
          width,
          height,
          this.pager.layoutMode,
          this.pager.currentSpread,
        );
      }
    }
  }

  private visibleLeaves() {
    const mode = this.pager.layoutMode;
    const spread = this.pager.currentSpread;
    const bookState = this.pager.currentBookState;

    let leaves = [spread.left, spread.right];
    if (bookState === 'closed-front') {
      leaves = [spread.left];
    } else if (bookState === 'closed-back') {
      leaves = [spread.right];
    } else if (mode !== 'two-page') {
      leaves =
        spread.left.kind === 'blank'
          ? [spread.right]
          : spread.right.kind === 'blank'
            ? [spread.left]
            : [spread.left];
    }
    return leaves;
  }

  private buildReadAloudClips(): ReadAloudClip[] {
    const clips: ReadAloudClip[] = [];
    for (const leaf of this.visibleLeaves()) {
      if (leaf.kind !== 'page') continue;
      const page = this.loaded.story.pages[leaf.pageIndex];
      if (!page) continue;
      clips.push(...this.buildPageReadAloudClips(page));
    }
    return clips;
  }

  private buildPageReadAloudClips(page: StoryPage): ReadAloudClip[] {
    const pageEl = this.spreadView.getPageElement(page.id);
    const textVo = page.blocks
      .map((block, index) => ({ block, index }))
      .filter(
        (entry): entry is { block: Extract<(typeof page.blocks)[number], { type: 'text' }>; index: number } =>
          entry.block.type === 'text' && Boolean(entry.block.readAloud),
      )
      .sort((a, b) => {
        const ao = a.block.voOrder ?? a.index;
        const bo = b.block.voOrder ?? b.index;
        return ao - bo;
      });

    if (textVo.length > 0) {
      const clips: ReadAloudClip[] = [];
      for (const { block } of textVo) {
        const spec = block.readAloud!;
        const audioMeta = this.loaded.assets.audioUrls.get(spec.audio);
        if (!audioMeta) continue;
        const root =
          pageEl?.querySelector(`[data-block-id="${block.id.replace(/"/g, '\\"')}"]`) ??
          pageEl;
        const cues = this.resolveCues(spec.cues);
        clips.push({
          url: audioMeta.url,
          channel: audioMeta.channel,
          cues,
          captionCues: this.resolveCaptionCues(audioMeta.captionCues, cues, 'story'),
          root,
          blockId: block.id,
        });
      }
      return clips;
    }

    if (!page.readAloud) return [];
    const audioMeta = this.loaded.assets.audioUrls.get(page.readAloud.audio);
    if (!audioMeta) return [];
    const cues = this.resolveCues(page.readAloud.cues);
    return [
      {
        url: audioMeta.url,
        channel: audioMeta.channel,
        cues,
        captionCues: this.resolveCaptionCues(audioMeta.captionCues, cues, 'story'),
        root: pageEl,
      },
    ];
  }

  private resolveCues(cues: string | Cue[] | undefined): Cue[] {
    if (!cues) return [];
    if (Array.isArray(cues)) return cues;
    return this.loaded.assets.cues.get(cues) ?? [];
  }

  private handleTextTapReadAloud(blockId: string): void {
    if (this.navLocked || !this.textTapReadAloud) return;
    if (this.readAloud.isPlaying() && this.readAloud.getPlayingBlockId() === blockId) {
      this.bookAdvanceArmed = false;
      this.readAloudPhase = 'idle';
      this.readAloud.stop();
      return;
    }
    const clip = this.buildReadAloudClips().find((c) => c.blockId === blockId);
    if (!clip) return;
    this.bookAdvanceArmed = false;
    this.readAloudPhase = 'idle';
    void this.readAloud.playSequence([clip]);
  }

  private handleReadAloudComplete(): void {
    if (this.readAloudPhase === 'instruction') {
      this.readAloudPhase = 'idle';
      this.emit('voend', { phase: 'instruction' });
      const pageId = this.instructionPageId;
      const trigger = this.instructionTrigger;
      if (pageId) {
        satisfyPageTurnGate(this.pageTurnRegister, pageId, 'instructionVo');
        this.instructionPageId = null;
      } else {
        satisfyPageTurnGateAll(this.pageTurnRegister, 'instructionVo');
      }
      this.instructionTrigger = null;
      this.syncPageTurnPulse();
      if (pageId && trigger) {
        const page = this.loaded.story.pages.find((p) => p.id === pageId);
        if (page) this.armInstructionIdle(page, trigger);
      }
      return;
    }
    if (this.readAloudPhase === 'story') {
      this.readAloudPhase = 'idle';
      this.emit('voend', { phase: 'story' });
      satisfyPageTurnGateAll(this.pageTurnRegister, 'storyVo');
      this.scheduleAfterReadAloudTriggers();
      return;
    }
  }

  private tryBookAdvance(): void {
    if (!this.bookAdvanceArmed) return;
    if (this.readAloudAutoPlay !== 'book' || this.navLocked) return;
    if (this.hasIncompleteAreaGate() || !this.pager.canNext) return;
    if (!isPageTurnRegisterReady(this.pageTurnRegister)) return;
    if (this.readAloud.isPlaying()) return;
    this.bookAdvanceArmed = false;
    void this.next();
  }

  private visibleStoryPages(): StoryPage[] {
    const pages: StoryPage[] = [];
    for (const leaf of this.visibleLeaves()) {
      if (leaf.kind !== 'page') continue;
      const page = this.loaded.story.pages[leaf.pageIndex];
      if (page) pages.push(page);
    }
    return pages;
  }

  private clearPageTriggers(): void {
    for (const timer of this.triggerTimers) clearTimeout(timer);
    this.triggerTimers = [];
    this.interactedPageIds.clear();
    this.actionCompletePageIds.clear();
    this.pageTurnRegister = new Map();
    this.instructionPageId = null;
    this.instructionTrigger = null;
    this.clearAllInstructionIdle();
    this.clearAttention();
    this.btnNext.classList.remove('fc-page-turn-pulse');
  }

  private markPageInteracted(pageId: string): void {
    if (!pageId) return;
    this.interactedPageIds.add(pageId);
    // Instructional VO will not play after the reader already acted.
    satisfyPageTurnGate(this.pageTurnRegister, pageId, 'instructionVo');
    // Any interaction resets the idle countdown (Platypus Idler-style).
    this.resetInstructionIdle(pageId);
    this.syncPageTurnPulse();
  }

  private clearInstructionIdle(pageId: string): void {
    this.instructionIdleByPage.delete(pageId);
    if (this.instructionIdleByPage.size === 0) this.stopInstructionIdleTicker();
  }

  private clearAllInstructionIdle(): void {
    this.instructionIdleByPage.clear();
    this.stopInstructionIdleTicker();
  }

  /**
   * Arm / re-arm idle instruction VO for a page while its action is incomplete.
   */
  private armInstructionIdle(page: StoryPage, trigger: PageTrigger): void {
    if (!trigger.readAloud) return;
    if (!pageRequiresAction(page)) return;
    if (this.actionCompletePageIds.has(page.id)) {
      this.clearInstructionIdle(page.id);
      return;
    }
    const repeatMs = resolveInstructionIdleMs(
      trigger,
      this.instructionIdleRepeatMs,
    );
    if (repeatMs === false) {
      this.clearInstructionIdle(page.id);
      return;
    }
    this.instructionIdleByPage.set(page.id, {
      page,
      trigger,
      repeatMs,
      remaining: repeatMs,
    });
    this.startInstructionIdleTicker();
  }

  private resetInstructionIdle(pageId: string): void {
    const entry = this.instructionIdleByPage.get(pageId);
    if (!entry) return;
    if (this.actionCompletePageIds.has(pageId)) {
      this.clearInstructionIdle(pageId);
      return;
    }
    entry.remaining = entry.repeatMs;
  }

  private startInstructionIdleTicker(): void {
    if (this.instructionIdleRaf) return;
    this.instructionIdleLastTick = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) {
        this.stopInstructionIdleTicker();
        return;
      }
      const delta = now - this.instructionIdleLastTick;
      this.instructionIdleLastTick = now;
      this.tickInstructionIdle(delta);
      if (this.instructionIdleByPage.size === 0) {
        this.stopInstructionIdleTicker();
        return;
      }
      this.instructionIdleRaf = requestAnimationFrame(tick);
    };
    this.instructionIdleRaf = requestAnimationFrame(tick);
  }

  private stopInstructionIdleTicker(): void {
    if (!this.instructionIdleRaf) return;
    cancelAnimationFrame(this.instructionIdleRaf);
    this.instructionIdleRaf = 0;
  }

  /**
   * Platypus Idler: only count down while quiet (no VO). Interaction resets
   * via {@link resetInstructionIdle}. Pause does not block forever — VO can
   * still be prompted when SpringRoll pause is sticky in local hosts.
   */
  private tickInstructionIdle(deltaMs: number): void {
    if (this.navLocked) return;
    const voPlaying = this.readAloud.isPlaying();
    for (const [pageId, entry] of [...this.instructionIdleByPage]) {
      if (this.actionCompletePageIds.has(pageId)) {
        this.clearInstructionIdle(pageId);
        continue;
      }
      if (voPlaying) {
        // Hold at full interval while any VO plays (story or instruction).
        entry.remaining = entry.repeatMs;
        continue;
      }
      entry.remaining -= deltaMs;
      if (entry.remaining > 0) continue;
      entry.remaining = entry.repeatMs;
      void this.playInstructionReadAloud(entry.page, entry.trigger);
    }
  }

  private clearAttention(): void {
    this.attentionEventGateIds.clear();
    this.element.querySelectorAll('.fc-attention-art').forEach((el) => el.remove());
    for (const className of this.attentionClassNames) {
      this.element.querySelectorAll(`.${CSS.escape(className)}`).forEach((el) => {
        el.classList.remove(className);
      });
    }
    this.attentionClassNames.clear();
  }

  /** Show/hide event-gated attention-art layers by item id. */
  private applyAttentionEvents(activeIds: string[]): void {
    if (this.attentionEventGateIds.size === 0) return;
    const active = new Set(activeIds);
    this.element.querySelectorAll('.fc-attention-art[data-attention-id]').forEach((node) => {
      const el = node as HTMLElement;
      const id = el.dataset.attentionId;
      if (!id || !this.attentionEventGateIds.has(id)) return;
      el.hidden = !active.has(id);
      el.classList.toggle('is-event-off', el.hidden);
    });
  }

  private armPageEnterTriggers(): void {
    for (const page of this.visibleStoryPages()) {
      for (const trigger of page.triggers ?? []) {
        if (trigger.when !== 'pageEnter') continue;
        if (!triggerMatchesAutoPlay(trigger, this.readAloudAutoPlay)) continue;
        const delay = trigger.delayMs ?? 0;
        const timer = setTimeout(() => {
          if (this.destroyed || this.navLocked) return;
          this.fireTrigger(page, trigger);
        }, delay);
        this.triggerTimers.push(timer);
      }
    }
  }

  private scheduleAfterReadAloudTriggers(): void {
    const matching: Array<{ page: StoryPage; trigger: PageTrigger }> = [];
    for (const page of this.visibleStoryPages()) {
      for (const trigger of page.triggers ?? []) {
        if (trigger.when !== 'afterReadAloud') continue;
        if (!triggerMatchesAutoPlay(trigger, this.readAloudAutoPlay)) continue;
        matching.push({ page, trigger });
      }
    }

    // Already-interacted pages skip instructional VO — waive that gate now.
    for (const { page } of matching) {
      if (this.interactedPageIds.has(page.id)) {
        satisfyPageTurnGate(this.pageTurnRegister, page.id, 'instructionVo');
      }
    }

    const pending = filterTriggersForUnmetInteraction(
      matching,
      this.interactedPageIds,
    );

    if (pending.length === 0) {
      satisfyPageTurnGateAll(this.pageTurnRegister, 'instructionVo');
      this.syncPageTurnPulse();
      // Early interaction skipped the prompt — still idle-hint if action remains.
      for (const { page, trigger } of matching) {
        if (trigger.readAloud) this.armInstructionIdle(page, trigger);
      }
      return;
    }

    let hasInstruction = false;
    let maxDelay = 0;
    for (const { page, trigger } of pending) {
      if (trigger.readAloud) hasInstruction = true;
      const delay = trigger.delayMs ?? 0;
      maxDelay = Math.max(maxDelay, delay);
      const timer = setTimeout(() => {
        if (this.destroyed || this.navLocked) return;
        this.fireTrigger(page, trigger);
      }, delay);
      this.triggerTimers.push(timer);
    }

    if (!hasInstruction) {
      const timer = setTimeout(() => {
        satisfyPageTurnGateAll(this.pageTurnRegister, 'instructionVo');
        this.syncPageTurnPulse();
      }, maxDelay);
      this.triggerTimers.push(timer);
    } else {
      this.syncPageTurnPulse();
    }
  }

  private fireTrigger(page: StoryPage, trigger: PageTrigger): void {
    // Race: interaction during delay after story VO (or before pageEnter hint).
    if (this.interactedPageIds.has(page.id)) {
      if (trigger.readAloud) {
        satisfyPageTurnGate(this.pageTurnRegister, page.id, 'instructionVo');
        this.syncPageTurnPulse();
        this.armInstructionIdle(page, trigger);
      }
      return;
    }
    // Gate event-driven art before first paint so spots don't flash on.
    this.attentionEventGateIds = eventGateIds(
      this.resolveCues(trigger.readAloud?.events),
    );
    if (trigger.highlight) {
      this.applyAttention(page, trigger);
    }
    if (trigger.readAloud) {
      void this.playInstructionReadAloud(page, trigger);
    }
  }

  private applyAttention(page: StoryPage, trigger: PageTrigger, eventGatedIds?: Set<string>): void {
    const pageEl = this.spreadView.getPageElement(page.id);
    if (!pageEl) return;

    const gated = eventGatedIds ?? this.attentionEventGateIds;
    const mode = trigger.highlight?.mode ?? 'rect';
    if (mode === 'art') {
      const layers = resolveAttentionArtLayers(trigger);
      if (layers.length > 0) {
        pageEl.querySelectorAll('.fc-attention-art').forEach((el) => el.remove());
        // When attention targets an area, mount posed layers inside that area's
        // game board so item zIndex can sit directly under paired pieces.
        const mountEl = attentionArtMount(page, pageEl, trigger) ?? pageEl;
        let placed = 0;
        for (const layer of layers) {
          const img = this.loaded.assets.images.get(layer.asset);
          if (!img?.src) continue;
          const overlay = document.createElement('img');
          overlay.className = 'fc-attention-art';
          overlay.alt = '';
          overlay.draggable = false;
          overlay.src = img.src;
          if (layer.id) overlay.dataset.attentionId = layer.id;
          const eventGated = Boolean(layer.id && gated.has(layer.id));
          if (eventGated) {
            overlay.hidden = true;
            overlay.classList.add('is-event-off');
          }
          if (layer.layout) {
            overlay.classList.add('fc-attention-art--posed');
            applyLayout(overlay, layer.layout);
            applyZIndex(overlay, layer.zIndex ?? 3);
          } else {
            applyZIndex(overlay, layer.zIndex);
          }
          mountEl.append(overlay);
          placed += 1;
        }
        if (placed > 0) return;
      }
      // Missing art asset — fall through to rect pulse.
    }

    const className = resolveHighlightClassName(trigger);
    const targets = resolveHighlightTargets(page, trigger);
    for (const id of targets) {
      const el = pageEl.querySelector(`[data-block-id="${id.replace(/"/g, '\\"')}"]`);
      if (!el) continue;
      el.classList.add(className);
      this.attentionClassNames.add(className);
    }
  }

  private async playInstructionReadAloud(
    page: StoryPage,
    trigger: PageTrigger,
  ): Promise<void> {
    const spec = trigger.readAloud;
    if (!spec) return;
    const audioMeta = this.loaded.assets.audioUrls.get(spec.audio);
    if (!audioMeta) {
      satisfyPageTurnGate(this.pageTurnRegister, page.id, 'instructionVo');
      this.syncPageTurnPulse();
      this.armInstructionIdle(page, trigger);
      return;
    }
    // Ticker holds remaining while VO plays; no timer to clear.
    this.instructionPageId = page.id;
    this.instructionTrigger = trigger;
    this.readAloudPhase = 'instruction';
    this.syncPageTurnPulse();
    // Captions-only: no `root`, so word cues never drive in-book `.fc-cue`.
    // Prefer embedded SYLT line CC; sidecar `-ix.vtt` remains a soft fallback.
    const cues = this.resolveCues(spec.cues);
    const eventCues = this.resolveCues(spec.events);
    this.attentionEventGateIds = eventGateIds(eventCues);
    // Remount attention so event-gated layers start hidden before VO playhead.
    if (trigger.highlight && this.attentionEventGateIds.size > 0) {
      this.applyAttention(page, trigger, this.attentionEventGateIds);
    }
    await this.readAloud.playSequence([
      {
        url: audioMeta.url,
        channel: audioMeta.channel,
        cues,
        captionCues: this.resolveCaptionCues(audioMeta.captionCues, cues, 'instruction'),
        eventCues,
        root: null,
      },
    ]);
  }

  /**
   * Prefer embedded MP3 SYLT line captions.
   * Story: only when `readAloudCaptions` is on (else in-page highlight only).
   * Instruction: always (sidecar cues as fallback when no SYLT).
   */
  private resolveCaptionCues(
    embedded: Cue[] | undefined,
    clipCues: Cue[],
    phase: 'story' | 'instruction',
  ): Cue[] {
    if (phase === 'story' && !this.readAloudCaptions) return [];
    if (embedded && embedded.length > 0) return embedded;
    return clipCues;
  }

  /** Update `.fc-captions` from the caption cue stream (SpringRoll mute clears via player). */
  private applyCaptionLine(text: string | null): void {
    this.captionsEl.textContent = text ?? '';
    this.captionsEl.hidden = !text;
  }

  private syncAutoplayToggleClasses(): void {
    const off = this.readAloudAutoPlay === 'off';
    this.element.querySelectorAll('[data-block-id]').forEach((el) => {
      if (!(el instanceof HTMLElement)) return;
      // Hotspots that can toggle autoplay get a mirrored off state for CSS.
      const isToggle = el.classList.contains('fc-block-hotspot');
      if (!isToggle) return;
      // Only mark hotspots that declare the toggle action in story data.
      const pageId = el.closest('.fc-page')?.getAttribute('data-page-id');
      const page = this.loaded.story.pages.find((p) => p.id === pageId);
      const block = page?.blocks.find((b) => b.id === el.dataset.blockId);
      if (!block || block.type !== 'hotspot') return;
      const hasToggle = [...(block.onTap ?? []), ...(block.onComplete ?? [])].some(
        (a) => 'toggleReadAloudAutoPlay' in a,
      );
      if (!hasToggle) return;
      el.classList.toggle('is-autoplay-off', off);
    });
  }

  private handleTapActions(
    actions: TapAction[],
    pageEl: HTMLElement,
    meta?: HotspotTapMeta,
  ): void {
    if (this.navLocked) return;
    const pageId = pageEl.getAttribute('data-page-id');
    if (pageId) this.markPageInteracted(pageId);
    if (pageId && meta?.goalComplete) this.markPageActionComplete(pageId);
    this.clearAttention();
    for (const action of actions) {
      if ('play' in action) {
        const meta = this.loaded.assets.audioUrls.get(action.play);
        if (!meta) continue;
        this.playTapAudio(meta.url, meta.channel);
      } else if ('toggleClass' in action) {
        this.applyClassAction(pageEl, action.toggleClass, 'toggle');
      } else if ('addClass' in action) {
        this.applyClassAction(pageEl, action.addClass, 'add');
      } else if ('removeClass' in action) {
        this.applyClassAction(pageEl, action.removeClass, 'remove');
      } else if ('replayClass' in action) {
        this.applyClassAction(pageEl, action.replayClass, 'replay');
      } else if ('setAsset' in action) {
        this.applySetAsset(pageEl, action.setAsset);
      } else if ('toggleReadAloudAutoPlay' in action) {
        const modes = action.toggleReadAloudAutoPlay;
        if (modes.length < 2) continue;
        const idx = modes.indexOf(this.readAloudAutoPlay);
        const next = modes[(idx >= 0 ? idx + 1 : 0) % modes.length]!;
        this.setReadAloudAutoPlay(next);
      }
    }
  }

  private applySetAsset(
    pageEl: HTMLElement,
    spec: { target: string; asset: string },
  ): void {
    const target = pageEl.querySelector(`[data-block-id="${spec.target.replace(/"/g, '\\"')}"]`);
    if (!(target instanceof HTMLElement)) return;
    const img = target.matches('img')
      ? target
      : target.querySelector('img');
    if (!(img instanceof HTMLImageElement)) return;
    const loaded = this.loaded.assets.images.get(spec.asset);
    if (!loaded?.src) return;
    img.src = loaded.src;
    target.dataset.asset = spec.asset;
  }

  private playTapAudio(url: string, channel: AudioChannel): void {
    const el = new Audio(url);
    this.tapAudioElements.add(el);
    this.bus.register(el, channel);
    const cleanup = () => {
      this.tapAudioElements.delete(el);
      this.bus.unregister(el);
      el.removeEventListener('ended', cleanup);
      el.removeEventListener('error', cleanup);
    };
    el.addEventListener('ended', cleanup);
    el.addEventListener('error', cleanup);
    void el.play().catch(() => cleanup());
  }

  private applyClassAction(
    pageEl: HTMLElement,
    spec: { target: string; className: string },
    mode: 'toggle' | 'add' | 'remove' | 'replay',
  ): void {
    const target = pageEl.querySelector(`[data-block-id="${spec.target}"]`);
    if (!target) return;
    if (mode === 'toggle') {
      target.classList.toggle(spec.className);
      return;
    }
    if (mode === 'add') {
      target.classList.add(spec.className);
      return;
    }
    if (mode === 'remove') {
      target.classList.remove(spec.className);
      return;
    }
    target.classList.remove(spec.className);
    requestAnimationFrame(() => {
      target.classList.add(spec.className);
    });
  }

  private resolvePageGame(id: string): PageGameFactory | undefined {
    return this.pageGames.get(id) ?? getRegisteredPageGame(id);
  }

  private teardownPageGames(): void {
    for (const session of this.areaSessions) {
      session.abort.abort();
      try {
        session.handle?.destroy();
      } catch {
        /* host cleanup errors should not break navigation */
      }
    }
    this.areaSessions = [];
  }

  /** Destroy prior area games and mount factories for visible area hosts. */
  private async syncPageGames(): Promise<void> {
    this.teardownPageGames();
    if (this.destroyed) return;

    const pages = this.loaded.story.pages;
    const visibleIds = this.pager.currentPageIds;
    for (const pageId of visibleIds) {
      const page = pages.find((p) => p.id === pageId);
      const pageEl = this.spreadView.getPageElement(pageId);
      if (!page || !pageEl) continue;

      for (const block of page.blocks) {
        if (block.type !== 'area') continue;
        const host = [...pageEl.querySelectorAll<HTMLElement>('.fc-block-area')].find(
          (node) => node.dataset.blockId === block.id,
        );
        if (!host) continue;

        const factory = this.resolvePageGame(block.game);
        const abort = new AbortController();
        const session = {
          blockId: block.id,
          pageId: page.id,
          game: block.game,
          requireComplete: Boolean(block.requireComplete),
          complete: !block.requireComplete,
          abort,
          handle: null as PageGameHandle | null,
        };
        this.areaSessions.push(session);

        if (!factory) {
          host.replaceChildren();
          const missing = document.createElement('p');
          missing.className = 'fc-area-missing';
          missing.textContent = `Missing page game: ${block.game}`;
          host.append(missing);
          continue;
        }

        const areaBlock = block as AreaBlock;
        try {
          const handle = await factory({
            el: host,
            page,
            block: areaBlock,
            story: this.loaded.story,
            assets: this.loaded.assets,
            signal: abort.signal,
            onComplete: () => {
              if (session.complete) return;
              session.complete = true;
              this.markPageInteracted(session.pageId);
              this.markPageActionComplete(session.pageId);
              this.clearAttention();
              this.syncChromeNavState();
              this.emit('areacomplete', {
                pageId: session.pageId,
                blockId: session.blockId,
                game: session.game,
              });
            },
            onInteract: () => {
              this.markPageInteracted(session.pageId);
              this.clearAttention();
            },
          });
          if (abort.signal.aborted) {
            handle?.destroy();
          } else if (handle) {
            session.handle = handle;
          }
        } catch (error) {
          console.error(`Page game "${block.game}" failed to mount`, error);
        }
      }
    }

    this.syncChromeNavState();
  }

  private emit<K extends keyof StorybookEvents>(event: K, payload: StorybookEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) (fn as Listener<K>)(payload);
  }
}

export {
  findBookPackageFile,
  findFanciFile,
  isBookPackageFile,
  isEpubFile,
} from './load/fanciFile.js';

function createBlankPage(story: Story): StoryPage {
  let n = story.pages.length + 1;
  let id = `page-${n}`;
  const existing = new Set(story.pages.map((p) => p.id));
  while (existing.has(id)) {
    n += 1;
    id = `page-${n}`;
  }
  return {
    id,
    background: { color: '#faf6ef' },
    triggers: [],
    blocks: [],
  };
}

function resolveReadAloudAutoPlay(options: StorybookOptions): ReadAloudAutoPlay {
  if (options.readAloudAutoPlay) return options.readAloudAutoPlay;
  if (options.autoPlayReadAloud) return 'page';
  return 'off';
}

function primeSpringrollListeners(app: SpringrollLike): void {
  const state = app.state;
  if (!state) return;
  state.pause?.subscribe(() => undefined);
  state.soundVolume?.subscribe(() => undefined);
  state.voVolume?.subscribe(() => undefined);
  state.sfxVolume?.subscribe(() => undefined);
  state.musicVolume?.subscribe(() => undefined);
  state.captionsMuted?.subscribe(() => undefined);
}

type AttentionArtLayer = {
  id?: string;
  asset: string;
  layout?: LayoutBox;
  zIndex?: number;
};

/**
 * Mount posed attention art inside a targeted area's board when possible so
 * authorable zIndex stacks with drag pieces/layers in the same context.
 */
function attentionArtMount(
  page: StoryPage,
  pageEl: HTMLElement,
  trigger: PageTrigger,
): HTMLElement | null {
  const targets = trigger.highlight?.targets;
  if (!Array.isArray(targets) || targets.length !== 1) return null;
  const targetId = targets[0];
  if (!targetId) return null;
  const block = page.blocks.find((item) => item.id === targetId);
  if (!block || block.type !== 'area') return null;
  const areaEl = pageEl.querySelector(
    `[data-block-id="${targetId.replace(/"/g, '\\"')}"]`,
  ) as HTMLElement | null;
  if (!areaEl) return null;
  return (
    (areaEl.querySelector('.fc-game-board') as HTMLElement | null) ?? areaEl
  );
}

/** Prefer `items`; else single `asset` (+ optional layout/zIndex). */
function resolveAttentionArtLayers(trigger: PageTrigger): AttentionArtLayer[] {
  const highlight = trigger.highlight;
  if (!highlight) return [];
  const items = highlight.items;
  if (Array.isArray(items) && items.length > 0) {
    return items
      .filter((item): item is PageHighlightArtItem => Boolean(item?.asset && item.layout))
      .map((item) => ({
        id: item.id,
        asset: item.asset,
        layout: item.layout,
        zIndex: item.zIndex ?? highlight.zIndex,
      }));
  }
  const asset = highlight.asset?.trim();
  if (!asset) return [];
  return [
    {
      asset,
      layout: highlight.layout,
      zIndex: highlight.zIndex,
    },
  ];
}
