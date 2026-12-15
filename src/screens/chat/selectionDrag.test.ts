import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../../haptics', () => ({ haptics: { tick: () => {} } }));

import { dragEnd, dragMove, hitTarget, setDragTarget, startDragTargets, stopDragTargets } from './selectionDrag';

describe('glisser jusqu\'à une réaction', () => {
  it('trouve la réaction sous le doigt', () => {
    const rects = [{ x: 0, y: 0, width: 40, height: 40 }, null, { x: 100, y: 0, width: 40, height: 40 }];
    expect(hitTarget(20, 20, rects)).toBe(0);
    expect(hitTarget(120, 45, rects)).toBe(2);
    expect(hitTarget(70, 20, rects)).toBeNull();
  });

  it('envoie la réaction survolée au lâcher, rien sans survol ni après fermeture', () => {
    const picked: number[] = [];
    startDragTargets((index) => picked.push(index));
    setDragTarget(0, { x: 0, y: 0, width: 40, height: 40 });
    dragMove(200, 200);
    dragEnd();
    expect(picked).toEqual([]);
    dragMove(10, 10);
    dragEnd();
    expect(picked).toEqual([0]);
    stopDragTargets();
    dragMove(10, 10);
    dragEnd();
    expect(picked).toEqual([0]);
  });
});
