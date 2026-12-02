import type { CanvasSize, SceneNode } from '../model'
import { getBoundsPoints, type Bounds } from './geometry'

export interface SnapTarget {
  orientation: 'vertical' | 'horizontal'
  position: number
  source: 'canvas' | 'node'
}

export interface SnapGuide {
  orientation: 'vertical' | 'horizontal'
  position: number
}

export interface SnapResult {
  deltaX: number
  deltaY: number
  guides: SnapGuide[]
}

interface AxisSnapMatch {
  delta: number
  guide: SnapGuide | null
}

function collectNodeTargets(nodes: SceneNode[], selectedNodeIds: string[]): SnapTarget[] {
  const selectedSet = new Set(selectedNodeIds)
  const targets: SnapTarget[] = []

  for (const node of nodes) {
    if (selectedSet.has(node.id)) {
      continue
    }

    const points = getBoundsPoints({
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
    })

    targets.push(
      { orientation: 'vertical', position: points.left, source: 'node' },
      { orientation: 'vertical', position: points.centerX, source: 'node' },
      { orientation: 'vertical', position: points.right, source: 'node' },
      { orientation: 'horizontal', position: points.top, source: 'node' },
      { orientation: 'horizontal', position: points.middleY, source: 'node' },
      { orientation: 'horizontal', position: points.bottom, source: 'node' },
    )
  }

  return targets
}

export function collectSnapTargets(
  canvas: CanvasSize,
  nodes: SceneNode[],
  selectedNodeIds: string[],
): SnapTarget[] {
  const canvasTargets: SnapTarget[] = [
    { orientation: 'vertical', position: 0, source: 'canvas' },
    { orientation: 'vertical', position: canvas.width / 2, source: 'canvas' },
    { orientation: 'vertical', position: canvas.width, source: 'canvas' },
    { orientation: 'horizontal', position: 0, source: 'canvas' },
    { orientation: 'horizontal', position: canvas.height / 2, source: 'canvas' },
    { orientation: 'horizontal', position: canvas.height, source: 'canvas' },
  ]

  return [...canvasTargets, ...collectNodeTargets(nodes, selectedNodeIds)]
}

function findClosestSnap(
  candidates: number[],
  targets: SnapTarget[],
  orientation: 'vertical' | 'horizontal',
  threshold: number,
): AxisSnapMatch {
  let bestDelta = Number.POSITIVE_INFINITY
  let bestTarget: SnapTarget | null = null

  for (const candidate of candidates) {
    for (const target of targets) {
      if (target.orientation !== orientation) {
        continue
      }

      const delta = target.position - candidate
      if (Math.abs(delta) > threshold || Math.abs(delta) >= Math.abs(bestDelta)) {
        continue
      }

      bestDelta = delta
      bestTarget = target
    }
  }

  if (!bestTarget || !Number.isFinite(bestDelta)) {
    return { delta: 0, guide: null }
  }

  return {
    delta: bestDelta,
    guide: {
      orientation,
      position: bestTarget.position,
    },
  }
}

export function snapBounds(bounds: Bounds, targets: SnapTarget[], threshold = 6): SnapResult {
  const points = getBoundsPoints(bounds)

  const xMatch = findClosestSnap(
    [points.left, points.centerX, points.right],
    targets,
    'vertical',
    threshold,
  )
  const yMatch = findClosestSnap(
    [points.top, points.middleY, points.bottom],
    targets,
    'horizontal',
    threshold,
  )

  const guides: SnapGuide[] = []
  if (xMatch.guide) {
    guides.push(xMatch.guide)
  }
  if (yMatch.guide) {
    guides.push(yMatch.guide)
  }

  return {
    deltaX: xMatch.delta,
    deltaY: yMatch.delta,
    guides,
  }
}
