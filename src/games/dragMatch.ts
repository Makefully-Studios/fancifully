import type { LayoutBox } from '../schema/story.js';
import { boxToPixels } from '../layout/layoutUnits.js';
import type { PageGameContext, PageGameHandle } from './PageGame.js';

export const DRAG_MATCH_GAME_ID = 'fc.drag-match';

/**
 * Companion art tied to a piece's origin slot (e.g. a holding arm).
 * `homeAsset` shows while the piece rests at origin; `awayAsset` while it is
 * dragging or placed in a zone.
 */
export type DragMatchOriginState = {
  layout: LayoutBox;
  homeAsset: string;
  awayAsset: string;
  /** Stack order within the area (e.g. above pieces so arms overlap toys). */
  zIndex?: number;
};

export type DragMatchPiece = {
  id: string;
  asset: string;
  /** Match key compared to `zone.expects`. */
  match: string;
  label?: string;
  /** Authoring / Tools grouping key. */
  group?: string;
  /** Box relative to the area — same `LayoutBox` units as page blocks (`%` / px). */
  layout: LayoutBox;
  /** Stack order within the area. */
  zIndex?: number;
  /** Shown while dragging; falls back to `asset`. */
  heldAsset?: string;
  /** Idle art; falls back to `asset`. */
  idleAsset?: string;
  /** Optional origin companion that swaps home/away with piece occupancy. */
  origin?: DragMatchOriginState;
};

/**
 * Side effects after a drop on a zone (wrong feedback or correct place).
 * Layer ids refer to `params.layers`.
 */
export type DragMatchDropEffect = {
  /** Swap scenery layer image sources. */
  setLayerAsset?: Array<{ layerId: string; asset: string }>;
  /** Hide scenery layers (`hidden`). */
  hideLayers?: string[];
  /** Show scenery layers (clear `hidden`). */
  showLayers?: string[];
  /** Hide the dropped piece after a correct place (e.g. absorbed into dog art). */
  hidePiece?: boolean;
};

export type DragMatchZone = {
  id: string;
  asset?: string;
  expects: string;
  label?: string;
  group?: string;
  layout: LayoutBox;
  /** Stack order within the area. */
  zIndex?: number;
  /**
   * When a piece hits this zone but `match !== expects`, apply then bounce home
   * (e.g. wrong toy → displeased face).
   */
  wrongDrop?: DragMatchDropEffect;
  /** After the expected piece is placed successfully. */
  correctDrop?: DragMatchDropEffect;
};

/** Non-interactive scenery inside the area (bowl plates, arms, etc.). */
export type DragMatchLayer = {
  id: string;
  asset: string;
  layout: LayoutBox;
  /** Stack order within the area. */
  zIndex?: number;
  /** Start hidden (e.g. alternate dog pose revealed on correct drop). */
  hidden?: boolean;
};

/** How an unscaled placed piece lines up with its zone box (default top-left). */
export type DragMatchPlaceAlign = {
  horizontal?: 'left' | 'center' | 'right';
  vertical?: 'top' | 'center' | 'bottom';
};

export type DragMatchParams = {
  pieces: DragMatchPiece[];
  zones: DragMatchZone[];
  /** Optional absolute scenery layers that share the area stacking context. */
  layers?: DragMatchLayer[];
  /**
   * When true, ease piece size toward the matching zone while dragging and
   * adopt the zone box on place (unless `correctDrop.hidePiece`). Default false.
   */
  scaleToDestination?: boolean;
  /**
   * When true, restore `piece.layout` size on return to origin. When false and
   * the piece was destination-scaled, keep that size at the origin position.
   * Default false (with `scaleToDestination` false, size never leaves authored layout).
   */
  scaleToOrigin?: boolean;
  /**
   * Anchor for placed pieces when not adopting the zone box
   * (`scaleToDestination` false or `hidePiece`). Default `{ horizontal: 'left', vertical: 'top' }`.
   */
  placeAlign?: DragMatchPlaceAlign;
};

/** Default zone row across the upper board (area-relative %). */
export function defaultZoneLayout(index: number, count: number): LayoutBox {
  const n = Math.max(1, count);
  const slot = 90 / n;
  return {
    x: `${5 + index * slot}%`,
    y: '10%',
    width: `${Math.max(8, slot - 2)}%`,
    height: '42%',
  };
}

