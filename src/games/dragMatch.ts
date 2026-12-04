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
  /** Shown while dragging; falls back to `asset`. */
  heldAsset?: string;
  /** Idle art; falls back to `asset`. */
  idleAsset?: string;
  /** Optional origin companion that swaps home/away with piece occupancy. */
  origin?: DragMatchOriginState;
};

export type DragMatchZone = {
  id: string;
  asset?: string;
  expects: string;
  label?: string;
  group?: string;
  layout: LayoutBox;
};

export type DragMatchParams = {
  pieces: DragMatchPiece[];
  zones: DragMatchZone[];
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

function parseOrigin(raw: unknown): DragMatchOriginState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const layout = parseLayoutBox(o.layout);
  if (!layout) return undefined;
  if (typeof o.homeAsset !== 'string' || typeof o.awayAsset !== 'string') return undefined;
  return { layout, homeAsset: o.homeAsset, awayAsset: o.awayAsset };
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

  return { pieces, zones };
}

export function mountDragMatch(ctx: PageGameContext): PageGameHandle {
  const { el, onComplete, signal, assets, block } = ctx;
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

  const { pieces, zones } = params;
  const placedPieces = new Set<string>();
  /** Pieces currently away from origin (dragging or placed). */
  const awayFromOrigin = new Set<string>();

  const board = document.createElement('div');
  board.className = 'fc-game-board';

  const zoneEls: HTMLElement[] = [];
  const pieceHome = new Map<string, HTMLElement>();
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

  for (const zone of zones) {
    const zoneEl = document.createElement('div');
    zoneEl.className = 'fc-game-zone';
    zoneEl.dataset.zoneId = zone.id;
    zoneEl.dataset.expects = zone.expects;
    applyLayout(zoneEl, zone.layout, el);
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

  // Origin companions sit under pieces (appended before piece buttons).
  for (const piece of pieces) {
    if (!piece.origin) continue;
    const originEl = document.createElement('div');
    originEl.className = 'fc-game-origin';
    originEl.dataset.pieceId = piece.id;
    originEl.dataset.originState = 'home';
    applyLayout(originEl, piece.origin.layout, el);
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

  const checkDone = () => {
    if (placedPieces.size < pieces.length || signal.aborted) return;
    onComplete();
  };

  for (const piece of pieces) {
    const pieceEl = document.createElement('button');
    pieceEl.type = 'button';
    pieceEl.className = 'fc-game-piece';
    pieceEl.dataset.pieceId = piece.id;
    pieceEl.dataset.match = piece.match;
    if (piece.label) pieceEl.setAttribute('aria-label', piece.label);
    applyLayout(pieceEl, piece.layout, el);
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

    let dragging = false;
    let dragW = '';
    let dragH = '';

    const home = () => {
      pieceEl.classList.remove('is-placed', 'is-dragging');
      applyLayout(pieceEl, piece.layout, el);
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

    const onPointerDown = (event: PointerEvent) => {
      if (signal.aborted) return;
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
      placedPieces.delete(piece.id);
      pieceEl.classList.remove('is-placed');
      pieceEl.setPointerCapture(event.pointerId);
      pieceEl.classList.add('is-dragging');
      setOriginState(piece.id, false);
      if (heldUrl) img.src = heldUrl;
      dragW = pieceEl.style.width;
      dragH = pieceEl.style.height;
      const pos = pointerPos(board, event);
      pieceEl.style.left = `${pos.x}%`;
      pieceEl.style.top = `${pos.y}%`;
      pieceEl.style.width = dragW;
      pieceEl.style.height = dragH;
      board.append(pieceEl);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      event.stopPropagation();
      const pos = pointerPos(board, event);
      pieceEl.style.left = `${pos.x}%`;
      pieceEl.style.top = `${pos.y}%`;
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!dragging) return;
      event.stopPropagation();
      dragging = false;
      const zoneEl = dropTargetAt(event.clientX, event.clientY, zoneEls);
      pieceEl.classList.remove('is-dragging');

      if (zoneEl?.dataset.expects === piece.match) {
        placedPieces.add(piece.id);
        pieceEl.style.left = '';
        pieceEl.style.top = '';
        pieceEl.style.width = '';
        pieceEl.style.height = '';
        if (idleUrl) img.src = idleUrl;
        zoneEl.append(pieceEl);
        pieceEl.classList.add('is-placed');
        setOriginState(piece.id, false);
        checkDone();
        return;
      }

      bounceHome();
    };

    pieceEl.addEventListener('pointerdown', onPointerDown);
    pieceEl.addEventListener('pointermove', onPointerMove);
    pieceEl.addEventListener('pointerup', onPointerUp);
    pieceEl.addEventListener('pointercancel', onPointerUp);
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
      if (placedPieces.has(piece.id)) continue;
      const pieceEl = pieceHome.get(piece.id);
      if (pieceEl && !pieceEl.classList.contains('is-dragging')) {
        applyLayout(pieceEl, piece.layout, el);
      }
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
