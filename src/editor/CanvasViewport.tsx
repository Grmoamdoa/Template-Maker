import { useEffect, useMemo, useRef, useState } from 'react'
import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import {
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Text as KonvaText,
  Transformer,
} from 'react-konva'
import { pixelsToDisplay, type CanvasSize, type CanvasUnit } from '../model'
import { useEditorStore, type NodeTransformUpdate } from '../store'
import { getSelectionBounds, type Bounds } from './geometry'
import { collectSnapTargets, snapBounds } from './snap'
import { useImageAssets } from './useImageAssets'

interface CanvasViewportProps {
  canvas: CanvasSize
  previewGrayscale: boolean
  linePatternActive?: boolean
  exportRendering?: boolean
  onStageReady?: (stage: Konva.Stage | null) => void
}

const PREVIEW_ACCENT = '#2e6e7e'
const SNAP_THRESHOLD = 6
const ZOOM_STEP = 0.25
const MIN_ZOOM = 0.25
const MAX_ZOOM = 2
const ROUNDED_CANVAS_RADIUS = 32
const IS_TEST_MODE = import.meta.env.MODE === 'test'
const TEST_STAGE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2N8AAAAASUVORK5CYII='
const TEST_STAGE_STUB = {
  toDataURL: () => TEST_STAGE_PNG_DATA_URL,
} as unknown as Konva.Stage

const FONT_FAMILY_RENDER_MAP: Record<string, string> = {
  'IBM Plex Sans': '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
  Inter: 'Inter, "Helvetica Neue", Arial, sans-serif',
  Roboto: 'Roboto, "Segoe UI", Arial, sans-serif',
  Merriweather: 'Merriweather, Georgia, "Times New Roman", serif',
  'Source Sans 3': '"Source Sans 3", Tahoma, Geneva, sans-serif',
  'Space Grotesk': '"Space Grotesk", "Arial Black", Arial, sans-serif',
}

interface DragSession {
  selectedIds: string[]
  startPositions: Record<string, { x: number; y: number }>
  draggedId: string
}

function toGuideState(guides: Array<{ orientation: 'vertical' | 'horizontal'; position: number }>) {
  return {
    vertical: guides
      .filter((guide) => guide.orientation === 'vertical')
      .map((guide) => guide.position),
    horizontal: guides
      .filter((guide) => guide.orientation === 'horizontal')
      .map((guide) => guide.position),
  }
}

function getLiveBoundsFromRefs(
  ids: string[],
  refs: Record<string, Konva.Shape>,
  fallback: Record<string, { x: number; y: number; width: number; height: number }>,
): Bounds | null {
  const bounds: Bounds[] = []

  for (const id of ids) {
    const ref = refs[id]
    if (ref) {
      const clientRect = ref.getClientRect()
      bounds.push({
        x: clientRect.x,
        y: clientRect.y,
        width: Math.max(1, clientRect.width),
        height: Math.max(1, clientRect.height),
      })
      continue
    }

    const base = fallback[id]
    if (base) {
      bounds.push(base)
    }
  }

  if (bounds.length === 0) {
    return null
  }

  const left = Math.min(...bounds.map((item) => item.x))
  const top = Math.min(...bounds.map((item) => item.y))
  const right = Math.max(...bounds.map((item) => item.x + item.width))
  const bottom = Math.max(...bounds.map((item) => item.y + item.height))

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  }
}

function clampBoundsDeltaToCanvas(
  bounds: Bounds,
  canvas: CanvasSize,
  deltaX: number,
  deltaY: number,
) {
  let nextDeltaX = deltaX
  let nextDeltaY = deltaY
  const nextLeft = bounds.x + nextDeltaX
  const nextTop = bounds.y + nextDeltaY
  const nextRight = bounds.x + bounds.width + nextDeltaX
  const nextBottom = bounds.y + bounds.height + nextDeltaY

  if (nextLeft < 0) {
    nextDeltaX -= nextLeft
  } else if (nextRight > canvas.width) {
    nextDeltaX -= nextRight - canvas.width
  }

  if (nextTop < 0) {
    nextDeltaY -= nextTop
  } else if (nextBottom > canvas.height) {
    nextDeltaY -= nextBottom - canvas.height
  }

  return {
    deltaX: nextDeltaX,
    deltaY: nextDeltaY,
  }
}