/** Default piece row across the lower board (area-relative %). */
export function defaultPieceLayout(index: number, count: number): LayoutBox {
  const n = Math.max(1, count);
  const slot = 90 / n;
  return {
    x: `${5 + index * slot}%`,
    y: '72%',
    width: `${Math.max(8, slot - 2)}%`,
    height: '22%',
  };
}

function assetUrl(
  assets: PageGameContext['assets'],
  id: string | undefined,
): string | null {
  if (!id) return null;
  return assets.images.get(id)?.src ?? null;
}

function pointerPos(el: HTMLElement, event: PointerEvent) {
  const rect = el.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100,
    y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100,
  };
}

/** Visible `object-fit: contain` content box inside a container (px). */
function containContentRect(
  container: DOMRectReadOnly,
  naturalW: number,
  naturalH: number,
): { left: number; top: number; width: number; height: number } {
  const nw = Math.max(1, naturalW);
  const nh = Math.max(1, naturalH);
  const cr = container.width / Math.max(1, container.height);
  const ir = nw / nh;
  if (ir > cr) {
    const width = container.width;
    const height = container.width / ir;
    return {
      left: container.left,
      top: container.top + (container.height - height) / 2,
      width,
      height,
    };
  }
  const height = container.height;
  const width = container.height * ir;
  return {
    left: container.left + (container.width - width) / 2,
    top: container.top,
    width,
    height,
  };
}

/** Prefer over elementFromPoint — absolute drag can cover zones mid-check. */
function dropTargetAt(
  clientX: number,
  clientY: number,
  targets: Iterable<HTMLElement>,
): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const target of targets) {
    const r = target.getBoundingClientRect();
    if (
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    ) {
      const area = r.width * r.height;
      if (area < bestArea) {
        best = target;
        bestArea = area;
      }
    }
  }
  return best;
}

function parseLayoutBox(raw: unknown): LayoutBox | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const box = raw as Record<string, unknown>;
  const hasAny =
    box.x != null || box.y != null || box.width != null || box.height != null;
  if (!hasAny) return undefined;
  return {
    x: typeof box.x === 'number' || typeof box.x === 'string' ? box.x : 0,
    y: typeof box.y === 'number' || typeof box.y === 'string' ? box.y : 0,
    width: typeof box.width === 'number' || typeof box.width === 'string' ? box.width : undefined,
    height:
      typeof box.height === 'number' || typeof box.height === 'string' ? box.height : undefined,
  };
}

function parseZIndex(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.trunc(raw);
}

function applyItemZIndex(el: HTMLElement, zIndex: number | undefined): void {
  if (zIndex == null) {
    el.style.zIndex = '';
    return;
  }
  el.style.zIndex = String(zIndex);
}

function parseOrigin(raw: unknown): DragMatchOriginState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const layout = parseLayoutBox(o.layout);
  if (!layout) return undefined;
  if (typeof o.homeAsset !== 'string' || typeof o.awayAsset !== 'string') return undefined;
  return {
    layout,
    homeAsset: o.homeAsset,
    awayAsset: o.awayAsset,
    zIndex: parseZIndex(o.zIndex),
  };
}

