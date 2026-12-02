import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import { applyPatches, current, enablePatches, produceWithPatches, type Patch } from 'immer'
import {
  CANVAS_MAX_DPI,
  CANVAS_MIN_DPI,
  createDefaultProjectDocument,
  DEFAULT_CANVAS_SIZE,
  getPresetById,
  loadDocument,
  normalizeCanvasPixels,
  type CanvasCornerStyle,
  type CanvasSize,
  type CanvasUnit,
  type ImageFit,
  type ImageNode,
  type ProjectDocumentV1,
  type SceneNode,
  type ShapeKind,
  type ShapeNode,
  type TextAlign,
  type TextNode,
} from '../model'

enablePatches()

const MAX_HISTORY_ENTRIES = 100
const MAX_LINE_PATTERN_INSERTIONS = 500

export interface HistoryState {
  canUndo: boolean
  canRedo: boolean
}

export interface SelectionState {
  selectedNodeIds: string[]
}

export interface GuidesState {
  vertical: number[]
  horizontal: number[]
  active: boolean
}

export interface CommandEntry {
  id: string
  label: string
  redoPatches: Patch[]
  undoPatches: Patch[]
  timestamp: string
}

export interface HistoryStackState {
  past: CommandEntry[]
  future: CommandEntry[]
}

export interface NodeTransformUpdate {
  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number
}

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6})$/

const DEFAULT_TEXT_FONT_FAMILY = 'IBM Plex Sans'
const DEFAULT_TEXT_COLOR = '#1D2B36'

const TEXT_ALIGN_OPTIONS: TextAlign[] = ['left', 'center', 'right']
const IMAGE_FIT_OPTIONS: ImageFit[] = ['cover', 'contain', 'stretch']
const CANVAS_CORNER_STYLE_OPTIONS: CanvasCornerStyle[] = ['square', 'rounded']
const INSERT_OFFSET_PX = 24

const SHAPE_FILL_DEFAULTS: Record<ShapeKind, string> = {
  rect: '#CFE2F3',
  roundedRect: '#DDEBFF',
  ellipse: '#F6D7A6',
  line: '#557799',
}

const SHAPE_STROKE_DEFAULTS: Record<ShapeKind, string> = {
  rect: '#4A6785',
  roundedRect: '#516EA0',
  ellipse: '#8F6732',
  line: '#3D5E7D',
}

export interface TextNodePatch {
  text?: string
  fontFamily?: string
  fontSize?: number
  fontWeight?: number
  lineHeight?: number
  align?: TextAlign
  color?: string
}

export interface ShapeNodePatch {
  fill?: string
  stroke?: string
  strokeWidth?: number
  cornerRadius?: number
}

export interface ImageNodePatch {
  fit?: ImageFit
}

export interface InsertImageNodeInput {
  assetId: string
  width: number
  height: number
}

interface EditorState {
  document: ProjectDocumentV1
  previewGrayscale: boolean
  history: HistoryState
  historyStack: HistoryStackState
  selection: SelectionState
  guides: GuidesState
  replaceDocument: (document: ProjectDocumentV1) => void
  renameProject: (name: string) => void
  setCanvasSize: (size: CanvasSize) => void
  setCanvasUnit: (unit: CanvasUnit) => void
  setCanvasDpi: (dpi: number) => void
  applyCanvasPreset: (presetId: string) => void
  selectNode: (nodeId: string, additive?: boolean) => void
  selectLinePatternNode: (nodeId: string) => void
  selectOnlyNode: (nodeId: string | null) => void
  clearSelection: () => void
  setGuides: (guides: Omit<GuidesState, 'active'>) => void
  clearGuides: () => void
  deleteNodeById: (nodeId: string) => void
  deleteSelection: () => void
  insertTextNode: () => void
  insertShapeNode: (shapeType: ShapeKind) => void
  insertImageNodeFromAsset: (input: InsertImageNodeInput) => void
  fillLinesBetweenSelection: (count: number) => void
  distributeSelectedLines: () => void
  updateTextNode: (nodeId: string, patch: TextNodePatch) => void
  updateShapeNode: (nodeId: string, patch: ShapeNodePatch) => void
  updateImageNode: (nodeId: string, patch: ImageNodePatch) => void
  setBackgroundColor: (color: string) => void
  setCanvasCornerStyle: (cornerStyle: CanvasCornerStyle) => void
  transformSelection: (updates: Record<string, NodeTransformUpdate>, label?: string) => void
  nudgeSelection: (dx: number, dy: number) => void
  commitCommand: (label: string, recipe: (draft: ProjectDocumentV1) => void) => void
  undo: () => void
  redo: () => void
  togglePreview: () => void
}

