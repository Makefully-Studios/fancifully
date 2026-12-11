import './styles/fancifully.css';

export {
  Storybook,
  findFanciFile,
  type StorybookOptions,
  type StorybookChromeOptions,
  type EditableLeaf,
} from './Storybook.js';
export { type StageZoom } from './render/SpreadView.js';
export {
  parseStory,
  storySchema,
  type Story,
  type StoryPage,
  type BookGuides,
  type StoryBlock,
  type StoryAsset,
  type TapAction,
  type HotspotSequence,
  type ReadAloudAutoPlay,
  type PageTrigger,
  type PageHighlight,
  type PageHighlightArtItem,
  type Cue,
  type LayoutBox,
  pageTriggerSchema,
  pageHighlightSchema,
  pageHighlightArtItemSchema,
  hotspotSequenceSchema,
} from './schema/story.js';
export {
  triggerMatchesAutoPlay,
  defaultHighlightTargets,
  resolveHighlightTargets,
  resolveHighlightClassName,
  filterTriggersForUnmetInteraction,
  pageRequiresAction,
} from './sync/pageTriggers.js';
export {
  createPageTurnRegister,
  isPageTurnRegisterReady,
  pageHasInstructionVo,
  pageHasStoryVo,
  satisfyPageTurnGate,
  satisfyPageTurnGateAll,
  type PageTurnGate,
  type PageTurnRegister,
} from './sync/pageTurnReady.js';
export {
  DEFAULT_INSTRUCTION_IDLE_MS,
  resolveInstructionIdleMs,
} from './sync/instructionIdle.js';
export {
  activeEventIds,
  eventCueLabel,
  eventGateIds,
} from './sync/attentionEvents.js';
export {
  isAutoplayOnlyHotspot,
  hotspotGoalCompleteAfterTap,
  type HotspotTapMeta,
} from './render/blocks/HotspotBlock.js';
export { packFanci, downloadBlob, type PackFanciOptions } from './pack/packFanci.js';
export { packEpub, epubNavLabel, type PackEpubOptions } from './pack/packEpub.js';
export {
  DEFAULT_REFLOWABLE_PAGE_SIZE,
  DEFAULT_REFLOWABLE_GUIDES,
  paginateReflowableToBlockPages,
  classifyEpubHtmlBlock,
  styleForRole,
  estimateTextHeight,
} from './load/epubTextRoles.js';
export { decodeHtmlEntities } from './layout/layoutUnits.js';
export {
  fabricLikeToPage,
  pageToFabricLike,
  pagesToSpreadFabricLike,
  spreadFabricLikeToPages,
  type FabricLikeObject,
  type FabricLikePage,
  type FabricLikePageDescriptors,
  type FabricLikeSpreadDescriptors,
  type FabricLikeTextDescriptor,
  type FabricLikeImageDescriptor,
  type FabricLikeHotspotDescriptor,
  type FabricLikeAreaDescriptor,
  type FabricLikeContentDescriptor,
  type FabricLikeBackground,
  type PageToFabricLikeAssets,
  type SpreadPagesResult,
} from './interop/fabricLike.js';
export {
  boxToPixels,
  htmlToPlainText,
  plainTextToHtml,
  serializeLayoutBox,
  scaleBlocksToPageSize,
  toPx,
  resolveCssLineHeight,
  FABRIC_CSS_FONT_SIZE_MULT,
  type PageSize,
} from './layout/layoutUnits.js';
export {
  FlipStyle,
  DefaultFlipStyle,
  flipTurnClass,
  createFlipStyle,
  registerFlipStyle,
  getRegisteredFlipStyle,
  listRegisteredFlipStyles,
  resolveFlipSpeedMs,
  DEFAULT_FLIP_SPEED_MS,
  type FlipContentSide,
  type FlipContext,
  type FlipDirection,
  type FlipStyleConstructor,
  type FlipStyleInput,
} from './flip/index.js';
export {
  registerPageGame,
  getRegisteredPageGame,
  listRegisteredPageGames,
  unregisterPageGame,
  clearPageGameRegistry,
  isAreaNavGated,
  type AreaBlock,
  type PageGameContext,
  type PageGameFactory,
  type PageGameHandle,
} from './games/PageGame.js';
export {
  registerBuiltInPageGames,
  BUILTIN_PAGE_GAME_IDS,
  DRAG_MATCH_GAME_ID,
  COUNT_UNITS_GAME_ID,
  defaultPieceLayout,
  defaultZoneLayout,
  dragMatchPlaceLayout,
  layoutBoxToAreaPercent,
  type DragMatchParams,
  type DragMatchPiece,
  type DragMatchZone,
  type DragMatchLayer,
  type DragMatchDropEffect,
  type DragMatchOriginState,
  type DragMatchPlaceAlign,
  type CountUnitsParams,
} from './games/builtins.js';
import { registerBuiltInPageGames as _registerBuiltIns } from './games/builtins.js';
_registerBuiltIns();
export {
  loadStory,
  loadStoryFromEntries,
  revokeLoadedStory,
  FANCI_EXTENSION,
  type LoadedStory,
  type LoadedAssets,
  type LoadedAudioMeta,
  type LoadStoryOptions,
} from './load/loadStory.js';
export type { ZipEntries } from './load/zipArchive.js';
export {
  readAudioTags,
  getTimedCueTracks,
  findCaptionsTrack,
  syltToCues,
  extractCaptionCuesFromAudio,
  type TimedCue,
  type TimedCueTrack,
  type AudioTagResult,
} from './audio/id3Captions.js';
export {
  extensionOf,
  findBookPackageFile,
  isBookPackageFile,
  isEpubFile,
  isFanciFile,
} from './load/fanciFile.js';
export type { StorySource, PackageKind } from './load/packageTypes.js';
export { loadFanciFromBytes, loadFanciFromZip, findStoryJsonPath } from './load/loadFanci.js';
export { loadEpubFromBytes, loadEpubFromZip } from './load/loadEpub.js';
export { FANCI_EPUB_SIDECAR, isFancifullyEpubZip } from './load/hybridEpub.js';
export { parseVtt } from './sync/parseVtt.js';
export { CueTimeline } from './sync/CueTimeline.js';
export { applyCueSpans } from './sync/applyCueSpans.js';
export {
  buildSpreads,
  buildSingleSpreads,
  buildTwoPageSpreads,
  buildFrontCoverSpread,
  buildBackCoverSpread,
  resolveLayoutMode,
  isSingleLayout,
  singlePageSide,
  contentPageIds,
  primaryPageId,
  findSpreadIndexForPage,
  DEFAULT_LAYOUT_MODE,
  DEFAULT_SINGLE_BREAKPOINT,
  type CoverOptions,
  type BookState,
  type LayoutMode,
  type ResolvedLayoutMode,
  type SinglePageSide,
} from './nav/layoutMode.js';
export {
  HARDBACK_EDGE_RATIO,
  hardbackEnabled,
  hardbackOverhang,
  type HardbackOverhang,
} from './nav/hardback.js';
export {
  bindApplication,
  createSpringrollApplication,
  waitForSpringrollReady,
} from './springroll/bindApplication.js';
export {
  reportSpringrollProgress,
  reportSpringrollLoaded,
  type LoadProgress,
  type LoadStage,
} from './springroll/loading.js';