/** Resolve a layout box into CSS % of the area (matches page block % authoring). */
export function layoutBoxToAreaPercent(
  layout: LayoutBox,
  areaSize: { width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const w = Math.max(1, areaSize.width);
  const h = Math.max(1, areaSize.height);
  const box = boxToPixels(
    {
      x: layout.x ?? 0,
      y: layout.y ?? 0,
      width: layout.width ?? '20%',
      height: layout.height ?? '20%',
    },
    { width: w, height: h },
  );
  return {
    x: (box.x / w) * 100,
    y: (box.y / h) * 100,
    width: (box.width / w) * 100,
    height: (box.height / h) * 100,
  };
}

function applyLayout(el: HTMLElement, layout: LayoutBox, area: HTMLElement): void {
  const rect = area.getBoundingClientRect();
  const pct = layoutBoxToAreaPercent(layout, {
    width: Math.max(1, rect.width),
    height: Math.max(1, rect.height),
  });
  el.style.left = `${pct.x}%`;
  el.style.top = `${pct.y}%`;
  el.style.width = `${pct.width}%`;
  el.style.height = `${pct.height}%`;
}

function parseParams(raw: Record<string, unknown> | undefined): DragMatchParams | null {
  if (!raw) return null;
  const pieceList = Array.isArray(raw.pieces) ? raw.pieces : [];
  const zoneList = Array.isArray(raw.zones)
    ? raw.zones
    : Array.isArray(raw.slots)
      ? raw.slots
      : Array.isArray(raw.piles)
        ? raw.piles
        : [];

  const pieceDraft: Array<Omit<DragMatchPiece, 'layout'> & { layout?: LayoutBox }> = [];
  for (const item of pieceList) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || typeof p.asset !== 'string') continue;
    const match =
      typeof p.match === 'string'
        ? p.match
        : typeof p.shape === 'string'
          ? p.shape
          : p.id;
    pieceDraft.push({
      id: p.id,
      asset: p.asset,
      match,
      label: typeof p.label === 'string' ? p.label : undefined,
      group: typeof p.group === 'string' ? p.group : undefined,
      layout: parseLayoutBox(p.layout),
      zIndex: parseZIndex(p.zIndex),
      heldAsset: typeof p.heldAsset === 'string' ? p.heldAsset : undefined,
      idleAsset: typeof p.idleAsset === 'string' ? p.idleAsset : undefined,
      origin: parseOrigin(p.origin),
    });
  }

  const zoneDraft: Array<Omit<DragMatchZone, 'layout'> & { layout?: LayoutBox }> = [];
  for (const item of zoneList) {
    if (!item || typeof item !== 'object') continue;
    const z = item as Record<string, unknown>;
    if (typeof z.id !== 'string' || typeof z.expects !== 'string') continue;
    zoneDraft.push({
      id: z.id,
      expects: z.expects,
      asset: typeof z.asset === 'string' ? z.asset : undefined,
      label: typeof z.label === 'string' ? z.label : undefined,
      group: typeof z.group === 'string' ? z.group : undefined,
      layout: parseLayoutBox(z.layout),
      zIndex: parseZIndex(z.zIndex),
      wrongDrop: parseDropEffect(z.wrongDrop),
      correctDrop: parseDropEffect(z.correctDrop),
    });
  }

  if (pieceDraft.length === 0 || zoneDraft.length === 0) return null;

  const pieces: DragMatchPiece[] = pieceDraft.map((p, i) => ({
    ...p,
    layout: p.layout ?? defaultPieceLayout(i, pieceDraft.length),
  }));
  const zones: DragMatchZone[] = zoneDraft.map((z, i) => ({
    ...z,
    layout: z.layout ?? defaultZoneLayout(i, zoneDraft.length),
  }));

  const layerList = Array.isArray(raw.layers) ? raw.layers : [];
  const layers: DragMatchLayer[] = [];
  for (const item of layerList) {
    if (!item || typeof item !== 'object') continue;
    const layer = item as Record<string, unknown>;
    if (typeof layer.id !== 'string' || typeof layer.asset !== 'string') continue;
    const layout = parseLayoutBox(layer.layout);
    if (!layout) continue;
    layers.push({
      id: layer.id,
      asset: layer.asset,
      layout,
      zIndex: parseZIndex(layer.zIndex),
      hidden: layer.hidden === true,
    });
  }

  return {
    pieces,
    zones,
    layers: layers.length ? layers : undefined,
    scaleToDestination: raw.scaleToDestination === true ? true : undefined,
    scaleToOrigin: raw.scaleToOrigin === true ? true : undefined,
    placeAlign: parsePlaceAlign(raw.placeAlign),
  };
}

function parsePlaceAlign(raw: unknown): DragMatchPlaceAlign | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const horizontal =
    o.horizontal === 'left' || o.horizontal === 'center' || o.horizontal === 'right'
      ? o.horizontal
      : undefined;
  const vertical =
    o.vertical === 'top' || o.vertical === 'center' || o.vertical === 'bottom'
      ? o.vertical
      : undefined;
  if (!horizontal && !vertical) return undefined;
  return { horizontal, vertical };
}

function formatAreaPercent(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return `${rounded}%`;
}

/**
 * Place layout: zone box when scaling to destination, else authored size
 * anchored to the zone via `placeAlign` (default top-left).
 */