function createCommandId(): string {
  const randomId = globalThis.crypto?.randomUUID()
  if (randomId) {
    return randomId
  }

  return `command-${Date.now()}`
}

function updateHistoryFlags(state: Pick<EditorState, 'history' | 'historyStack'>): void {
  state.history.canUndo = state.historyStack.past.length > 0
  state.history.canRedo = state.historyStack.future.length > 0
}

function createNodeId(prefix: string): string {
  const randomId = globalThis.crypto?.randomUUID()
  if (randomId) {
    return `${prefix}-${randomId}`
  }

  return `${prefix}-${Date.now()}`
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizeDpi(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_CANVAS_SIZE.dpi
  }

  return Math.round(clampNumber(value, CANVAS_MIN_DPI, CANVAS_MAX_DPI))
}

function normalizeHexColor(value: string): string | null {
  const normalized = value.trim().toUpperCase()
  if (!HEX_COLOR_REGEX.test(normalized)) {
    return null
  }

  return normalized
}

function getNextLayer(nodes: SceneNode[]): number {
  if (nodes.length === 0) {
    return 0
  }

  return Math.max(...nodes.map((node) => node.layer)) + 1
}

function getCenteredPosition(
  canvas: CanvasSize,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: Math.round((canvas.width - width) / 2),
    y: Math.round((canvas.height - height) / 2),
  }
}

function clampNodeToCanvas<T extends SceneNode>(canvas: CanvasSize, node: T): T {
  if ('type' in node && node.type === 'shape' && node.shapeType === 'line') {
    const rotation = (node.rotation * Math.PI) / 180
    const endX = node.x + node.width * Math.cos(rotation) - node.height * Math.sin(rotation)
    const endY = node.y + node.width * Math.sin(rotation) + node.height * Math.cos(rotation)
    const left = Math.min(node.x, endX)
    const right = Math.max(node.x, endX)
    const top = Math.min(node.y, endY)
    const bottom = Math.max(node.y, endY)

    if (left < 0) {
      node.x -= left
    } else if (right > canvas.width) {
      node.x -= right - canvas.width
    }

    if (top < 0) {
      node.y -= top
    } else if (bottom > canvas.height) {
      node.y -= bottom - canvas.height
    }

    return node
  }

  node.width = Math.min(node.width, canvas.width)
  node.height = Math.min(node.height, canvas.height)
  node.x = clampNumber(node.x, 0, Math.max(0, canvas.width - node.width))
  node.y = clampNumber(node.y, 0, Math.max(0, canvas.height - node.height))
  return node
}

function positionOverlaps(
  left: Pick<SceneNode, 'x' | 'y' | 'width' | 'height'>,
  right: Pick<SceneNode, 'x' | 'y' | 'width' | 'height'>,
): boolean {
  return (
    Math.round(left.x) === Math.round(right.x) &&
    Math.round(left.y) === Math.round(right.y) &&
    Math.round(left.width) === Math.round(right.width) &&
    Math.round(left.height) === Math.round(right.height)
  )
}

function staggerInsertedNode<T extends SceneNode>(
  canvas: CanvasSize,
  nodes: SceneNode[],
  node: T,
  isSameTool: (candidate: SceneNode) => boolean,
): T {
  const matchingNodes = nodes.filter(isSameTool)
  let offsetSteps = 0

  while (offsetSteps < 12 && matchingNodes.some((candidate) => positionOverlaps(candidate, node))) {
    offsetSteps += 1
    node.x += INSERT_OFFSET_PX
    node.y += INSERT_OFFSET_PX
    clampNodeToCanvas(canvas, node)
  }

  return node
}

