import type { CanvasSize, CanvasUnit } from './document'

const MM_PER_INCH = 25.4

export const CANVAS_MIN_SIZE_PX = 64
export const CANVAS_MAX_SIZE_PX = 20_000
export const CANVAS_MIN_DPI = 72
export const CANVAS_MAX_DPI = 2_400

export interface CanvasSizePreset {
  id: string
  label: string
  widthPx: number
  heightPx: number
  dpi: number
  preferredUnit: CanvasUnit
}

export interface CanvasSizeValidationError {
  field: 'width' | 'height' | 'dpi'
  message: string
}

export interface CanvasInputValue {
  width: number
  height: number
  unit: CanvasUnit
  dpi: number
}

export const CANVAS_SIZE_PRESETS: CanvasSizePreset[] = [
  {
    id: 'default-1200x675',
    label: 'Default 1200 x 675',
    widthPx: 1200,
    heightPx: 675,
    dpi: 300,
    preferredUnit: 'px',
  },
  {
    id: 'print-8x4-in-300',
    label: 'Print 8 x 4 in',
    widthPx: 2400,
    heightPx: 1200,
    dpi: 300,
    preferredUnit: 'in',
  },
  {
    id: 'print-6x4-in-300',
    label: 'Print 6 x 4 in',
    widthPx: 1800,
    heightPx: 1200,
    dpi: 300,
    preferredUnit: 'in',
  },
  {
    id: 'print-a5-300',
    label: 'Print A5',
    widthPx: 1748,
    heightPx: 2480,
    dpi: 300,
    preferredUnit: 'mm',
  },
  {
    id: 'print-a5-landscape-300',
    label: 'Print A5 Landscape',
    widthPx: 2480,
    heightPx: 1748,
    dpi: 300,
    preferredUnit: 'mm',
  },
  {
    id: 'eink-kindle-scribe',
    label: 'E-ink Kindle Scribe',
    widthPx: 1860,
    heightPx: 2480,
    dpi: 300,
    preferredUnit: 'px',
  },
  {
    id: 'eink-kobo-libra-2',
    label: 'E-ink Kobo Libra 2',
    widthPx: 1264,
    heightPx: 1680,
    dpi: 300,
    preferredUnit: 'px',
  },
  {
    id: 'eink-remarkable-2',
    label: 'E-ink reMarkable 2',
    widthPx: 1404,
    heightPx: 1872,
    dpi: 226,
    preferredUnit: 'px',
  },
  {
    id: 'social-instagram-square',
    label: 'Social Instagram Square',
    widthPx: 1080,
    heightPx: 1080,
    dpi: 72,
    preferredUnit: 'px',
  },
  {
    id: 'social-instagram-portrait',
    label: 'Social Instagram Portrait',
    widthPx: 1080,
    heightPx: 1350,
    dpi: 72,
    preferredUnit: 'px',
  },
  {
    id: 'social-youtube-thumbnail',
    label: 'Social YouTube Thumbnail',
    widthPx: 1280,
    heightPx: 720,
    dpi: 72,
    preferredUnit: 'px',
  },
]

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function isValidDpi(value: number): boolean {
  return Number.isFinite(value) && value >= CANVAS_MIN_DPI && value <= CANVAS_MAX_DPI
}

