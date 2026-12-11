# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.2.0]

### Added

- Instruction/story `readAloud.events` — timed VTT (or inline cues) whose cue text matches attention-art `items[].id` to show those layers while active; other highlight items stay on for the whole attention window

## [1.1.10]

### Changed

- Fabric interop round-trips `layout.rotation` for text, hotspot, and area blocks (not only images)

## [1.1.9]

### Added

- `fc.drag-match` `placeAlign: { horizontal?, vertical? }` — anchor unscaled placed pieces to the zone (default top-left; e.g. bottom-center)

## [1.1.8]

### Changed

- `fc.drag-match` no longer scales pieces to destination (or restores origin size after a scaled place) unless opted in via `scaleToDestination` / `scaleToOrigin` (both default `false`)

## [1.1.7]

### Fixed

- Tap/`play` actions now use one-shot audio elements so concurrent SFX (count VO + celebration) can overlap instead of cutting each other off

## [1.1.6]

### Fixed

- Instruction idle VO now uses a Platypus-style rAF countdown (holds while VO plays, resets on interaction) so repeats are not skipped when SpringRoll pause stays sticky

## [1.1.5]

### Added

- Configurable idle instruction VO: after instruction VO finishes, replay it every 8s by default while the page action is still incomplete (`instructionIdleRepeatMs` host option; per-trigger `idleRepeatMs`, or `false` to disable). Quiet-only like Platypus Idler — countdown resets on interaction and while VO is playing / paused

## [1.1.4]

### Changed

- Page-turn pulse readiness is now a per-page completion register (`storyVo` / `instructionVo` / `action`) across the visible spread: early interactions waive instructional VO, and two-page views wait until every visible page clears its gates

## [1.1.3]

### Fixed

- Page-turn pulse after hotspot goals (door taps, correct choices, required-tap sequences): `PageView` now forwards `goalComplete` from hotspots into Storybook

## [1.1.2]

### Added

- Page-turn pulse on `.fc-btn-next.fc-page-turn-pulse` when autoplay is `page`/`book`, page VO (story + instruction) has finished, and any authored page action is complete (or the page has no action)

## [1.1.1]

### Changed

- `Storybook.packEpubToBlob` / `downloadEpub` accept optional `PackEpubOptions` (`includeFancifully` still defaults to true)

## [1.1.0]

### Added

- Hybrid EPUB export: `OEBPS/fancifully/story.json` sidecar (full fidelity) sharing `OEBPS/Images` / `OEBPS/Fonts` with the FXL spine; audio/VTT under `OEBPS/fancifully/`
- Open path prefers the Fancifully sidecar when present (`isFancifullyEpubZip` / `FANCI_EPUB_SIDECAR`); plain EPUBs still use the lossy bridge

### Changed

- `packEpub` defaults to `includeFancifully: true` (pass `false` for spine-only packages)

## [1.0.23]

### Added

- Hotspot `sequence.steps` — per-tap lists of tap actions (reveal, removeClass, `play`, etc.), taking precedence over `targets` when set

## [1.0.22]

### Added

- `fc.drag-match` zone `wrongDrop` / `correctDrop` effects (`setLayerAsset`, `hideLayers`, `showLayers`, `hidePiece`) and layer `hidden`
- Drag-match completion only requires pieces that a zone `expects` (extra decoy pieces may bounce with wrong-drop feedback)

### Changed

- Drag-match no longer scales pieces *up* toward a larger drop zone while dragging (shrink-into-slot still works)

## [1.0.21]

### Added

- Hotspot `sequence.targets` — each tap adds `sequence.className` (default `is-revealed`) to the next authored block id in order
- `layout.rotation` (degrees) for positioned blocks; round-trips through Fabric-like `angle`

## [1.0.20]

### Changed

- Skip after-read-aloud / delayed page-enter highlight and instruction VO when the page hotspot or area was already interacted with (e.g. during story VO)

