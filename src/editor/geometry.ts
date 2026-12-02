import type { SceneNode } from '../model'

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface BoundsPoints {
  left: number
  centerX: number
  right: number
  top: number
  middleY: number
  bottom: number
}

type BoundsOverride = Partial<Pick<SceneNode, 'x' | 'y' | 'width' | 'height' | 'rotation'>>

function applyOverride(node: SceneNode, override?: BoundsOverride): Bounds {
  const x = override?.x ?? node.x
  const y = override?.y ?? node.y
  const width = Math.max(0, override?.width ?? node.width)
  const height = Math.max(0, override?.height ?? node.height)
  const rotation = override?.rotation ?? node.rotation
  const isLine = node.type === 'shape' && node.shapeType === 'line'
  const localPoints = isLine
    ? [
        { x: 0, y: 0 },
        { x: width, y: height },
      ]
    : [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
      ]

  const radians = (rotation * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const absolutePoints = localPoints.map((point) => {
    return {
      x: x + point.x * cos - point.y * sin,
      y: y + point.x * sin + point.y * cos,
    }
  })
  const left = Math.min(...absolutePoints.map((point) => point.x))
  const top = Math.min(...absolutePoints.map((point) => point.y))
  const right = Math.max(...absolutePoints.map((point) => point.x))
  const bottom = Math.max(...absolutePoints.map((point) => point.y))

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  }
}

export function getNodeBounds(node: SceneNode): Bounds {
  return applyOverride(node)
}

export function mergeBounds(items: Bounds[]): Bounds | null {
  if (items.length === 0) {
    return null
  }

  const left = Math.min(...items.map((item) => item.x))
  const top = Math.min(...items.map((item) => item.y))
  const right = Math.max(...items.map((item) => item.x + item.width))
  const bottom = Math.max(...items.map((item) => item.y + item.height))

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  }
}

export function getSelectionBounds(
  nodes: SceneNode[],
  selectedNodeIds: string[],
  overrides: Record<string, BoundsOverride> = {},
): Bounds | null {
  const selectedSet = new Set(selectedNodeIds)
  const selectedBounds = nodes
    .filter((node) => selectedSet.has(node.id))
    .map((node) => applyOverride(node, overrides[node.id]))

  return mergeBounds(selectedBounds)
}

export function getBoundsPoints(bounds: Bounds): BoundsPoints {
  return {
    left: bounds.x,
    centerX: bounds.x + bounds.width / 2,
    right: bounds.x + bounds.width,
    top: bounds.y,
    middleY: bounds.y + bounds.height / 2,
    bottom: bounds.y + bounds.height,
  }
}