export function dragMatchPlaceLayout(
  pieceLayout: LayoutBox,
  zoneLayout: LayoutBox,
  opts: {
    scaleToDestination?: boolean;
    hidePiece?: boolean;
    placeAlign?: DragMatchPlaceAlign;
    /** Area pixel size for resolving mixed %/px boxes; defaults to a 100×100 unit square. */
    areaSize?: { width: number; height: number };
  },
): LayoutBox {
  if (opts.scaleToDestination && !opts.hidePiece) {
    return zoneLayout;
  }
  const area = opts.areaSize ?? { width: 100, height: 100 };
  const piece = layoutBoxToAreaPercent(pieceLayout, area);
  const zone = layoutBoxToAreaPercent(zoneLayout, area);
  const h = opts.placeAlign?.horizontal ?? 'left';
  const v = opts.placeAlign?.vertical ?? 'top';

  let x = zone.x;
  if (h === 'center') x = zone.x + (zone.width - piece.width) / 2;
  else if (h === 'right') x = zone.x + zone.width - piece.width;

  let y = zone.y;
  if (v === 'center') y = zone.y + (zone.height - piece.height) / 2;
  else if (v === 'bottom') y = zone.y + zone.height - piece.height;

  return {
    ...pieceLayout,
    x: formatAreaPercent(x),
    y: formatAreaPercent(y),
  };
}

function parseDropEffect(raw: unknown): DragMatchDropEffect | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const effect: DragMatchDropEffect = {};
  if (Array.isArray(o.setLayerAsset)) {
    const swaps: Array<{ layerId: string; asset: string }> = [];
    for (const item of o.setLayerAsset) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      if (typeof s.layerId !== 'string' || typeof s.asset !== 'string') continue;
      swaps.push({ layerId: s.layerId, asset: s.asset });
    }
    if (swaps.length) effect.setLayerAsset = swaps;
  }
  if (Array.isArray(o.hideLayers)) {
    const ids = o.hideLayers.filter((x): x is string => typeof x === 'string');
    if (ids.length) effect.hideLayers = ids;
  }
  if (Array.isArray(o.showLayers)) {
    const ids = o.showLayers.filter((x): x is string => typeof x === 'string');
    if (ids.length) effect.showLayers = ids;
  }
  if (o.hidePiece === true) effect.hidePiece = true;
  return Object.keys(effect).length ? effect : undefined;
}