function fitImageSizeToCanvas(
  canvas: CanvasSize,
  width: number,
  height: number,
): { width: number; height: number } {
  const sourceWidth = Math.max(1, width)
  const sourceHeight = Math.max(1, height)

  const maxWidth = canvas.width * 0.6
  const maxHeight = canvas.height * 0.6
  const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight, 1)

  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  }
}

function createDefaultTextNode(canvas: CanvasSize, layer: number): TextNode {
  const width = Math.max(240, Math.round(canvas.width * 0.4))
  const height = 140
  const { x, y } = getCenteredPosition(canvas, width, height)

  return {
    id: createNodeId('node-text'),
    type: 'text',
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    layer,
    text: 'New text',
    fontFamily: DEFAULT_TEXT_FONT_FAMILY,
    fontSize: 48,
    fontWeight: 400,
    lineHeight: 1.2,
    align: 'left',
    color: DEFAULT_TEXT_COLOR,
  }
}

function createDefaultShapeNode(
  canvas: CanvasSize,
  shapeType: ShapeKind,
  layer: number,
): ShapeNode {
  const width = shapeType === 'line' ? 320 : 260
  const height = shapeType === 'line' ? 0 : 180
  const { x, y } = getCenteredPosition(canvas, width, height)

  return {
    id: createNodeId(`node-shape-${shapeType}`),
    type: 'shape',
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    layer,
    shapeType,
    fill: SHAPE_FILL_DEFAULTS[shapeType],
    stroke: SHAPE_STROKE_DEFAULTS[shapeType],
    strokeWidth: shapeType === 'line' ? 4 : 2,
    cornerRadius: shapeType === 'roundedRect' ? 24 : 0,
  }
}

function createDefaultImageNode(
  canvas: CanvasSize,
  layer: number,
  input: InsertImageNodeInput,
): ImageNode | null {
  const assetId = input.assetId.trim()
  if (assetId.length === 0) {
    return null
  }

  const fitted = fitImageSizeToCanvas(canvas, input.width, input.height)
  const { x, y } = getCenteredPosition(canvas, fitted.width, fitted.height)

  return {
    id: createNodeId('node-image'),
    type: 'image',
    x,
    y,
    width: fitted.width,
    height: fitted.height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    layer,
    assetId,
    fit: 'cover',
  }
}

function applyNodeTransformUpdate(
  canvas: CanvasSize,
  node: SceneNode,
  update: NodeTransformUpdate,
): void {
  if (typeof update.x === 'number') {
    node.x = update.x
  }
  if (typeof update.y === 'number') {
    node.y = update.y
  }
  if (typeof update.width === 'number') {
    node.width = Math.max(1, update.width)
  }
  if (typeof update.height === 'number') {
    node.height =
      node.type === 'shape' && node.shapeType === 'line'
        ? update.height
        : Math.max(1, update.height)
  }
  if (typeof update.rotation === 'number') {
    node.rotation = update.rotation
  }

  clampNodeToCanvas(canvas, node)
}

function commitDocumentCommand(
  state: EditorState,
  label: string,
  recipe: (draft: ProjectDocumentV1) => void,
): void {
  const baseDocument = current(state.document)
  const [, proposedRedoPatches] = produceWithPatches(baseDocument, recipe)
  if (proposedRedoPatches.length === 0) {
    return
  }

  const commandTimestamp = new Date().toISOString()
  const [nextDocument, redoPatches, undoPatches] = produceWithPatches(baseDocument, (draft) => {
    recipe(draft)
    draft.metadata.updatedAt = commandTimestamp
  })

  state.document = nextDocument
  state.historyStack.past.push({
    id: createCommandId(),
    label,
    redoPatches,
    undoPatches,
    timestamp: commandTimestamp,
  })

  if (state.historyStack.past.length > MAX_HISTORY_ENTRIES) {
    state.historyStack.past.shift()
  }

  state.historyStack.future = []
  updateHistoryFlags(state)
}

