import { describe, expect, it } from 'vitest'
import {
  CANVAS_MAX_DPI,
  CANVAS_MAX_SIZE_PX,
  CANVAS_MIN_DPI,
  CANVAS_MIN_SIZE_PX,
  convertLength,
  displayToPixels,
  findMatchingCanvasPreset,
  normalizeCanvasPixels,
  pixelsToDisplay,
  validateCanvasInput,
} from '../model'

describe('canvas sizing utilities', () => {
  it('converts between px, in, and mm using dpi', () => {
    expect(convertLength(300, 'px', 'in', 300)).toBe(1)
    expect(convertLength(1, 'in', 'mm', 300)).toBeCloseTo(25.4, 6)
    expect(convertLength(25.4, 'mm', 'px', 300)).toBeCloseTo(300, 6)
  })

  it('round-trips display and pixel conversion with deterministic rounding', () => {
    const widthPx = displayToPixels(5.5, 'in', 300)
    expect(widthPx).toBe(1650)

    const widthIn = pixelsToDisplay(widthPx, 'in', 300)
    expect(widthIn).toBeCloseTo(5.5, 6)
  })

  it('normalizes pixel sizes into the schema-safe integer range', () => {
    expect(normalizeCanvasPixels(100.7, 400.2)).toEqual({
      width: 101,
      height: 400,
    })

    expect(normalizeCanvasPixels(2, 50_000)).toEqual({
      width: CANVAS_MIN_SIZE_PX,
      height: CANVAS_MAX_SIZE_PX,
    })
  })

  it('returns friendly validation errors for out-of-range input', () => {
    const errors = validateCanvasInput({
      width: 0,
      height: 10_000,
      unit: 'in',
      dpi: 10,
    })

    expect(errors.some((error) => error.field === 'width')).toBe(true)
    expect(errors.some((error) => error.field === 'dpi')).toBe(true)
  })

  it('accepts valid boundary values', () => {
    const errors = validateCanvasInput({
      width: CANVAS_MIN_SIZE_PX,
      height: CANVAS_MAX_SIZE_PX,
      unit: 'px',
      dpi: CANVAS_MAX_DPI,
    })

    expect(errors).toEqual([])

    const minDpiErrors = validateCanvasInput({
      width: CANVAS_MIN_SIZE_PX,
      height: CANVAS_MIN_SIZE_PX,
      unit: 'px',
      dpi: CANVAS_MIN_DPI,
    })

    expect(minDpiErrors).toEqual([])
  })

  it('matches presets by width, height, dpi, and preferred unit', () => {
    const preset = findMatchingCanvasPreset({
      width: 1200,
      height: 675,
      unit: 'px',
      dpi: 300,
    })

    expect(preset?.id).toBe('default-1200x675')

    const noMatch = findMatchingCanvasPreset({
      width: 1200,
      height: 675,
      unit: 'in',
      dpi: 300,
    })

    expect(noMatch).toBeNull()
  })
})