export function mountDragMatch(ctx: PageGameContext): PageGameHandle {
  const { el, onComplete, onInteract, signal, assets, block } = ctx;
  el.replaceChildren();
  el.classList.add('fc-game', 'fc-game-drag-match');

  const params = parseParams(block.params as Record<string, unknown> | undefined);
  if (!params) {
    const missing = document.createElement('p');
    missing.className = 'fc-area-missing';
    missing.textContent = 'Invalid fc.drag-match params (need pieces + zones)';
    el.append(missing);
    return {
      destroy() {
        el.replaceChildren();
        el.classList.remove('fc-game', 'fc-game-drag-match');
      },
    };
  }

  const { pieces, zones, layers = [] } = params;
  const scaleToDestination = params.scaleToDestination === true;
  const scaleToOrigin = params.scaleToOrigin === true;
  const placeAlign = params.placeAlign;
  const placedPieces = new Set<string>();
  /** Pieces currently away from origin (dragging or placed). */
  const awayFromOrigin = new Set<string>();
  let didInteract = false;
  let completed = false;
  const noteInteract = () => {
    if (didInteract) return;
    didInteract = true;
    onInteract?.();
  };

  const board = document.createElement('div');
  board.className = 'fc-game-board';

  const zoneEls: HTMLElement[] = [];
  const pieceHome = new Map<string, HTMLElement>();
  const layerEls = new Map<string, { el: HTMLElement; img: HTMLImageElement | null }>();
  const originEls = new Map<
    string,
    { el: HTMLElement; img: HTMLImageElement; homeUrl: string | null; awayUrl: string | null }
  >();

  const setOriginState = (pieceId: string, atHome: boolean) => {
    const origin = originEls.get(pieceId);
    if (!origin) return;
    const url = atHome ? origin.homeUrl : origin.awayUrl;
    if (url) origin.img.src = url;
    origin.el.dataset.originState = atHome ? 'home' : 'away';
    if (atHome) awayFromOrigin.delete(pieceId);
    else awayFromOrigin.add(pieceId);
  };

  const applyDropEffect = (
    effect: DragMatchDropEffect | undefined,
    pieceEl?: HTMLElement,
  ) => {
    if (!effect) return;
    for (const swap of effect.setLayerAsset ?? []) {
      const layer = layerEls.get(swap.layerId);
      const url = assetUrl(assets, swap.asset);
      if (layer?.img && url) layer.img.src = url;
    }
    for (const id of effect.hideLayers ?? []) {
      const layer = layerEls.get(id);
      if (layer) layer.el.hidden = true;
    }
    for (const id of effect.showLayers ?? []) {
      const layer = layerEls.get(id);
      if (layer) layer.el.hidden = false;
    }
    if (effect.hidePiece && pieceEl) {
      pieceEl.hidden = true;
      pieceEl.style.pointerEvents = 'none';
    }
  };

  for (const layer of layers) {
    const layerEl = document.createElement('div');
    layerEl.className = 'fc-game-layer';
    layerEl.dataset.layerId = layer.id;
    layerEl.setAttribute('aria-hidden', 'true');
    if (layer.hidden) layerEl.hidden = true;
    applyLayout(layerEl, layer.layout, el);
    applyItemZIndex(layerEl, layer.zIndex);
    let img: HTMLImageElement | null = null;
    const url = assetUrl(assets, layer.asset);
    if (url) {
      img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.draggable = false;
      layerEl.append(img);
    }
    board.append(layerEl);
    layerEls.set(layer.id, { el: layerEl, img });
  }

  for (const zone of zones) {
    const zoneEl = document.createElement('div');
    zoneEl.className = 'fc-game-zone';
    zoneEl.dataset.zoneId = zone.id;
    zoneEl.dataset.expects = zone.expects;
    applyLayout(zoneEl, zone.layout, el);
    applyItemZIndex(zoneEl, zone.zIndex);
    const url = assetUrl(assets, zone.asset);
    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      img.draggable = false;
      zoneEl.append(img);
    }
    if (zone.label) {
      const label = document.createElement('span');
      label.className = 'fc-game-zone-label';
      label.textContent = zone.label;
      zoneEl.append(label);
    }
    board.append(zoneEl);
    zoneEls.push(zoneEl);
  }

  // Origin companions (stack via authorable zIndex; often above idle pieces).
  for (const piece of pieces) {
    if (!piece.origin) continue;
    const originEl = document.createElement('div');
    originEl.className = 'fc-game-origin';
    originEl.dataset.pieceId = piece.id;
    originEl.dataset.originState = 'home';
    applyLayout(originEl, piece.origin.layout, el);
    applyItemZIndex(originEl, piece.origin.zIndex);
    const homeUrl = assetUrl(assets, piece.origin.homeAsset);
    const awayUrl = assetUrl(assets, piece.origin.awayAsset);
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    if (homeUrl) img.src = homeUrl;
    originEl.append(img);
    board.append(originEl);
    originEls.set(piece.id, { el: originEl, img, homeUrl, awayUrl });
  }

  const requiredPieces = pieces.filter((p) =>
    zones.some((z) => z.expects === p.match),
  );

  const lockBoard = () => {
    completed = true;
    board.classList.add('is-complete');
    for (const pieceEl of pieceHome.values()) {
      pieceEl.style.pointerEvents = 'none';
    }
  };

  const checkDone = () => {
    if (signal.aborted || completed) return;
    if (!requiredPieces.every((p) => placedPieces.has(p.id))) return;
    lockBoard();
    onComplete();
  };

  const MOVE_THRESHOLD_PX = 8;

  for (const piece of pieces) {
    const pieceEl = document.createElement('button');
    pieceEl.type = 'button';
    pieceEl.className = 'fc-game-piece';
    pieceEl.dataset.pieceId = piece.id;
    pieceEl.dataset.match = piece.match;
    if (piece.label) pieceEl.setAttribute('aria-label', piece.label);
    applyLayout(pieceEl, piece.layout, el);
    applyItemZIndex(pieceEl, piece.zIndex);
    pieceHome.set(piece.id, pieceEl);

    const idleUrl = assetUrl(assets, piece.idleAsset ?? piece.asset);
    const heldUrl = assetUrl(assets, piece.heldAsset ?? piece.asset);
    const img = document.createElement('img');
    img.alt = piece.label ?? piece.id;
    img.draggable = false;
    if (idleUrl) img.src = idleUrl;
    pieceEl.append(img);

    if (piece.label) {
      const label = document.createElement('span');
      label.className = 'fc-game-piece-label';
      label.textContent = piece.label;
      pieceEl.append(label);
    }

    const matchZone = zones.find((z) => z.expects === piece.match);
    const matchZoneEl = () =>
      zoneEls.find((z) => z.dataset.zoneId === matchZone?.id) ?? null;

    /** Piece size as % of the area — origin vs matching zone. */
    const sizePct = (layout: LayoutBox) => {
      const rect = el.getBoundingClientRect();
      const pct = layoutBoxToAreaPercent(layout, {
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height),
      });
      return { w: pct.width, h: pct.height };
    };

    type DragPhase = 'idle' | 'pending' | 'dragging' | 'stuck';
    let phase: DragPhase = 'idle';
    let activePointerId: number | null = null;
    /** Grab point within the piece (0–1). */
    let grabOX = 0.5;
    let grabOY = 0.5;
    let downClientX = 0;
    let downClientY = 0;
    let moved = false;
    /** Ignore the pointerup that created click-and-stick. */
    let ignoreStuckUntilUp = false;

    const bindDocDrag = () => {
      document.addEventListener('pointermove', onDocPointerMove, { passive: false });
      document.addEventListener('pointerup', onDocPointerUp);
      document.addEventListener('pointercancel', onDocPointerUp);
    };

    const bindDocStuck = () => {
      document.addEventListener('pointermove', onDocPointerMove, { passive: false });
      document.addEventListener('pointerdown', onDocStuckDown, true);
    };

    const clearDocListeners = () => {
      document.removeEventListener('pointermove', onDocPointerMove);
      document.removeEventListener('pointerup', onDocPointerUp);
      document.removeEventListener('pointercancel', onDocPointerUp);
      document.removeEventListener('pointerdown', onDocStuckDown, true);
    };

    const home = () => {
      clearDocListeners();
      phase = 'idle';
      activePointerId = null;
      ignoreStuckUntilUp = false;
      pieceEl.classList.remove('is-placed', 'is-dragging', 'is-stuck');
      if (scaleToOrigin || !scaleToDestination) {
        applyLayout(pieceEl, piece.layout, el);
      } else {
        const width = pieceEl.style.width;
        const height = pieceEl.style.height;
        applyLayout(pieceEl, piece.layout, el);
        if (width) pieceEl.style.width = width;
        if (height) pieceEl.style.height = height;
      }
      applyItemZIndex(pieceEl, piece.zIndex);
      if (idleUrl) img.src = idleUrl;
      board.append(pieceEl);
      setOriginState(piece.id, true);
    };

    const bounceHome = () => {
      pieceEl.classList.add('is-bounce');
      window.setTimeout(() => pieceEl.classList.remove('is-bounce'), 280);
      placedPieces.delete(piece.id);
      home();
    };

    const placeInZone = (zoneEl: HTMLElement) => {
      clearDocListeners();
      phase = 'idle';
      activePointerId = null;
      ignoreStuckUntilUp = false;
      placedPieces.add(piece.id);
      pieceEl.classList.remove('is-dragging', 'is-stuck');
      const zone = zones.find((z) => z.id === zoneEl.dataset.zoneId);
      const zoneLayout = zone?.layout ?? matchZone?.layout ?? piece.layout;
      // Stay on the board (not nested in the zone) so authored scenery above the
      // zone's stacking context cannot hide the piece; raise above the zone.
      const zoneZ = zone?.zIndex ?? 0;
      const placedZ = Math.max(zoneZ + 1, piece.zIndex ?? 0);
      const areaRect = el.getBoundingClientRect();
      const placeLayout = dragMatchPlaceLayout(piece.layout, zoneLayout, {
        scaleToDestination,
        hidePiece: zone?.correctDrop?.hidePiece === true,
        placeAlign,
        areaSize: { width: areaRect.width, height: areaRect.height },
      });
      applyLayout(pieceEl, placeLayout, el);
      applyItemZIndex(pieceEl, placedZ);
      if (idleUrl) img.src = idleUrl;
      board.append(pieceEl);
      pieceEl.classList.add('is-placed');
      setOriginState(piece.id, false);
      applyDropEffect(zone?.correctDrop, pieceEl);
      checkDone();
    };

    const tryDropAt = (clientX: number, clientY: number): boolean => {
      const zoneEl = dropTargetAt(clientX, clientY, zoneEls);
      if (!zoneEl) return false;
      const zone = zones.find((z) => z.id === zoneEl.dataset.zoneId);
      if (zoneEl.dataset.expects === piece.match) {
        placeInZone(zoneEl);
        return true;
      }
      // Wrong piece on this zone — optional feedback, then bounce.
      applyDropEffect(zone?.wrongDrop);
      return false;
    };

    /** Keep grab point on the visible art under the pointer; lerp size toward zone. */
    const followPointer = (clientX: number, clientY: number) => {
      const boardRect = board.getBoundingClientRect();
      const bw = Math.max(1, boardRect.width);
      const bh = Math.max(1, boardRect.height);
      const pos = {
        x: ((clientX - boardRect.left) / bw) * 100,
        y: ((clientY - boardRect.top) / bh) * 100,
      };
      const homeSize = sizePct(piece.layout);
      let w = homeSize.w;
      let h = homeSize.h;
      if (scaleToDestination && matchZone) {
        const zoneSize = sizePct(matchZone.layout);
        // Only ease toward a *smaller* zone (slots). Never scale art up toward a
        // larger drop target (e.g. toys onto a dog).
        const targetW = Math.min(homeSize.w, zoneSize.w);
        const targetH = Math.min(homeSize.h, zoneSize.h);
        const zoneEl = matchZoneEl();
        let t = 0;
        if (zoneEl && (targetW < homeSize.w || targetH < homeSize.h)) {
          const zr = zoneEl.getBoundingClientRect();
          const cx = zr.left + zr.width / 2;
          const cy = zr.top + zr.height / 2;
          const reach = Math.max(zr.width, zr.height, 48) * 2.5;
          const dist = Math.hypot(clientX - cx, clientY - cy);
          t = 1 - Math.min(1, dist / Math.max(1, reach));
          t = t * t;
        }
        w = homeSize.w + (targetW - homeSize.w) * t;
        h = homeSize.h + (targetH - homeSize.h) * t;
      }

      // Position so the object-fit:contain art point stays under the cursor.
      const natW = Math.max(1, img.naturalWidth || 1);
      const natH = Math.max(1, img.naturalHeight || 1);
      const boxWpx = (w / 100) * bw;
      const boxHpx = (h / 100) * bh;
      const ir = natW / natH;
      const br = boxWpx / Math.max(1, boxHpx);
      let contentW = w;
      let contentH = h;
      let padX = 0;
      let padY = 0;
      if (ir > br) {
        contentW = w;
        contentH = ((boxWpx / ir) / bh) * 100;
        padY = (h - contentH) / 2;
      } else {
        contentH = h;
        contentW = ((boxHpx * ir) / bw) * 100;
        padX = (w - contentW) / 2;
      }

      pieceEl.style.width = `${w}%`;
      pieceEl.style.height = `${h}%`;
      pieceEl.style.left = `${pos.x - grabOX * contentW - padX}%`;
      pieceEl.style.top = `${pos.y - grabOY * contentH - padY}%`;
    };

    const captureGrab = (event: PointerEvent) => {
      const pieceRect = pieceEl.getBoundingClientRect();
      const content = containContentRect(
        pieceRect,
        img.naturalWidth || pieceRect.width,
        img.naturalHeight || pieceRect.height,
      );
      grabOX =
        content.width > 0 ? (event.clientX - content.left) / content.width : 0.5;
      grabOY =
        content.height > 0 ? (event.clientY - content.top) / content.height : 0.5;
      grabOX = Math.min(1, Math.max(0, grabOX));
      grabOY = Math.min(1, Math.max(0, grabOY));
    };

    const liftVisual = (event: PointerEvent) => {
      noteInteract();
      // Capture grab while still at the on-screen size (e.g. shrunk in a zone).
      // Removing `is-placed` first lets the piece snap to intrinsic size and
      // makes the hit point look like the art's top edge.
      captureGrab(event);
      placedPieces.delete(piece.id);
      pieceEl.classList.remove('is-placed');
      applyItemZIndex(pieceEl, piece.zIndex);
      setOriginState(piece.id, false);
      if (heldUrl) img.src = heldUrl;
      board.append(pieceEl);
      followPointer(event.clientX, event.clientY);
    };

    const startDragging = (event: PointerEvent) => {
      phase = 'dragging';
      activePointerId = event.pointerId;
      pieceEl.classList.remove('is-stuck');
      pieceEl.classList.add('is-dragging');
      liftVisual(event);
      try {
        pieceEl.setPointerCapture(event.pointerId);
      } catch {
        // Document listeners keep tracking if capture fails.
      }
      clearDocListeners();
      bindDocDrag();
    };

    const startStuck = (event: PointerEvent) => {
      phase = 'stuck';
      activePointerId = null;
      ignoreStuckUntilUp = true;
      pieceEl.classList.remove('is-dragging');
      pieceEl.classList.add('is-stuck');
      liftVisual(event);
      clearDocListeners();
      bindDocStuck();
      // Current pointerup already ran; accept the next click on a fresh task.
      window.setTimeout(() => {
        ignoreStuckUntilUp = false;
      }, 0);
    };

    function onDocStuckDown(event: PointerEvent) {
      if (phase !== 'stuck' || signal.aborted) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (ignoreStuckUntilUp) return;
      event.preventDefault();
      event.stopPropagation();
      if (!tryDropAt(event.clientX, event.clientY)) bounceHome();
    }

    function onDocPointerMove(event: PointerEvent) {
      if (signal.aborted) return;
      if (phase === 'pending') {
        if (activePointerId != null && event.pointerId !== activePointerId) return;
        const dx = event.clientX - downClientX;
        const dy = event.clientY - downClientY;
        if (Math.hypot(dx, dy) >= MOVE_THRESHOLD_PX) {
          moved = true;
          startDragging(event);
        }
        return;
      }
      if (phase === 'dragging') {
        if (activePointerId != null && event.pointerId !== activePointerId) return;
        event.preventDefault();
        followPointer(event.clientX, event.clientY);
        return;
      }
      if (phase === 'stuck') {
        followPointer(event.clientX, event.clientY);
      }
    }

    function onDocPointerUp(event: PointerEvent) {
      if (signal.aborted) return;
      if (phase === 'pending') {
        if (activePointerId != null && event.pointerId !== activePointerId) return;
        // Mouse click with no drag → click-and-stick.
        if (!moved && event.pointerType === 'mouse') {
          startStuck(event);
          return;
        }
        clearDocListeners();
        phase = 'idle';
        activePointerId = null;
        return;
      }
      if (phase === 'dragging') {
        if (activePointerId != null && event.pointerId !== activePointerId) return;
        try {
          pieceEl.releasePointerCapture(event.pointerId);
        } catch {
          // ignore
        }
        if (!tryDropAt(event.clientX, event.clientY)) bounceHome();
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      if (signal.aborted || completed || pieceEl.hidden) return;
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      event.preventDefault();
      event.stopPropagation();
      noteInteract();

      if (phase === 'stuck') {
        if (ignoreStuckUntilUp) return;
        if (!tryDropAt(event.clientX, event.clientY)) bounceHome();
        return;
      }
      if (phase !== 'idle') return;

      downClientX = event.clientX;
      downClientY = event.clientY;
      moved = false;
      activePointerId = event.pointerId;
      phase = 'pending';

      // Touch / pen: drag until release (document listeners survive fast moves).
      if (event.pointerType !== 'mouse') {
        moved = true;
        startDragging(event);
        return;
      }

      // Mouse: drag if moved, otherwise click-and-stick on release.
      bindDocDrag();
    };

    pieceEl.addEventListener('pointerdown', onPointerDown);
    board.append(pieceEl);
  }

  el.append(board);

  const syncLayouts = () => {
    for (const zone of zones) {
      const zoneEl = zoneEls.find((z) => z.dataset.zoneId === zone.id);
      if (zoneEl) applyLayout(zoneEl, zone.layout, el);
    }
    for (const piece of pieces) {
      if (piece.origin) {
        const origin = originEls.get(piece.id);
        if (origin) applyLayout(origin.el, piece.origin.layout, el);
      }
      const pieceEl = pieceHome.get(piece.id);
      if (
        !pieceEl ||
        pieceEl.classList.contains('is-dragging') ||
        pieceEl.classList.contains('is-stuck')
      ) {
        continue;
      }
      if (placedPieces.has(piece.id)) {
        const zone = zones.find((z) => z.expects === piece.match);
        if (zone) applyLayout(pieceEl, zone.layout, el);
        continue;
      }
      applyLayout(pieceEl, piece.layout, el);
    }
  };

  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => syncLayouts())
      : null;
  ro?.observe(el);

  return {
    destroy() {
      ro?.disconnect();
      el.replaceChildren();
      el.classList.remove('fc-game', 'fc-game-drag-match');
    },
  };
}