## [1.0.19]

### Changed

- Removed the default `.fc-block-hotspot:hover` tint so clickable scene art stays visually clean

## [1.0.18]

### Changed

- `fc.drag-match` keeps dropped pieces on the board sized to their zone and raises `zIndex` above the zone; returning to origin restores the authored piece `zIndex`

## [1.0.17]

### Changed

- Posed attention-art `items` that target an area mount inside that area’s game board, so their `zIndex` can sit directly under paired drag pieces

## [1.0.16]

### Added

- `fc.drag-match` optional `layers[{id,asset,layout,zIndex?}]` for non-interactive scenery that shares the area stacking context with pieces/zones

## [1.0.15]

### Added

- `fc.drag-match` authorable `zIndex` on pieces, zones, and `origin` (applied as inline stack order within the area; editor writes these from Fabric placement)

### Changed

- Removed book-global CSS z-index for idle pieces/origins; dragging still uses a high interaction z-index

## [1.0.14]

### Changed

- `fc.drag-match` origin arms stack above idle pieces (`z-index: 2`); dragging pieces still rise above arms

## [1.0.13]

### Fixed

- `fc.drag-match` records the grab point before clearing `is-placed`, so lifting a shrunk zone piece no longer pins the art’s top edge to the pointer

## [1.0.12]

### Fixed

- `fc.drag-match` grab offset follows the visible `object-fit: contain` art (fixes wrong scale pivot when lifting shrunk zone pieces)

### Changed

- Page games get `onInteract`; drag-match clears attention highlights on first piece interaction

## [1.0.11]

### Fixed

- `fc.drag-match` grab uses the pointer’s hit point (no center snap); document-level tracking keeps drags alive when the pointer leaves the piece
- Dragging from a drop zone no longer blows up piece size; size lerps between origin and matching zone while moving

### Added

- Mouse click-and-stick: click a piece to pick it up, click again to drop (touch/pen still press-drag-release)

## [1.0.10]

### Added

- Page-trigger art highlights support positioned layers: `layout` + `zIndex` on a single `asset`, or `items[{ asset, layout, zIndex? }]` for per-target highlight art

## [1.0.9]

### Added

- `fc.drag-match` piece `origin: { layout, homeAsset, awayAsset }` — companion art that swaps when the piece leaves or returns to its origin (e.g. arm hold/release)

## [1.0.8]

### Changed

- `fc.drag-match` pieces/zones render art only (no default dashed boxes, fills, or labels)

## [1.0.7]

### Changed

- `fc.drag-match` is absolute-only: each piece/zone uses a page-style `LayoutBox` relative to the area (flex tray / `tray` removed)

### Added

- Optional `group`, `heldAsset`, `idleAsset` on drag-match pieces; `group` on zones

## [1.0.6]

### Added

- Optional block `zIndex` on text / image / hotspot / area — applied as inline CSS over stock stacking defaults

## [1.0.5]

### Fixed

- Text blocks stack above `.fc-attention-art` so full-page art highlights no longer wash out captions

## [1.0.4]

### Added

- Story fonts accept remote `stylesheet` (e.g. Adobe Fonts / Typekit) and/or `webSrc`, with optional embedded `src` fallback
- `prefer: 'web' | 'embed'` — default prefers web when a remote source is set; offline / failed kits fall back to `src`

## [1.0.3]

### Added

- Hotspot `setAsset: { target, asset }` action swaps an image block’s displayed asset at runtime
- Optional image block `states` map for named alternate assets (authoring / editor)

## [1.0.2]

### Added

- Page-trigger `highlight.mode: 'art'` with `highlight.asset` — full-page pulsing image overlay (`.fc-attention-art`); falls back to rect pulse when the asset is missing

## [1.0.1]

### Added

- `loadStoryFromEntries` / `Storybook.openFanciEntries` to open an unpacked `.fanci` path→bytes map without zip↔unzip