export const useEditorStore = create<EditorState>()(
  immer((set) => ({
    document: createDefaultProjectDocument('Untitled template', DEFAULT_CANVAS_SIZE),
    previewGrayscale: false,
    history: {
      canUndo: false,
      canRedo: false,
    },
    historyStack: {
      past: [],
      future: [],
    },
    selection: {
      selectedNodeIds: [],
    },
    guides: {
      vertical: [],
      horizontal: [],
      active: false,
    },
    replaceDocument: (document) => {
      set((state) => {
        state.document = loadDocument(document)
        state.history = {
          canUndo: false,
          canRedo: false,
        }
        state.historyStack = {
          past: [],
          future: [],
        }
        state.selection.selectedNodeIds = []
        state.guides.vertical = []
        state.guides.horizontal = []
        state.guides.active = false
      })
    },
    renameProject: (name) => {
      set((state) => {
        commitDocumentCommand(state, 'Rename project', (draft) => {
          const normalizedName = name.trim()
          draft.metadata.name = normalizedName.length > 0 ? normalizedName : 'Untitled template'
        })
      })
    },
    setCanvasSize: (size) => {
      set((state) => {
        const normalizedPixels = normalizeCanvasPixels(size.width, size.height)
        const normalizedDpi = normalizeDpi(size.dpi)
        commitDocumentCommand(state, 'Resize canvas', (draft) => {
          draft.canvas = {
            width: normalizedPixels.width,
            height: normalizedPixels.height,
            unit: size.unit,
            dpi: normalizedDpi,
          }
        })
      })
    },
    setCanvasUnit: (unit) => {
      if (unit !== 'px' && unit !== 'in' && unit !== 'mm') {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Change canvas unit', (draft) => {
          draft.canvas.unit = unit
        })
      })
    },
    setCanvasDpi: (dpi) => {
      const normalizedDpi = normalizeDpi(dpi)
      set((state) => {
        commitDocumentCommand(state, 'Change canvas DPI', (draft) => {
          if (draft.canvas.dpi === normalizedDpi) {
            return
          }

          if (draft.canvas.unit === 'px') {
            draft.canvas.dpi = normalizedDpi
            return
          }

          const previousDpi = draft.canvas.dpi
          const widthInches = draft.canvas.width / previousDpi
          const heightInches = draft.canvas.height / previousDpi
          const normalizedPixels = normalizeCanvasPixels(
            widthInches * normalizedDpi,
            heightInches * normalizedDpi,
          )

          draft.canvas.width = normalizedPixels.width
          draft.canvas.height = normalizedPixels.height
          draft.canvas.dpi = normalizedDpi
        })
      })
    },
    applyCanvasPreset: (presetId) => {
      const preset = getPresetById(presetId)
      if (!preset) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Apply canvas preset', (draft) => {
          draft.canvas.width = preset.widthPx
          draft.canvas.height = preset.heightPx
          draft.canvas.dpi = preset.dpi
          draft.canvas.unit = preset.preferredUnit
        })
      })
    },
    selectNode: (nodeId, additive = false) => {
      set((state) => {
        if (!additive) {
          state.selection.selectedNodeIds = [nodeId]
          return
        }

        const isSelected = state.selection.selectedNodeIds.includes(nodeId)
        state.selection.selectedNodeIds = isSelected
          ? state.selection.selectedNodeIds.filter((id) => id !== nodeId)
          : [...state.selection.selectedNodeIds, nodeId]
      })
    },
    selectLinePatternNode: (nodeId) => {
      set((state) => {
        const target = state.document.nodes.find((node): node is ShapeNode => {
          return node.id === nodeId && node.type === 'shape' && node.shapeType === 'line'
        })
        if (!target) {
          return
        }

        const currentSelection = state.selection.selectedNodeIds
        if (currentSelection.includes(nodeId)) {
          state.selection.selectedNodeIds = currentSelection.filter((id) => id !== nodeId)
          return
        }

        const selectedLines = currentSelection
          .map((id) => {
            return state.document.nodes.find((node): node is ShapeNode => {
              return node.id === id && node.type === 'shape' && node.shapeType === 'line'
            })
          })
          .filter((node): node is ShapeNode => Boolean(node))

        const firstLine = selectedLines[0]
        if (firstLine && selectedLines.length === 1) {
          commitDocumentCommand(state, 'Match line pattern boundary', (draft) => {
            const draftTarget = draft.nodes.find((node): node is ShapeNode => node.id === nodeId)
            if (!draftTarget) {
              return
            }

            draftTarget.width = firstLine.width
            draftTarget.height = firstLine.height
            draftTarget.rotation = firstLine.rotation
            draftTarget.stroke = firstLine.stroke
            draftTarget.strokeWidth = firstLine.strokeWidth
            draftTarget.opacity = firstLine.opacity
          })
        }

        state.selection.selectedNodeIds = [...currentSelection, nodeId]
      })
    },
    selectOnlyNode: (nodeId) => {
      set((state) => {
        state.selection.selectedNodeIds = nodeId ? [nodeId] : []
      })
    },
    clearSelection: () => {
      set((state) => {
        state.selection.selectedNodeIds = []
      })
    },
    setGuides: (guides) => {
      set((state) => {
        state.guides.vertical = [...guides.vertical]
        state.guides.horizontal = [...guides.horizontal]
        state.guides.active = guides.vertical.length > 0 || guides.horizontal.length > 0
      })
    },
    clearGuides: () => {
      set((state) => {
        state.guides.vertical = []
        state.guides.horizontal = []
        state.guides.active = false
      })
    },
    deleteNodeById: (nodeId) => {
      if (!nodeId) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Delete layer', (draft) => {
          draft.nodes = draft.nodes.filter((node) => node.id !== nodeId)
        })

        state.selection.selectedNodeIds = state.selection.selectedNodeIds.filter(
          (id) => id !== nodeId,
        )
        state.guides.vertical = []
        state.guides.horizontal = []
        state.guides.active = false
      })
    },
    deleteSelection: () => {
      set((state) => {
        const selected = new Set(state.selection.selectedNodeIds)
        if (selected.size === 0) {
          return
        }

        commitDocumentCommand(state, 'Delete selection', (draft) => {
          draft.nodes = draft.nodes.filter((node) => !selected.has(node.id))
        })

        state.selection.selectedNodeIds = []
        state.guides.vertical = []
        state.guides.horizontal = []
        state.guides.active = false
      })
    },
    insertTextNode: () => {
      set((state) => {
        let insertedNodeId: string | null = null

        commitDocumentCommand(state, 'Insert text', (draft) => {
          const nextLayer = getNextLayer(draft.nodes)
          const node = staggerInsertedNode(
            draft.canvas,
            draft.nodes,
            createDefaultTextNode(draft.canvas, nextLayer),
            (candidate) => candidate.type === 'text',
          )
          draft.nodes.push(node)
          insertedNodeId = node.id
        })

        if (insertedNodeId) {
          state.selection.selectedNodeIds = [insertedNodeId]
          state.guides.vertical = []
          state.guides.horizontal = []
          state.guides.active = false
        }
      })
    },
    insertShapeNode: (shapeType) => {
      set((state) => {
        let insertedNodeId: string | null = null

        commitDocumentCommand(state, 'Insert shape', (draft) => {
          const nextLayer = getNextLayer(draft.nodes)
          const node = staggerInsertedNode(
            draft.canvas,
            draft.nodes,
            createDefaultShapeNode(draft.canvas, shapeType, nextLayer),
            (candidate) => candidate.type === 'shape' && candidate.shapeType === shapeType,
          )
          draft.nodes.push(node)
          insertedNodeId = node.id
        })

        if (insertedNodeId) {
          state.selection.selectedNodeIds = [insertedNodeId]
          state.guides.vertical = []
          state.guides.horizontal = []
          state.guides.active = false
        }
      })
    },
    insertImageNodeFromAsset: (input) => {
      set((state) => {
        let insertedNodeId: string | null = null

        commitDocumentCommand(state, 'Insert image', (draft) => {
          const nextLayer = getNextLayer(draft.nodes)
          const node = createDefaultImageNode(draft.canvas, nextLayer, input)
          if (!node) {
            return
          }

          draft.nodes.push(
            staggerInsertedNode(
              draft.canvas,
              draft.nodes,
              node,
              (candidate) => candidate.type === 'image',
            ),
          )
          insertedNodeId = node.id
        })

        if (insertedNodeId) {
          state.selection.selectedNodeIds = [insertedNodeId]
          state.guides.vertical = []
          state.guides.horizontal = []
          state.guides.active = false
        }
      })
    },
    updateTextNode: (nodeId, patch) => {
      if (!nodeId) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Update text properties', (draft) => {
          const node = draft.nodes.find((candidate): candidate is TextNode => {
            return candidate.id === nodeId && candidate.type === 'text'
          })
          if (!node) {
            return
          }

          if (typeof patch.text === 'string') {
            node.text = patch.text
          }
          if (typeof patch.fontFamily === 'string') {
            const normalizedFamily = patch.fontFamily.trim()
            if (normalizedFamily.length > 0) {
              node.fontFamily = normalizedFamily
            }
          }
          if (typeof patch.fontSize === 'number' && Number.isFinite(patch.fontSize)) {
            node.fontSize = clampNumber(Math.round(patch.fontSize), 1, 512)
          }
          if (typeof patch.fontWeight === 'number' && Number.isFinite(patch.fontWeight)) {
            node.fontWeight = clampNumber(Math.round(patch.fontWeight), 100, 900)
          }
          if (typeof patch.lineHeight === 'number' && Number.isFinite(patch.lineHeight)) {
            node.lineHeight = clampNumber(patch.lineHeight, 0.1, 5)
          }
          if (patch.align && TEXT_ALIGN_OPTIONS.includes(patch.align)) {
            node.align = patch.align
          }
          if (typeof patch.color === 'string') {
            const normalizedColor = normalizeHexColor(patch.color)
            if (normalizedColor) {
              node.color = normalizedColor
            }
          }
        })
      })
    },
    updateShapeNode: (nodeId, patch) => {
      if (!nodeId) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Update shape properties', (draft) => {
          const node = draft.nodes.find((candidate): candidate is ShapeNode => {
            return candidate.id === nodeId && candidate.type === 'shape'
          })
          if (!node) {
            return
          }

          if (typeof patch.fill === 'string') {
            const normalizedFill = normalizeHexColor(patch.fill)
            if (normalizedFill) {
              node.fill = normalizedFill
            }
          }
          if (typeof patch.stroke === 'string') {
            const normalizedStroke = normalizeHexColor(patch.stroke)
            if (normalizedStroke) {
              node.stroke = normalizedStroke
            }
          }
          if (typeof patch.strokeWidth === 'number' && Number.isFinite(patch.strokeWidth)) {
            node.strokeWidth = clampNumber(patch.strokeWidth, 0, 128)
          }
          if (typeof patch.cornerRadius === 'number' && Number.isFinite(patch.cornerRadius)) {
            node.cornerRadius = clampNumber(patch.cornerRadius, 0, 2000)
          }
        })
      })
    },
    fillLinesBetweenSelection: (count) => {
      const normalizedCount = Math.round(clampNumber(count, 1, MAX_LINE_PATTERN_INSERTIONS))

      set((state) => {
        const selected = new Set(state.selection.selectedNodeIds)
        const selectedLines = state.document.nodes
          .filter((node): node is ShapeNode => {
            return selected.has(node.id) && node.type === 'shape' && node.shapeType === 'line'
          })
          .sort((left, right) => {
            if (left.y !== right.y) {
              return left.y - right.y
            }

            return left.x - right.x
          })

        if (selectedLines.length !== 2) {
          return
        }

        const [start, end] = selectedLines
        if (!start || !end) {
          return
        }

        const insertedIds: string[] = []
        commitDocumentCommand(state, 'Fill lines between selection', (draft) => {
          const nextLayerStart = getNextLayer(draft.nodes)

          for (let index = 1; index <= normalizedCount; index += 1) {
            const ratio = index / (normalizedCount + 1)
            const node: ShapeNode = {
              ...start,
              id: createNodeId('node-shape-line'),
              x: Math.round(start.x + (end.x - start.x) * ratio),
              y: Math.round(start.y + (end.y - start.y) * ratio),
              width: start.width,
              height: start.height,
              rotation: start.rotation,
              layer: nextLayerStart + index - 1,
            }
            draft.nodes.push(node)
            insertedIds.push(node.id)
          }
        })

        state.selection.selectedNodeIds = [...state.selection.selectedNodeIds, ...insertedIds]
      })
    },
    distributeSelectedLines: () => {
      set((state) => {
        const selected = new Set(state.selection.selectedNodeIds)
        const selectedLines = state.document.nodes
          .filter((node): node is ShapeNode => {
            return selected.has(node.id) && node.type === 'shape' && node.shapeType === 'line'
          })
          .sort((left, right) => {
            if (left.y !== right.y) {
              return left.y - right.y
            }

            return left.x - right.x
          })

        if (selectedLines.length < 3) {
          return
        }

        const first = selectedLines[0]
        const last = selectedLines[selectedLines.length - 1]
        if (!first || !last) {
          return
        }

        commitDocumentCommand(state, 'Distribute selected lines', (draft) => {
          for (let index = 1; index < selectedLines.length - 1; index += 1) {
            const line = selectedLines[index]
            if (!line) {
              continue
            }

            const target = draft.nodes.find((node): node is ShapeNode => node.id === line.id)
            if (!target) {
              continue
            }

            const ratio = index / (selectedLines.length - 1)
            target.x = Math.round(first.x + (last.x - first.x) * ratio)
            target.y = Math.round(first.y + (last.y - first.y) * ratio)
          }
        })
      })
    },
    updateImageNode: (nodeId, patch) => {
      if (!nodeId) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Update image properties', (draft) => {
          const node = draft.nodes.find((candidate): candidate is ImageNode => {
            return candidate.id === nodeId && candidate.type === 'image'
          })
          if (!node) {
            return
          }

          if (patch.fit && IMAGE_FIT_OPTIONS.includes(patch.fit)) {
            node.fit = patch.fit
          }
        })
      })
    },
    setBackgroundColor: (color) => {
      const normalizedColor = normalizeHexColor(color)
      if (!normalizedColor) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Update background color', (draft) => {
          draft.background.color = normalizedColor
        })
      })
    },
    setCanvasCornerStyle: (cornerStyle) => {
      if (!CANVAS_CORNER_STYLE_OPTIONS.includes(cornerStyle)) {
        return
      }

      set((state) => {
        commitDocumentCommand(state, 'Update canvas corner style', (draft) => {
          draft.background.cornerStyle = cornerStyle
        })
      })
    },
    transformSelection: (updates, label = 'Transform selection') => {
      const updateEntries = Object.entries(updates)
      if (updateEntries.length === 0) {
        return
      }

      set((state) => {
        const selected = new Set(state.selection.selectedNodeIds)
        commitDocumentCommand(state, label, (draft) => {
          for (const node of draft.nodes) {
            const next = updates[node.id]
            if (!next) {
              continue
            }

            if (selected.size > 0 && !selected.has(node.id)) {
              continue
            }

            applyNodeTransformUpdate(draft.canvas, node, next)
          }
        })
      })
    },
    nudgeSelection: (dx, dy) => {
      if (dx === 0 && dy === 0) {
        return
      }

      set((state) => {
        const selected = new Set(state.selection.selectedNodeIds)
        if (selected.size === 0) {
          return
        }

        commitDocumentCommand(state, 'Nudge selection', (draft) => {
          for (const node of draft.nodes) {
            if (!selected.has(node.id) || node.locked) {
              continue
            }

            node.x += dx
            node.y += dy
            clampNodeToCanvas(draft.canvas, node)
          }
        })
      })
    },
    commitCommand: (label, recipe) => {
      set((state) => {
        commitDocumentCommand(state, label, recipe)
      })
    },
    undo: () => {
      set((state) => {
        const command = state.historyStack.past.pop()
        if (!command) {
          return
        }

        const baseDocument = current(state.document)
        state.document = applyPatches(baseDocument, command.undoPatches) as ProjectDocumentV1
        state.historyStack.future.push(command)
        updateHistoryFlags(state)
      })
    },
    redo: () => {
      set((state) => {
        const command = state.historyStack.future.pop()
        if (!command) {
          return
        }

        const baseDocument = current(state.document)
        state.document = applyPatches(baseDocument, command.redoPatches) as ProjectDocumentV1
        state.historyStack.past.push(command)
        updateHistoryFlags(state)
      })
    },
    togglePreview: () => {
      set((state) => {
        state.previewGrayscale = !state.previewGrayscale
      })
    },
  })),
)
