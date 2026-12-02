/// <reference types="node" />
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import {
  canvasPixelsToPdfPoints,
  createPdfExport,
  resolvePdfPageSize,
  resolvePdfPlacement,
} from '../export'

const TINY_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2N8AAAAASUVORK5CYII=',
    'base64',
  ),
)

describe('export plan', () => {
  it('converts canvas pixels to PDF points using DPI', () => {
    expect(canvasPixelsToPdfPoints(1200, 300)).toBe(288)
    expect(canvasPixelsToPdfPoints(675, 300)).toBe(162)
  })

  it('resolves PDF page presets with expected point dimensions', () => {
    const canvasPage = resolvePdfPageSize(
      {
        width: 1200,
        height: 675,
        unit: 'px',
        dpi: 300,
      },
      'canvas',
    )
    expect(canvasPage.widthPts).toBe(288)
    expect(canvasPage.heightPts).toBe(162)

    const letter = resolvePdfPageSize(
      {
        width: 1200,
        height: 675,
        unit: 'px',
        dpi: 300,
      },
      'us-letter-portrait',
    )
    expect(letter.widthPts).toBe(612)
    expect(letter.heightPts).toBe(792)
  })

  it('computes fit placement for contain, cover, and stretch', () => {
    const contain = resolvePdfPlacement({
      sourceWidth: 4,
      sourceHeight: 2,
      pageWidth: 8,
      pageHeight: 8,
      fit: 'contain',
    })
    expect(contain).toEqual({
      x: 0,
      y: 2,
      width: 8,
      height: 4,
    })

    const cover = resolvePdfPlacement({
      sourceWidth: 4,
      sourceHeight: 2,
      pageWidth: 8,
      pageHeight: 8,
      fit: 'cover',
    })
    expect(cover).toEqual({
      x: -4,
      y: 0,
      width: 16,
      height: 8,
    })

    const stretch = resolvePdfPlacement({
      sourceWidth: 4,
      sourceHeight: 2,
      pageWidth: 8,
      pageHeight: 8,
      fit: 'stretch',
    })
    expect(stretch).toEqual({
      x: 0,
      y: 0,
      width: 8,
      height: 8,
    })
  })

  it('maps generated PDF page size from canvas dimensions and DPI', async () => {
    const pdfBytes = await createPdfExport(
      {
        fileName: 'test',
        formats: ['pdf'],
        canvas: {
          width: 1200,
          height: 675,
          unit: 'px',
          dpi: 300,
        },
        scale: 1,
        pdfPagePreset: 'canvas',
        pdfFit: 'contain',
      },
      TINY_PNG,
    )

    const document = await PDFDocument.load(pdfBytes)
    const page = document.getPage(0)

    expect(page.getWidth()).toBe(288)
    expect(page.getHeight()).toBe(162)
  })
})