## [1.0.0]

### Removed

- IIFE build / `@makefully/fancifully/iife` export (ES module only)

### Changed

- **Breaking:** package is ESM-only; consumers that imported `/iife` or loaded `fancifully.iife.js` must switch to the ES build

## [0.6.1]

### Added

- EPUB import maps `dc:language` / `dc:creator`, OPF fonts → `story.fonts`, page `title` from cover / first heading
- EPUB cover resolution via guide, `meta name="cover"`, and HTML `cover-image` properties
- `packEpub` writes language/creator/identifier, cover meta/guide, and TOC labels from page titles / cover / first text (not only “Page N”)
- Optional story fields `language`, `creator`; optional `pages[].title`

### Changed

- EPUB bridge docs note metadata/fonts/TOC fidelity; hotspots, games, and VO remain export drops

## [0.6.0]

### Added

- Reflowable EPUB import maps headings/quotes/body into stacked text blocks with Fanci `style` presets
- Reflowable default `pageSize` is **600×900** (`DEFAULT_REFLOWABLE_PAGE_SIZE`, 2:3 reading frame); FXL still uses viewport
- Reflowable text boxes use the same 48px insets as editor guide rails (`DEFAULT_REFLOWABLE_GUIDES` written to `story.guides`)
- FXL EPUB import uses page `viewport` / `rendition:layout` for `story.pageSize` and reads absolute inline positions when present
- `packEpub` / `Storybook.packEpubToBlob()` / `downloadEpub()` export fixed-layout EPUB (text + images only; hotspots, areas/games, VO, and triggers dropped)

### Fixed

- Reflowable import no longer coalesces paragraphs into oversized text boxes (huge gaps / title collisions)
- EPUB import skips `properties="nav"` documents (broken flat TOC pages) and moves imprint/about/copyright spine items up behind cover/title
- EPUB reflow text decodes numeric/named HTML entities (`&#160;`, `&nbsp;`, …) instead of showing them literally

### Changed

- Semver: EPUB import/export is a **minor** feature set (0.6.0). `0.5.17`–`0.5.19` were interim tags for the same work; prefer `0.6.0` going forward.

## [0.5.19]

Identical feature set to 0.6.0 (patch tag published in error; use 0.6.0).

## [0.5.18]

### Added

- Reflowable EPUB import paginates chapter HTML into page-sized text blocks
- EPUB guide/`cover-image` detection sets `frontCover` for image-only covers
- `Storybook.goTo(pageId, { force: true })` bypasses reader nav lock (editor page list)

### Fixed

- Reflowable EPUBs no longer dump an entire chapter into one overflowing text block
- Inline images in reflowable chapters stay in HTML (full-page promotion only for FXL / image-only pages)

## [0.5.17]

### Added

- `isEpubFile` / `isBookPackageFile` / `findBookPackageFile` and `Storybook.openBookFile()` for `.fanci` or `.epub` open flows

### Fixed

- EPUB zip path normalization resolves `..` / `.` segments (e.g. `OEBPS/Text/../Images/foo.jpg`)
- EPUB import promotes page images to full-page `contain` image blocks (no bleed), strips duplicate `<img>` from HTML, reads per-page viewport, and parses namespaced OPF spine/manifest (skips `linear="no"`)

## [0.5.16]

### Added

- Built-in area games `fc.drag-match` and `fc.count-units` (book-stored composables with stock CSS)
- `registerBuiltInPageGames` / `BUILTIN_PAGE_GAME_IDS` exports (also registered on package import and `Storybook.create`)

## [0.5.15]

### Added

- Stock interaction CSS: `fc-effect-reveal` / `fc-effect-burst` / `fc-effect-choice` with `is-revealed`, `is-burst`, `is-correct`, `is-wrong` (plus direct `fc-effect-correct` / `fc-effect-wrong`)

## [0.5.14]

