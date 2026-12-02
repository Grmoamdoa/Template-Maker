import { describe, expect, it } from 'vitest'
import type { CanvasSize, SceneNode } from '../model'
import { collectSnapTargets, snapBounds } from '../editor/snap'

const CANVAS: CanvasSize = {
  width: 1200,
  height: 675,
  unit: 'px',
  dpi: 300,
}

function makeNode(id: string, x: number, y: number): SceneNode {
  return {
    id,
    type: 'shape',
    x,
    y,
    width: 100,
    height: 80,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    layer: 0,
    shapeType: 'rect',
    fill: '#ffffff',
    stroke: '#000000',
    strokeWidth: 1,
    cornerRadius: 0,
  }
}

describe('snap utilities', () => {
  it('collects canvas and non-selected node snap targets', () => {
    const nodes = [makeNode('a', 100, 100), makeNode('b', 340, 180)]

    const targets = collectSnapTargets(CANVAS, nodes, ['a'])

    expect(
      targets.some((target) => target.position === 0 && target.orientation === 'vertical'),
    ).toBe(true)
    expect(
      targets.some(
        (target) => target.position === CANVAS.width / 2 && target.orientation === 'vertical',
      ),
    ).toBe(true)
    expect(
      targets.some((target) => target.position === 340 && target.orientation === 'vertical'),
    ).toBe(true)
    expect(
      targets.some((target) => target.position === 390 && target.orientation === 'vertical'),
    ).toBe(true)
  })

  it('snaps bounds to nearest target within threshold and emits guides', () => {
    const targets = collectSnapTargets(CANVAS, [makeNode('a', 300, 200)], ['a'])
    const result = snapBounds(
      {
        x: 598,
        y: 336,
        width: 120,
        height: 60,
      },
      targets,
      6,
    )

    expect(result.deltaX).toBe(2)
    expect(result.deltaY).toBe(1.5)
    expect(result.guides).toEqual([
      { orientation: 'vertical', position: 600 },
      { orientation: 'horizontal', position: 337.5 },
    ])
  })

  it('does not snap when all candidates are outside threshold', () => {
    const targets = collectSnapTargets(CANVAS, [], [])
    const result = snapBounds(
      {
        x: 100,
        y: 100,
        width: 50,
        height: 50,
      },
      targets,
      2,
    )

    expect(result.deltaX).toBe(0)
    expect(result.deltaY).toBe(0)
    expect(result.guides).toEqual([])
  })
})
