import type Konva from 'konva'
import { PDFDocument } from 'pdf-lib'
import type { CanvasSize } from '../model'

const POINTS_PER_INCH = 72
const MM_PER_INCH = 25.4

export type ExportFormat = 'png' | 'pdf'
export type PdfFitBehavior = 'contain' | 'cover' | 'stretch'
export type PdfPagePreset =
  | 'canvas'
  | 'us-letter-portrait'
  | 'us-letter-landscape'
  | 'a4-portrait'
  | 'a4-landscape'

export interface ExportSettings {
  fileName: string
  formats: ExportFormat[]
  canvas: CanvasSize
  scale: number
  pdfPagePreset: PdfPagePreset
  pdfFit: PdfFitBehavior
}

export interface PdfPageSize {
  widthPts: number
  heightPts: number
}

export interface PdfPlacement {
  x: number
  y: number
  width: number
  height: number
}

const PDF_PAGE_PRESET_DIMENSIONS: Record<Exclude<PdfPagePreset, 'canvas'>, PdfPageSize> = {
  'us-letter-portrait': {
    widthPts: 8.5 * POINTS_PER_INCH,
    heightPts: 11 * POINTS_PER_INCH,
  },
  'us-letter-landscape': {
    widthPts: 11 * POINTS_PER_INCH,
    heightPts: 8.5 * POINTS_PER_INCH,
  },
  'a4-portrait': {
    widthPts: (210 / MM_PER_INCH) * POINTS_PER_INCH,
    heightPts: (297 / MM_PER_INCH) * POINTS_PER_INCH,
  },
  'a4-landscape': {
    widthPts: (297 / MM_PER_INCH) * POINTS_PER_INCH,
    heightPts: (210 / MM_PER_INCH) * POINTS_PER_INCH,
  },
}

function normalizeExportBaseName(baseName: string): string {
  const normalizedBaseName = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  if (normalizedBaseName.length > 0) {
    return normalizedBaseName
  }

  return 'template'
}

function clampExportScale(scale: number): number {
  if (!Number.isFinite(scale)) {
    return 1
  }

  return Math.min(3, Math.max(1, Math.round(scale)))
}

export function buildExportFileName(baseName: string, format: ExportFormat): string {
  return `${normalizeExportBaseName(baseName)}.${format}`
}

export function createDefaultExportSettings(fileName: string, canvas: CanvasSize): ExportSettings {
  return {
    fileName,
    formats: ['png'],
    canvas,
    scale: 1,
    pdfPagePreset: 'canvas',
    pdfFit: 'contain',
  }
}

export function canvasPixelsToPdfPoints(valuePx: number, dpi: number): number {
  if (!Number.isFinite(valuePx) || !Number.isFinite(dpi) || dpi <= 0) {
    return 0
  }

  return (valuePx / dpi) * POINTS_PER_INCH
}

export function resolvePdfPageSize(canvas: CanvasSize, pagePreset: PdfPagePreset): PdfPageSize {
  if (pagePreset !== 'canvas') {
    return PDF_PAGE_PRESET_DIMENSIONS[pagePreset]
  }

  return {
    widthPts: canvasPixelsToPdfPoints(canvas.width, canvas.dpi),
    heightPts: canvasPixelsToPdfPoints(canvas.height, canvas.dpi),
  }
}

export function resolvePdfPlacement(input: {
  sourceWidth: number
  sourceHeight: number
  pageWidth: number
  pageHeight: number
  fit: PdfFitBehavior
}): PdfPlacement {
  const sourceWidth = Math.max(1, input.sourceWidth)
  const sourceHeight = Math.max(1, input.sourceHeight)
  const pageWidth = Math.max(1, input.pageWidth)
  const pageHeight = Math.max(1, input.pageHeight)

  if (input.fit === 'stretch') {
    return {
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
    }
  }

  const widthRatio = pageWidth / sourceWidth
  const heightRatio = pageHeight / sourceHeight
  const ratio =
    input.fit === 'cover' ? Math.max(widthRatio, heightRatio) : Math.min(widthRatio, heightRatio)

  const width = sourceWidth * ratio
  const height = sourceHeight * ratio

  return {
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  }
}

export async function createPngExportBlob(stage: Konva.Stage, scale: number): Promise<Blob> {
  const safeScale = clampExportScale(scale)
  const dataUrl = stage.toDataURL({
    pixelRatio: safeScale,
    mimeType: 'image/png',
  })

  const response = await fetch(dataUrl)
  return response.blob()
}

export async function createPdfExport(
  settings: ExportSettings,
  pngBytes: Uint8Array,
): Promise<Uint8Array> {
  const pdfDocument = await PDFDocument.create()
  const pageSize = resolvePdfPageSize(settings.canvas, settings.pdfPagePreset)
  const page = pdfDocument.addPage([pageSize.widthPts, pageSize.heightPts])

  const image = await pdfDocument.embedPng(pngBytes)

  const sourceWidthPts = canvasPixelsToPdfPoints(settings.canvas.width, settings.canvas.dpi)
  const sourceHeightPts = canvasPixelsToPdfPoints(settings.canvas.height, settings.canvas.dpi)

  const placement = resolvePdfPlacement({
    sourceWidth: sourceWidthPts,
    sourceHeight: sourceHeightPts,
    pageWidth: pageSize.widthPts,
    pageHeight: pageSize.heightPts,
    fit: settings.pdfFit,
  })

  page.drawImage(image, {
    x: placement.x,
    y: placement.y,
    width: placement.width,
    height: placement.height,
  })

  return pdfDocument.save()
}
