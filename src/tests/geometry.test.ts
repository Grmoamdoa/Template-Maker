import { describe, expect, it } from 'vitest'
import type { SceneNode, ShapeNode } from '../model'
import { getSelectionBounds } from '../editor/geometry'

function makeShape(id: string, x: number, y: number, width: number, height: number): ShapeNode {
  return {
    id,
    type: 'shape',
    x,
    y,
    width,
    height,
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

function makeLine(id: string, x: number, y: number, width: number, rotation: number): SceneNode {
  return {
    ...makeShape(id, x, y, width, 0),
    shapeType: 'line',
    rotation,
  }
}

describe('geometry helpers', () => {
  it('computes merged bounds for multi-selection', () => {
    const nodes = [makeShape('a', 10, 20, 100, 120), makeShape('b', 180, 60, 40, 20)]

    const bounds = getSelectionBounds(nodes, ['a', 'b'])

    expect(bounds).toEqual({
      x: 10,
      y: 20,
      width: 210,
      height: 120,
    })
  })

  it('applies temporary overrides when computing selection bounds', () => {
    const nodes = [makeShape('a', 10, 20, 100, 120), makeShape('b', 180, 60, 40, 20)]

    const bounds = getSelectionBounds(nodes, ['a', 'b'], {
      b: {
        x: 260,
        y: 10,
      },
    })

    expect(bounds).toEqual({
      x: 10,
      y: 10,
      width: 290,
      height: 130,
    })
  })

  it('uses rotated visual bounds for vertical lines', () => {
    const bounds = getSelectionBounds([makeLine('line', 500, 100, 320, 90)], ['line'])

    expect(bounds).toEqual({
      x: 500,
      y: 100,
      width: 1,
      height: 320,
    })
  })
})
