import type { ProjectDocumentV1 } from '../model'

const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6})$/

export const DEFAULT_MIN_TEXT_SIZE_PX = 18
export const DEFAULT_MIN_CONTRAST_RATIO = 4.5

export type ReadabilityWarningKind = 'small-text' | 'low-contrast'

export interface TextReadabilityWarning {
  nodeId: string
  nodeLayer: number
  kind: ReadabilityWarningKind
  message: string
  fontSizePx: number
  contrastRatio?: number
  threshold: number
}

export interface AnalyzeTextReadabilityOptions {
  minFontSizePx?: number
  minContrastRatio?: number
}

interface RgbColor {
  r: number
  g: number
  b: number
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)))
}

function toHexPair(value: number): string {
  return clampByte(value).toString(16).padStart(2, '0')
}

function rgbToHex(color: RgbColor): string {
  return `#${toHexPair(color.r)}${toHexPair(color.g)}${toHexPair(color.b)}`.toUpperCase()
}

function toLinearChannel(value: number): number {
  const normalized = value / 255
  if (normalized <= 0.03928) {
    return normalized / 12.92
  }

  return ((normalized + 0.055) / 1.055) ** 2.4
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value)) {
    return 1
  }

  return Math.min(1, Math.max(0, value))
}

export function hexToRgb(hexColor: string): RgbColor | null {
  const normalized = hexColor.trim()
  const match = HEX_COLOR_REGEX.exec(normalized)
  if (!match) {
    return null
  }

  const value = match[1]
  if (!value) {
    return null
  }

  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  }
}

export function relativeLuminance(color: RgbColor): number {
  const red = toLinearChannel(color.r)
  const green = toLinearChannel(color.g)
  const blue = toLinearChannel(color.b)

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const foreground = hexToRgb(foregroundHex)
  const background = hexToRgb(backgroundHex)
  if (!foreground || !background) {
    return 1
  }

  const foregroundLum = relativeLuminance(foreground)
  const backgroundLum = relativeLuminance(background)
  const lighter = Math.max(foregroundLum, backgroundLum)
  const darker = Math.min(foregroundLum, backgroundLum)

  return (lighter + 0.05) / (darker + 0.05)
}

export function compositeHexOverBackground(
  foregroundHex: string,
  alpha: number,
  backgroundHex: string,
): string {
  const foreground = hexToRgb(foregroundHex)
  const background = hexToRgb(backgroundHex)
  if (!foreground || !background) {
    return '#808080'
  }

  const clampedAlpha = clampRatio(alpha)

  return rgbToHex({
    r: foreground.r * clampedAlpha + background.r * (1 - clampedAlpha),
    g: foreground.g * clampedAlpha + background.g * (1 - clampedAlpha),
    b: foreground.b * clampedAlpha + background.b * (1 - clampedAlpha),
  })
}

function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100
}

function warningSortRank(kind: ReadabilityWarningKind): number {
  if (kind === 'small-text') {
    return 0
  }

  return 1
}

export function analyzeTextReadability(
  document: ProjectDocumentV1,
  options: AnalyzeTextReadabilityOptions = {},
): TextReadabilityWarning[] {
  const minFontSizePx = options.minFontSizePx ?? DEFAULT_MIN_TEXT_SIZE_PX
  const minContrastRatio = options.minContrastRatio ?? DEFAULT_MIN_CONTRAST_RATIO
  const backgroundHex = document.background.color
  const warnings: TextReadabilityWarning[] = []

  for (const node of document.nodes) {
    if (node.type !== 'text' || !node.visible) {
      continue
    }

    if (node.fontSize < minFontSizePx) {
      warnings.push({
        nodeId: node.id,
        nodeLayer: node.layer,
        kind: 'small-text',
        message: `Text size is ${node.fontSize}px; minimum is ${minFontSizePx}px.`,
        fontSizePx: node.fontSize,
        threshold: minFontSizePx,
      })
    }

    const composedColor = compositeHexOverBackground(node.color, node.opacity, backgroundHex)
    const ratio = contrastRatio(composedColor, backgroundHex)
    if (ratio < minContrastRatio) {
      warnings.push({
        nodeId: node.id,
        nodeLayer: node.layer,
        kind: 'low-contrast',
        message: `Contrast is ${ratio.toFixed(2)}:1; minimum is ${minContrastRatio}:1.`,
        fontSizePx: node.fontSize,
        contrastRatio: roundToTwo(ratio),
        threshold: minContrastRatio,
      })
    }
  }

  return warnings.sort((left, right) => {
    if (left.nodeLayer !== right.nodeLayer) {
      return left.nodeLayer - right.nodeLayer
    }

    if (left.nodeId !== right.nodeId) {
      return left.nodeId.localeCompare(right.nodeId)
    }

    return warningSortRank(left.kind) - warningSortRank(right.kind)
  })
}