function getNodeFontStyle(weight: number): 'normal' | 'bold' {
  return weight >= 600 ? 'bold' : 'normal'
}

function resolveFontFamily(fontFamily: string): string {
  const mapped = FONT_FAMILY_RENDER_MAP[fontFamily]
  if (mapped) {
    return mapped
  }

  return `${fontFamily}, "Helvetica Neue", Arial, sans-serif`
}

function createEllipsePoints(width: number, height: number, segments = 32): number[] {
  const points: number[] = []
  const radiusX = width / 2
  const radiusY = height / 2
  const centerX = radiusX
  const centerY = radiusY

  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2
    points.push(centerX + Math.cos(angle) * radiusX, centerY + Math.sin(angle) * radiusY)
  }

  return points
}

function getImageCoverCrop(
  image: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
): { x: number; y: number; width: number; height: number } {
  const sourceAspect = image.width / image.height
  const targetAspect = targetWidth / targetHeight

  if (sourceAspect > targetAspect) {
    const cropHeight = image.height
    const cropWidth = cropHeight * targetAspect
    return {
      x: Math.max(0, (image.width - cropWidth) / 2),
      y: 0,
      width: cropWidth,
      height: cropHeight,
    }
  }

  const cropWidth = image.width
  const cropHeight = cropWidth / targetAspect
  return {
    x: 0,
    y: Math.max(0, (image.height - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight,
  }
}

function formatCanvasDisplay(value: number, unit: CanvasUnit): string {
  if (unit === 'px') {
    return String(Math.round(value))
  }

  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

function isEditableKeyboardTarget(event: KeyboardEvent): boolean {
  const path = event.composedPath()
  for (const target of path) {
    if (!(target instanceof HTMLElement)) {
      continue
    }

    if (
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable
    ) {
      return true
    }
  }

  return false
}

export function CanvasViewport({
  canvas,
  previewGrayscale,
  linePatternActive = false,
  exportRendering = false,
  onStageReady,
}: CanvasViewportProps) {
  const renderAsGrayscale = previewGrayscale && !exportRendering
  const accent = PREVIEW_ACCENT
  const backgroundColor = useEditorStore((state) => state.document.background.color)
  const canvasCornerStyle = useEditorStore((state) => state.document.background.cornerStyle)
  const nodes = useEditorStore((state) => state.document.nodes)
  const selectedNodeIds = useEditorStore((state) => state.selection.selectedNodeIds)
  const guides = useEditorStore((state) => state.guides)
  const selectNode = useEditorStore((state) => state.selectNode)
  const selectLinePatternNode = useEditorStore((state) => state.selectLinePatternNode)
  const selectOnlyNode = useEditorStore((state) => state.selectOnlyNode)
  const clearSelection = useEditorStore((state) => state.clearSelection)
  const setGuides = useEditorStore((state) => state.setGuides)
  const clearGuides = useEditorStore((state) => state.clearGuides)
  const deleteSelection = useEditorStore((state) => state.deleteSelection)
  const nudgeSelection = useEditorStore((state) => state.nudgeSelection)
  const transformSelection = useEditorStore((state) => state.transformSelection)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)

  const transformerRef = useRef<Konva.Transformer | null>(null)
  const stageRef = useRef<Konva.Stage | null>(null)
  const nodeRefs = useRef<Record<string, Konva.Shape>>({})
  const dragSessionRef = useRef<DragSession | null>(null)
  const dragResultRef = useRef<Record<string, { x: number; y: number }> | null>(null)
  const transformStartRef = useRef<Record<
    string,
    { x: number; y: number; width: number; height: number; rotation: number }
  > | null>(null)

  const selectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds])
  const nodesById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const renderedNodes = useMemo(() => [...nodes].sort((a, b) => a.layer - b.layer), [nodes])
  const displayWidth = formatCanvasDisplay(
    pixelsToDisplay(canvas.width, canvas.unit, canvas.dpi),
    canvas.unit,
  )
  const displayHeight = formatCanvasDisplay(
    pixelsToDisplay(canvas.height, canvas.unit, canvas.dpi),
    canvas.unit,
  )
  const canvasMetaText = `${canvas.width} x ${canvas.height} px (${displayWidth} x ${displayHeight} ${canvas.unit}) at ${canvas.dpi} DPI`
  const imageAssetIds = useMemo(
    () => renderedNodes.filter((node) => node.type === 'image').map((node) => node.assetId),
    [renderedNodes],
  )
  const imageAssets = useImageAssets(imageAssetIds, !IS_TEST_MODE)
  const [zoom, setZoom] = useState(1)
  const zoomPercent = Math.round(zoom * 100)

  const zoomOut = () => {
    setZoom((current) => Math.max(MIN_ZOOM, Math.round((current - ZOOM_STEP) * 100) / 100))
  }

  const zoomIn = () => {
    setZoom((current) => Math.min(MAX_ZOOM, Math.round((current + ZOOM_STEP) * 100) / 100))
  }

  const resetZoom = () => {
    setZoom(1)
  }

  useEffect(() => {
    if (IS_TEST_MODE) {
      return
    }

    const transformer = transformerRef.current
    if (!transformer) {
      return
    }

    const refs = selectedNodeIds
      .map((nodeId) => nodeRefs.current[nodeId])
      .filter((ref): ref is Konva.Shape => Boolean(ref))

    transformer.nodes(refs)
    transformer.getLayer()?.batchDraw()
  }, [selectedNodeIds, renderedNodes])

  useEffect(() => {
    if (!onStageReady) {
      return
    }

    if (IS_TEST_MODE) {
      onStageReady(TEST_STAGE_STUB)
      return () => {
        onStageReady(null)
      }
    }

    onStageReady(stageRef.current)
    return () => {
      onStageReady(null)
    }
  }, [onStageReady])

  useEffect(() => {
    if (IS_TEST_MODE) {
      return
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableKeyboardTarget(event)) {
        return
      }

      const isArrowKey =
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight'
      if (isArrowKey && event.repeat) {
        return
      }

      const hasModifier = event.metaKey || event.ctrlKey
      if (hasModifier && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) {
          redo()
        } else {
          undo()
        }
        return
      }

      if (!hasModifier && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault()
        deleteSelection()
        return
      }

      const step = event.shiftKey ? 10 : 1
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        nudgeSelection(0, -step)
        return
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault()
        nudgeSelection(0, step)
        return
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        nudgeSelection(-step, 0)
        return
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault()
        nudgeSelection(step, 0)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [deleteSelection, nudgeSelection, redo, undo])

  const setNodeRef = (nodeId: string, ref: Konva.Shape | null) => {
    if (!ref) {
      delete nodeRefs.current[nodeId]
      return
    }

    nodeRefs.current[nodeId] = ref
  }

  const onNodeMouseDown = (event: KonvaEventObject<MouseEvent>, nodeId: string) => {
    event.cancelBubble = true
    const node = nodesById.get(nodeId)

    if (linePatternActive && node?.type === 'shape' && node.shapeType === 'line') {
      selectLinePatternNode(nodeId)
      return
    }

    if (event.evt.shiftKey) {
      selectNode(nodeId, true)
      return
    }

    selectOnlyNode(nodeId)
  }

  const onDragStart = (nodeId: string) => {
    const activeSelection = selectedSet.has(nodeId) ? [...selectedNodeIds] : [nodeId]
    const startPositions: Record<string, { x: number; y: number }> = {}

    for (const selectedNodeId of activeSelection) {
      const node = nodesById.get(selectedNodeId)
      if (!node) {
        continue
      }

      startPositions[selectedNodeId] = { x: node.x, y: node.y }
    }

    if (!selectedSet.has(nodeId)) {
      selectOnlyNode(nodeId)
    }

    dragSessionRef.current = {
      selectedIds: activeSelection,
      startPositions,
      draggedId: nodeId,
    }
    dragResultRef.current = null
    clearGuides()
  }

  const onDragMove = (event: KonvaEventObject<MouseEvent | TouchEvent>) => {
    const session = dragSessionRef.current
    if (!session) {
      return
    }

    const draggedStart = session.startPositions[session.draggedId]
    if (!draggedStart) {
      return
    }

    const dxRaw = event.target.x() - draggedStart.x
    const dyRaw = event.target.y() - draggedStart.y
    const provisionalPositions: Record<string, { x: number; y: number }> = {}

    for (const selectedNodeId of session.selectedIds) {
      const start = session.startPositions[selectedNodeId]
      if (!start) {
        continue
      }

      provisionalPositions[selectedNodeId] = {
        x: start.x + dxRaw,
        y: start.y + dyRaw,
      }
    }

    const bounds = getSelectionBounds(nodes, session.selectedIds, provisionalPositions)
    if (!bounds) {
      return
    }

    const targets = collectSnapTargets(canvas, nodes, session.selectedIds)
    const snap = snapBounds(bounds, targets, SNAP_THRESHOLD)
    const clampedSnap = clampBoundsDeltaToCanvas(bounds, canvas, snap.deltaX, snap.deltaY)
    const dx = dxRaw + clampedSnap.deltaX
    const dy = dyRaw + clampedSnap.deltaY
    const nextPositions: Record<string, { x: number; y: number }> = {}

    for (const selectedNodeId of session.selectedIds) {
      const start = session.startPositions[selectedNodeId]
      if (!start) {
        continue
      }

      const next = {
        x: start.x + dx,
        y: start.y + dy,
      }
      nextPositions[selectedNodeId] = next

      const ref = nodeRefs.current[selectedNodeId]
      if (ref) {
        ref.position(next)
      }
    }

    const guideState = toGuideState(snap.guides)
    setGuides(guideState)
    event.target.getLayer()?.batchDraw()
    dragResultRef.current = nextPositions
  }

  const onDragEnd = () => {
    const session = dragSessionRef.current
    const finalPositions = dragResultRef.current

    if (session && finalPositions) {
      const updates: Record<string, NodeTransformUpdate> = {}

      for (const selectedNodeId of session.selectedIds) {
        const start = session.startPositions[selectedNodeId]
        const end = finalPositions[selectedNodeId]
        if (!start || !end) {
          continue
        }

        if (start.x === end.x && start.y === end.y) {
          continue
        }

        updates[selectedNodeId] = {
          x: end.x,
          y: end.y,
        }
      }

      if (Object.keys(updates).length > 0) {
        transformSelection(updates, 'Move selection')
      }
    }

    dragSessionRef.current = null
    dragResultRef.current = null
    clearGuides()
  }

  const onTransformStart = () => {
    const baseline: Record<
      string,
      { x: number; y: number; width: number; height: number; rotation: number }
    > = {}

    for (const nodeId of selectedNodeIds) {
      const ref = nodeRefs.current[nodeId]
      const node = nodesById.get(nodeId)
      if (!node || !ref) {
        continue
      }

      baseline[nodeId] = {
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        rotation: node.rotation,
      }
    }

    transformStartRef.current = baseline
    clearGuides()
  }

  const onTransform = () => {
    if (selectedNodeIds.length === 0) {
      return
    }

    const fallback = Object.fromEntries(
      nodes.map((node) => [
        node.id,
        { x: node.x, y: node.y, width: node.width, height: node.height },
      ]),
    )
    const bounds = getLiveBoundsFromRefs(selectedNodeIds, nodeRefs.current, fallback)
    if (!bounds) {
      return
    }

    const targets = collectSnapTargets(canvas, nodes, selectedNodeIds)
    const snap = snapBounds(bounds, targets, SNAP_THRESHOLD)

    const clampedSnap = clampBoundsDeltaToCanvas(bounds, canvas, snap.deltaX, snap.deltaY)

    if (clampedSnap.deltaX !== 0 || clampedSnap.deltaY !== 0) {
      for (const nodeId of selectedNodeIds) {
        const ref = nodeRefs.current[nodeId]
        if (!ref) {
          continue
        }

        ref.x(ref.x() + clampedSnap.deltaX)
        ref.y(ref.y() + clampedSnap.deltaY)
      }

      transformerRef.current?.getLayer()?.batchDraw()
    }

    const guideState = toGuideState(snap.guides)
    setGuides(guideState)
  }

  const onTransformEnd = () => {
    const baseline = transformStartRef.current
    const updates: Record<string, NodeTransformUpdate> = {}

    for (const nodeId of selectedNodeIds) {
      const ref = nodeRefs.current[nodeId]
      const start = baseline?.[nodeId]
      if (!ref || !start) {
        continue
      }

      const width = Math.max(1, ref.width() * ref.scaleX())
      const height = Math.max(1, ref.height() * ref.scaleY())
      const x = ref.x()
      const y = ref.y()
      const rotation = ref.rotation()

      ref.scaleX(1)
      ref.scaleY(1)

      if (
        x === start.x &&
        y === start.y &&
        width === start.width &&
        height === start.height &&
        rotation === start.rotation
      ) {
        continue
      }

      updates[nodeId] = {
        x,
        y,
        width,
        height,
        rotation,
      }
    }

    if (Object.keys(updates).length > 0) {
      transformSelection(updates, 'Transform selection')
    }

    clearGuides()
    transformStartRef.current = null
    transformerRef.current?.getLayer()?.batchDraw()
  }

  const onStageMouseDown = (event: KonvaEventObject<MouseEvent>) => {
    if (event.target !== event.target.getStage()) {
      return
    }

    clearSelection()
    clearGuides()
  }

  if (IS_TEST_MODE) {
    return (
      <section className="card-panel canvas-card" data-testid="editor-canvas">
        <h2>Canvas</h2>
        <p className="canvas-meta">{canvasMetaText}</p>
        <div className="canvas-zoom-controls" aria-label="Canvas zoom controls">
          <button
            type="button"
            className="canvas-zoom-button"
            onClick={zoomOut}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out"
            title="Zoom out"
            data-testid="canvas-zoom-out"
          >
            -
          </button>
          <button
            type="button"
            className="canvas-zoom-reset"
            onClick={resetZoom}
            aria-label="Reset zoom"
            title="Reset zoom"
            data-testid="canvas-zoom-reset"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            className="canvas-zoom-button"
            onClick={zoomIn}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom in"
            title="Zoom in"
            data-testid="canvas-zoom-in"
          >
            +
          </button>
        </div>
        <div className="canvas-board" style={{ borderColor: accent }}>
          <article className="canvas-preview">
            <div className="canvas-preview-header">
              <strong>Interactive canvas enabled in browser runtime</strong>
              <span className="canvas-color-chip" style={{ backgroundColor: accent }} />
            </div>
            <div className="canvas-placeholder">
              Current node count: <strong>{nodes.length}</strong>
            </div>
          </article>
        </div>
      </section>
    )
  }

  return (
    <section className="card-panel canvas-card" data-testid="editor-canvas">
      <h2>Canvas</h2>
      <p className="canvas-meta">{canvasMetaText}</p>
      {!exportRendering ? (
        <div className="canvas-zoom-controls" aria-label="Canvas zoom controls">
          <button
            type="button"
            className="canvas-zoom-button"
            onClick={zoomOut}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out"
            title="Zoom out"
            data-testid="canvas-zoom-out"
          >
            -
          </button>
          <button
            type="button"
            className="canvas-zoom-reset"
            onClick={resetZoom}
            aria-label="Reset zoom"
            title="Reset zoom"
            data-testid="canvas-zoom-reset"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            className="canvas-zoom-button"
            onClick={zoomIn}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom in"
            title="Zoom in"
            data-testid="canvas-zoom-in"
          >
            +
          </button>
        </div>
      ) : null}
      <div className="canvas-board" style={{ borderColor: accent }}>
        <div
          className="canvas-stage-shell"
          data-testid="canvas-stage-shell"
          style={{
            width: canvas.width * zoom,
            height: canvas.height * zoom,
            ...(renderAsGrayscale ? { filter: 'grayscale(1)' } : {}),
            borderRadius:
              canvasCornerStyle === 'rounded' ? ROUNDED_CANVAS_RADIUS * zoom : undefined,
          }}
        >
          <Stage
            ref={(stage) => {
              stageRef.current = stage
            }}
            width={canvas.width}
            height={canvas.height}
            onMouseDown={onStageMouseDown}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
          >
            <Layer>
              <Rect
                x={0}
                y={0}
                width={canvas.width}
                height={canvas.height}
                fill={backgroundColor}
                cornerRadius={canvasCornerStyle === 'rounded' ? ROUNDED_CANVAS_RADIUS : 0}
                listening={false}
              />
              {renderedNodes.map((node) => {
                const isSelected = !exportRendering && selectedSet.has(node.id)

                if (node.type === 'text') {
                  return (
                    <KonvaText
                      key={node.id}
                      id={node.id}
                      ref={(ref) => {
                        setNodeRef(node.id, ref)
                      }}
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      text={node.text}
                      fontFamily={resolveFontFamily(node.fontFamily)}
                      fontSize={node.fontSize}
                      lineHeight={node.lineHeight}
                      align={node.align}
                      fontStyle={getNodeFontStyle(node.fontWeight)}
                      fill={node.color}
                      opacity={node.opacity}
                      rotation={node.rotation}
                      visible={node.visible}
                      draggable={!node.locked}
                      stroke={isSelected ? accent : undefined}
                      strokeWidth={isSelected ? 1 : 0}
                      onMouseDown={(event) => {
                        onNodeMouseDown(event, node.id)
                      }}
                      onDragStart={() => {
                        onDragStart(node.id)
                      }}
                      onDragMove={onDragMove}
                      onDragEnd={onDragEnd}
                    />
                  )
                }

                if (node.type === 'shape') {
                  if (node.shapeType === 'ellipse') {
                    const ellipsePoints = createEllipsePoints(node.width, node.height)

                    return (
                      <Line
                        key={node.id}
                        id={node.id}
                        ref={(ref) => {
                          setNodeRef(node.id, ref)
                        }}
                        x={node.x}
                        y={node.y}
                        points={ellipsePoints}
                        closed
                        fill={node.fill}
                        stroke={isSelected ? accent : node.stroke}
                        strokeWidth={isSelected ? 2 : node.strokeWidth}
                        opacity={node.opacity}
                        rotation={node.rotation}
                        visible={node.visible}
                        draggable={!node.locked}
                        onMouseDown={(event) => {
                          onNodeMouseDown(event, node.id)
                        }}
                        onDragStart={() => {
                          onDragStart(node.id)
                        }}
                        onDragMove={onDragMove}
                        onDragEnd={onDragEnd}
                      />
                    )
                  }

                  if (node.shapeType === 'line') {
                    return (
                      <Line
                        key={node.id}
                        id={node.id}
                        ref={(ref) => {
                          setNodeRef(node.id, ref)
                        }}
                        x={node.x}
                        y={node.y}
                        points={[0, 0, node.width, node.height]}
                        stroke={isSelected ? accent : node.stroke}
                        strokeWidth={Math.max(1, node.strokeWidth)}
                        opacity={node.opacity}
                        rotation={node.rotation}
                        visible={node.visible}
                        draggable={!node.locked}
                        lineCap="round"
                        lineJoin="round"
                        hitStrokeWidth={Math.max(8, node.strokeWidth + 4)}
                        onMouseDown={(event) => {
                          onNodeMouseDown(event, node.id)
                        }}
                        onDragStart={() => {
                          onDragStart(node.id)
                        }}
                        onDragMove={onDragMove}
                        onDragEnd={onDragEnd}
                      />
                    )
                  }

                  return (
                    <Rect
                      key={node.id}
                      id={node.id}
                      ref={(ref) => {
                        setNodeRef(node.id, ref)
                      }}
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      fill={node.fill}
                      stroke={isSelected ? accent : node.stroke}
                      strokeWidth={isSelected ? 2 : node.strokeWidth}
                      cornerRadius={node.shapeType === 'roundedRect' ? node.cornerRadius : 0}
                      opacity={node.opacity}
                      rotation={node.rotation}
                      visible={node.visible}
                      draggable={!node.locked}
                      onMouseDown={(event) => {
                        onNodeMouseDown(event, node.id)
                      }}
                      onDragStart={() => {
                        onDragStart(node.id)
                      }}
                      onDragMove={onDragMove}
                      onDragEnd={onDragEnd}
                    />
                  )
                }

                const loadedImage = imageAssets[node.assetId]
                const shouldUseCoverCrop = loadedImage && node.fit === 'cover'
                const crop = shouldUseCoverCrop
                  ? getImageCoverCrop(
                      loadedImage,
                      Math.max(1, node.width),
                      Math.max(1, node.height),
                    )
                  : undefined

                if (loadedImage) {
                  return (
                    <KonvaImage
                      key={node.id}
                      id={node.id}
                      ref={(ref) => {
                        setNodeRef(node.id, ref)
                      }}
                      image={loadedImage}
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      crop={crop}
                      opacity={node.opacity}
                      rotation={node.rotation}
                      visible={node.visible}
                      draggable={!node.locked}
                      stroke={isSelected ? accent : undefined}
                      strokeWidth={isSelected ? 2 : 0}
                      onMouseDown={(event) => {
                        onNodeMouseDown(event, node.id)
                      }}
                      onDragStart={() => {
                        onDragStart(node.id)
                      }}
                      onDragMove={onDragMove}
                      onDragEnd={onDragEnd}
                    />
                  )
                }

                return (
                  <Rect
                    key={node.id}
                    id={node.id}
                    ref={(ref) => {
                      setNodeRef(node.id, ref)
                    }}
                    x={node.x}
                    y={node.y}
                    width={node.width}
                    height={node.height}
                    fill="#c9d4dd"
                    stroke={isSelected ? accent : '#7c8d9f'}
                    strokeWidth={isSelected ? 2 : 1}
                    dash={[8, 4]}
                    opacity={node.opacity}
                    rotation={node.rotation}
                    visible={node.visible}
                    draggable={!node.locked}
                    onMouseDown={(event) => {
                      onNodeMouseDown(event, node.id)
                    }}
                    onDragStart={() => {
                      onDragStart(node.id)
                    }}
                    onDragMove={onDragMove}
                    onDragEnd={onDragEnd}
                  />
                )
              })}
              {!exportRendering && selectedNodeIds.length > 0 ? (
                <Transformer
                  ref={transformerRef}
                  rotateEnabled
                  borderStroke={accent}
                  anchorStroke={accent}
                  anchorFill="#ffffff"
                  anchorSize={8}
                  rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
                  rotationSnapTolerance={6}
                  onTransformStart={onTransformStart}
                  onTransform={onTransform}
                  onTransformEnd={onTransformEnd}
                />
              ) : null}
            </Layer>
            {!exportRendering && guides.active ? (
              <Layer listening={false}>
                {guides.vertical.map((position) => (
                  <Line
                    key={`guide-v-${position}`}
                    points={[position, 0, position, canvas.height]}
                    stroke="#d64545"
                    strokeWidth={1}
                    dash={[4, 4]}
                  />
                ))}
                {guides.horizontal.map((position) => (
                  <Line
                    key={`guide-h-${position}`}
                    points={[0, position, canvas.width, position]}
                    stroke="#d64545"
                    strokeWidth={1}
                    dash={[4, 4]}
                  />
                ))}
              </Layer>
            ) : null}
          </Stage>
        </div>
      </div>
      <p className="canvas-guide-debug" data-testid="canvas-guide-count">
        {guides.vertical.length + guides.horizontal.length}
      </p>
    </section>
  )
}
