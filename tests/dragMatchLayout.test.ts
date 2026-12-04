import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultPieceLayout,
  defaultZoneLayout,
  layoutBoxToAreaPercent,
} from '../src/games/dragMatch.js';

describe('drag-match layouts', () => {
  it('default layouts are area-relative percent boxes', () => {
    const piece = defaultPieceLayout(1, 3);
    const zone = defaultZoneLayout(0, 3);
    assert.match(String(piece.x), /%$/);
    assert.match(String(zone.width), /%$/);
  });

  it('layoutBoxToAreaPercent resolves % against the area', () => {
    const pct = layoutBoxToAreaPercent(
      { x: '10%', y: '20%', width: '30%', height: '40%' },
      { width: 1000, height: 500 },
    );
    assert.equal(pct.x, 10);
    assert.equal(pct.y, 20);
    assert.equal(pct.width, 30);
    assert.equal(pct.height, 40);
  });
});