### Fixed

- `fabricLikeToPage` preserves text-block `readAloud` / `voOrder` and image/hotspot `className` when syncing geometry (editor round-trip)

## [0.5.13]

### Fixed

- Page swipe ignores pointer gestures that start inside `.fc-block-area` / `.fc-block-hotspot` so finishing a drag game does not turn the page

## [0.5.12]

### Fixed

- `readAloudCaptions: false` suppresses all story `.fc-captions` (including embedded SYLT); instruction VO still shows line CC

## [0.5.11]

### Added

- Embedded MP3 ID3 SYLT closed captions (descriptor `captions`, Platypus-style via `@probityrules/jsmediatags`)
- Dual cue streams: word/phrase sidecar VTT drives in-page `.fc-cue` highlight; line CC prefers embedded `captionCues` on audio load

### Changed

- Instruction VO CC prefers embedded SYLT (sidecar fallback); story caption mirroring remains gated by `readAloudCaptions` / SpringRoll `captionsMuted`

## [0.5.10]

### Fixed

- Instruction VO plays captions-only (no in-book `.fc-cue` highlight); story text highlight stays tied to story VO
- Instruction CC uses `.fc-captions` gated by SpringRoll `captionsMuted`, even when `readAloudCaptions: false` (story in-page only)
- `.fc-attention` outline wins over hotspot `:focus-visible { outline: none }`

## [0.5.9]

### Added

- Page `triggers` for post-story / page-enter attention highlights and optional instruction VO (`when: afterReadAloud | pageEnter`, `whenAutoPlay`, `highlight`, `readAloud`)
- `.fc-attention` pulsing bordered rectangle (highlight `mode: 'art'` reserved; same rect treatment for now)
- `voend` event with `{ phase: 'story' | 'instruction' }`; book auto-advance waits for instruction VO when present

## [0.5.8]

### Added

- Text-block `readAloud` / `voOrder` (preferred over page-level VO); page `readAloud` kept as fallback
- `StorybookOptions.readAloudAutoPlay`: `'off' | 'page' | 'book'` (replaces boolean `autoPlayReadAloud`; `true` still maps to `'page'`)
- `StorybookOptions.textTapReadAloud` — tap a VO textbox to start/stop that clip
- Hotspot tap action `toggleReadAloudAutoPlay` to cycle modes; mirrors `is-autoplay-off` on the hotspot

## [0.5.7]

### Added

- `StorybookOptions.cueReadHighlight` (default `true`) — soft trail on already-spoken in-page cues (`.is-read`); set `false` for active-word-only highlight
- Cue highlight side bleed via `box-shadow` (no layout shift)

### Fixed

- Apply VO cue wraps when the page mounts (not when read-aloud starts) so text layout stays stationary; cue highlight CSS no longer changes box metrics

## [0.5.6]

### Added

- Story `cueHighlightColor` (and host `StorybookOptions.cueHighlightColor` / `setCueHighlightColor`) for in-page VO cue highlight; host option overrides book data

## [0.5.5]

### Added

- `StorybookOptions.readAloudCaptions` (default `true`) — set `false` to skip the bottom caption line during page read-aloud when cues already highlight in-page text (`.fc-captions` stays available for other VO/CC)

## [0.5.4]

### Added

- `applyCueSpans`: while read-aloud plays, VTT cue `text` (word or phrase) is wrapped into `[data-cue-id]` spans so in-page highlight works without hand-authored markup

### Changed

- Text blocks also treat `[data-cue-id]` as cue targets (alongside `[id]`)

## [0.5.3]

### Fixed

- One-page layouts no longer use solo-cover collapse (first/last pages were offset offscreen with hardback)
- Fixed-side prev swings the incoming page in over the current page instead of peeling the current page away

## [0.5.2]

### Fixed

- Fixed-side flips (`single-right` / `single-left`) stage the destination page under the peeling leaf so the next/prev page is revealed

