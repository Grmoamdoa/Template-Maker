export type CanvasUnit = 'px' | 'in' | 'mm'

export type TextAlign = 'left' | 'center' | 'right'
export type ShapeKind = 'rect' | 'roundedRect' | 'ellipse' | 'line'
export type ImageFit = 'cover' | 'contain' | 'stretch'
export type CanvasCornerStyle = 'square' | 'rounded'

export interface CanvasSize {
  width: number
  height: number
  unit: CanvasUnit
  dpi: number
}

export interface ProjectMetadata {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

interface SceneNodeBase {
  id: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  visible: boolean
  locked: boolean
  layer: number
}

export interface TextNode extends SceneNodeBase {
  type: 'text'
  text: string
  fontFamily: string
  fontSize: number
  fontWeight: number
  lineHeight: number
  align: TextAlign
  color: string
}

export interface ShapeNode extends SceneNodeBase {
  type: 'shape'
  shapeType: ShapeKind
  fill: string
  stroke: string
  strokeWidth: number
  cornerRadius: number
}

export interface ImageNode extends SceneNodeBase {
  type: 'image'
  assetId: string
  fit: ImageFit
}

export type SceneNode = TextNode | ShapeNode | ImageNode

export interface ProjectBackground {
  color: string
  cornerStyle: CanvasCornerStyle
}

export interface ProjectDocumentV1 {
  schemaVersion: 1
  metadata: ProjectMetadata
  canvas: CanvasSize
  background: ProjectBackground
  nodes: SceneNode[]
}

export interface LegacyProjectDocumentV0 {
  schemaVersion: 0
  metadata: ProjectMetadata
  canvas: CanvasSize
}

export const PROJECT_SCHEMA_VERSION = 1 as const

export const DEFAULT_CANVAS_SIZE: CanvasSize = {
  width: 1200,
  height: 675,
  unit: 'px',
  dpi: 300,
}

function createStarterNodes(): SceneNode[] {
  return [
    {
      id: 'node-shape-card',
      type: 'shape',
      x: 120,
      y: 88,
      width: 520,
      height: 290,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      layer: 0,
      shapeType: 'roundedRect',
      fill: '#f2f5f8',
      stroke: '#8fa0b3',
      strokeWidth: 2,
      cornerRadius: 24,
    },
    {
      id: 'node-text-title',
      type: 'text',
      x: 156,
      y: 140,
      width: 440,
      height: 72,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      layer: 1,
      text: 'Template Title',
      fontFamily: 'IBM Plex Sans',
      fontSize: 42,
      fontWeight: 600,
      lineHeight: 1.1,
      align: 'left',
      color: '#1d2b36',
    },
    {
      id: 'node-text-body',
      type: 'text',
      x: 156,
      y: 232,
      width: 440,
      height: 94,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      layer: 2,
      text: 'Shift-click to multi-select and move objects together.',
      fontFamily: 'IBM Plex Sans',
      fontSize: 22,
      fontWeight: 400,
      lineHeight: 1.35,
      align: 'left',
      color: '#304352',
    },
  ]
}

function createDocumentId(): string {
  const randomId = globalThis.crypto?.randomUUID()
  if (randomId) {
    return randomId
  }

  return `template-${Date.now()}`
}

export function createDefaultProjectDocument(
  name = 'Untitled template',
  canvas: CanvasSize = DEFAULT_CANVAS_SIZE,
): ProjectDocumentV1 {
  const now = new Date().toISOString()

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    metadata: {
      id: createDocumentId(),
      name,
      createdAt: now,
      updatedAt: now,
    },
    canvas,
    background: {
      color: '#ffffff',
      cornerStyle: 'square',
    },
    nodes: createStarterNodes(),
  }
}
