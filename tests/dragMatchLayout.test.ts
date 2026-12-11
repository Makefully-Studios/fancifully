import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultPieceLayout,
  defaultZoneLayout,
  dragMatchPlaceLayout,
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

  it('dragMatchPlaceLayout keeps authored size unless scaleToDestination', () => {
    const piece = { x: '10%', y: '20%', width: '25%', height: '30%' };
    const zone = { x: '40%', y: '50%', width: '12%', height: '10%' };
    assert.deepEqual(dragMatchPlaceLayout(piece, zone, {}), {
      x: '40%',
      y: '50%',
      width: '25%',
      height: '30%',
    });
    assert.deepEqual(
      dragMatchPlaceLayout(piece, zone, { scaleToDestination: true }),
      zone,
    );
    assert.deepEqual(
      dragMatchPlaceLayout(piece, zone, {
        scaleToDestination: true,
        hidePiece: true,
      }),
      { x: '40%', y: '50%', width: '25%', height: '30%' },
    );
  });

  it('dragMatchPlaceLayout anchors with placeAlign (e.g. bottom-center)', () => {
    const piece = { x: '0%', y: '0%', width: '20%', height: '30%' };
    const zone = { x: '40%', y: '50%', width: '10%', height: '10%' };
    assert.deepEqual(
      dragMatchPlaceLayout(piece, zone, {
        placeAlign: { horizontal: 'center', vertical: 'bottom' },
      }),
      {
        x: '35%',
        y: '30%',
        width: '20%',
        height: '30%',
      },
    );
  });
});