function formatDisplayValue(value: number, unit: CanvasUnit): string {
  if (unit === 'px') {
    return String(Math.round(value))
  }

  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

export function convertLength(
  value: number,
  fromUnit: CanvasUnit,
  toUnit: CanvasUnit,
  dpi: number,
): number {
  if (!Number.isFinite(value)) {
    return Number.NaN
  }

  if (fromUnit === toUnit) {
    return value
  }

  let inchesValue: number
  if (fromUnit === 'px') {
    if (!Number.isFinite(dpi) || dpi <= 0) {
      return Number.NaN
    }
    inchesValue = value / dpi
  } else if (fromUnit === 'in') {
    inchesValue = value
  } else {
    inchesValue = value / MM_PER_INCH
  }

  if (toUnit === 'px') {
    if (!Number.isFinite(dpi) || dpi <= 0) {
      return Number.NaN
    }
    return inchesValue * dpi
  }

  if (toUnit === 'in') {
    return inchesValue
  }

  return inchesValue * MM_PER_INCH
}

export function displayToPixels(value: number, unit: CanvasUnit, dpi: number): number {
  const pixels = convertLength(value, unit, 'px', dpi)
  if (!Number.isFinite(pixels)) {
    return Number.NaN
  }

  return Math.round(pixels)
}

export function pixelsToDisplay(valuePx: number, unit: CanvasUnit, dpi: number): number {
  return convertLength(valuePx, 'px', unit, dpi)
}

export function normalizeCanvasPixels(
  widthPx: number,
  heightPx: number,
): {
  width: number
  height: number
} {
  const normalizedWidth = Number.isFinite(widthPx) ? Math.round(widthPx) : CANVAS_MIN_SIZE_PX
  const normalizedHeight = Number.isFinite(heightPx) ? Math.round(heightPx) : CANVAS_MIN_SIZE_PX

  return {
    width: clampNumber(normalizedWidth, CANVAS_MIN_SIZE_PX, CANVAS_MAX_SIZE_PX),
    height: clampNumber(normalizedHeight, CANVAS_MIN_SIZE_PX, CANVAS_MAX_SIZE_PX),
  }
}

export function validateCanvasInput(input: CanvasInputValue): CanvasSizeValidationError[] {
  const errors: CanvasSizeValidationError[] = []
  const widthValid = Number.isFinite(input.width) && input.width > 0
  const heightValid = Number.isFinite(input.height) && input.height > 0
  const dpiValid = isValidDpi(input.dpi)

  if (!widthValid) {
    errors.push({
      field: 'width',
      message: 'Width must be a number greater than 0.',
    })
  }

  if (!heightValid) {
    errors.push({
      field: 'height',
      message: 'Height must be a number greater than 0.',
    })
  }

  if (!dpiValid) {
    errors.push({
      field: 'dpi',
      message: `DPI must be between ${CANVAS_MIN_DPI} and ${CANVAS_MAX_DPI}.`,
    })
  }

  if (widthValid && (input.unit === 'px' || dpiValid)) {
    const widthPx = displayToPixels(input.width, input.unit, input.dpi)
    if (widthPx < CANVAS_MIN_SIZE_PX || widthPx > CANVAS_MAX_SIZE_PX) {
      const minDisplay = pixelsToDisplay(CANVAS_MIN_SIZE_PX, input.unit, input.dpi)
      const maxDisplay = pixelsToDisplay(CANVAS_MAX_SIZE_PX, input.unit, input.dpi)
      errors.push({
        field: 'width',
        message: `Width must be between ${formatDisplayValue(minDisplay, input.unit)} and ${formatDisplayValue(maxDisplay, input.unit)} ${input.unit}.`,
      })
    }
  }

  if (heightValid && (input.unit === 'px' || dpiValid)) {
    const heightPx = displayToPixels(input.height, input.unit, input.dpi)
    if (heightPx < CANVAS_MIN_SIZE_PX || heightPx > CANVAS_MAX_SIZE_PX) {
      const minDisplay = pixelsToDisplay(CANVAS_MIN_SIZE_PX, input.unit, input.dpi)
      const maxDisplay = pixelsToDisplay(CANVAS_MAX_SIZE_PX, input.unit, input.dpi)
      errors.push({
        field: 'height',
        message: `Height must be between ${formatDisplayValue(minDisplay, input.unit)} and ${formatDisplayValue(maxDisplay, input.unit)} ${input.unit}.`,
      })
    }
  }

  return errors
}

export function findMatchingCanvasPreset(canvas: CanvasSize): CanvasSizePreset | null {
  const match = CANVAS_SIZE_PRESETS.find((preset) => {
    return (
      preset.widthPx === canvas.width &&
      preset.heightPx === canvas.height &&
      preset.dpi === canvas.dpi &&
      preset.preferredUnit === canvas.unit
    )
  })

  return match ?? null
}

export function getPresetById(id: string): CanvasSizePreset | null {
  const preset = CANVAS_SIZE_PRESETS.find((candidate) => candidate.id === id)
  return preset ?? null
}