## [0.5.1]

### Fixed

- One-page hardback boards use a solid inside-cover color instead of cover artwork, so fixed-side flips no longer flash the back cover

## [0.5.0]

### Added

- Reader layouts `single-right` and `single-left`: one page per turn fixed on that side with a blank mate offscreen
- Default flip peels the content leaf for both next and prev in fixed-side modes (`FlipContext.contentSide`)

### Changed

- Classic `single` remains alternate left/right; `responsive` / `auto` still resolve to classic `single` or `two-page`

## [0.4.1]

### Changed

- Chrome buttons mount directly under `.fc-chrome` (no `fc-nav-peapod` wrapper; peapod grouping stays in the editor)
- Default package CSS is structure-first: solid `--fc-bg` and inherited font instead of a decorative gradient / Georgia stack

## [0.4.0]

### Added

- `area` story blocks for host-registered minigames (`registerPageGame`, `StorybookOptions.pageGames`)
- Area lifecycle: mount/destroy on spread change, `areacomplete` event, `requireComplete` nav gate
- Hotspot `requiredTaps` / `onComplete`, plus `addClass` / `removeClass` / `replayClass` tap actions
- Fabric-like interop for area descriptors

## [0.3.1]

### Changed

- Story `guides` keep only margin/gutter rails; show/snap toggles are editor prefs, not story fields

### Fixed

- Ignore `deploy/` build staging in git

## [0.3.0]

### Added

- Reader layout on the host: `StorybookOptions.layoutMode` / `singleBreakpoint`, `setLayoutMode`, and `layoutPreference` (default `auto`)
- Authoring fields: `coverSize`, `guides`, cover `innerColor`, and text `fontWeight` / `fontStyle`
- Fabric-like page and spread interop, plus layout helpers (`boxToPixels`, `scaleBlocksToPageSize`)
- Package and page APIs: `packFanci`, `downloadFanci`, `addPage`, cover/hardback setters, and `setStageZoom`

### Changed

- Single vs two-page presentation is a reader setting. Stories store pages only; a legacy `layout` object in story JSON is ignored.
- The Maker UI and demo app left this package. Fabric is no longer a dependency.
- Chrome buttons use Iconify icons.

### Removed

- In-repo editor and demo (`src/editor`, `vite.demo.config.ts`)

## [0.2.0]

### Added

- Story `hardback` flag: larger front/back cover boards with a visible cover rim when interior pages are open
- Chrome theming: CSS vars for captions/buttons, image-button hooks (`--fc-btn-*-image` + `.fc-chrome--images`)
- `StorybookOptions.chrome` for labels, aria-labels, className, and hidden chrome
- Prev/next disable at first/last spread
- Layout modes: dedicated one-page spreads, `responsive` (orientation), remapping across mode flips
- `frontCover` / `backCover` story flags: closed centered covers; open/close via page-flip to interior (covers excluded from open spreads)
- Extensible `FlipStyle` API: `StorybookOptions.flipStyle` / `flipSpeed`, `registerFlipStyle`, built-in `DefaultFlipStyle`
- Optional `editor: true` host mode (Fabric page editing, cover toggles, `.fanci` download)

### Changed

- Flip style/speed are host-only (`StorybookOptions` / `setFlipStyle` / `setFlipSpeed`); removed from story JSON
- `single` builds one spread per story page (blank mate); `two-page` keeps facing pairs
- `auto` remains the width-breakpoint resolver; prefer `responsive` for device orientation

## [0.1.0]

### Added

- Initial `@makefully/fancifully` release: DOM storybook engine with JSON / `.fanci` / EPUB loading
- Unified two-leaf spread paging (single viewport uses blank offscreen mate)
- SpringRoll volume/pause/captions binding and load `progress` / `loading` / delayed `loaded`
- VO↔text sync via WebVTT or inline cues; text, image, and hotspot blocks
