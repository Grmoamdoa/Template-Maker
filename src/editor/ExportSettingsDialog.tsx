import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ExportFormat, PdfFitBehavior, PdfPagePreset } from '../export'
import type { CanvasSize } from '../model'

export interface ExportDialogSubmitInput {
  fileName: string
  formats: ExportFormat[]
  scale: number
  pdfPagePreset: PdfPagePreset
  pdfFit: PdfFitBehavior
}

interface ExportSettingsDialogProps {
  defaultFileName: string
  canvas: CanvasSize
  busy: boolean
  errorMessage: string | null
  statusMessage: string | null
  onClose: () => void
  onSubmit: (input: ExportDialogSubmitInput) => Promise<void>
}

export function ExportSettingsDialog({
  defaultFileName,
  canvas,
  busy,
  errorMessage,
  statusMessage,
  onClose,
  onSubmit,
}: ExportSettingsDialogProps) {
  const [fileName, setFileName] = useState(defaultFileName)
  const [includePng, setIncludePng] = useState(true)
  const [includePdf, setIncludePdf] = useState(false)
  const [scale, setScale] = useState(1)
  const [pdfPagePreset, setPdfPagePreset] = useState<PdfPagePreset>('canvas')
  const [pdfFit, setPdfFit] = useState<PdfFitBehavior>('contain')
  const [validationMessage, setValidationMessage] = useState<string | null>(null)

  useEffect(() => {
    setFileName(defaultFileName)
  }, [defaultFileName])

  const selectedFormats = useMemo<ExportFormat[]>(() => {
    const formats: ExportFormat[] = []
    if (includePng) {
      formats.push('png')
    }
    if (includePdf) {
      formats.push('pdf')
    }
    return formats
  }, [includePdf, includePng])

  const onSubmitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const normalizedFileName = fileName.trim()
    if (normalizedFileName.length === 0) {
      setValidationMessage('File name is required.')
      return
    }

    if (selectedFormats.length === 0) {
      setValidationMessage('Select at least one export format.')
      return
    }

    setValidationMessage(null)

    await onSubmit({
      fileName: normalizedFileName,
      formats: selectedFormats,
      scale,
      pdfPagePreset,
      pdfFit,
    })
  }

  return (
    <div className="dialog-overlay" role="presentation">
      <section
        className="dialog-panel export-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Export Settings"
        data-testid="export-settings-dialog"
      >
        <header className="dialog-header">
          <div>
            <h2>Export</h2>
            <p>Export this template as PNG and/or PDF.</p>
          </div>
          <button
            type="button"
            className="toolbar-button"
            onClick={onClose}
            disabled={busy}
            data-testid="export-close-button"
          >
            Close
          </button>
        </header>

        <form className="export-settings-form" onSubmit={(event) => void onSubmitForm(event)}>
          <label className="inspector-field" htmlFor="export-file-name">
            <span>File name</span>
            <input
              id="export-file-name"
              value={fileName}
              onChange={(event) => {
                setFileName(event.target.value)
              }}
              disabled={busy}
              data-testid="export-file-name-input"
            />
          </label>

          <fieldset className="export-format-fieldset">
            <legend>Formats</legend>
            <label>
              <input
                type="checkbox"
                checked={includePng}
                onChange={(event) => {
                  setIncludePng(event.target.checked)
                }}
                disabled={busy}
                data-testid="export-format-png"
              />
              PNG
            </label>
            <label>
              <input
                type="checkbox"
                checked={includePdf}
                onChange={(event) => {
                  const nextChecked = event.target.checked
                  setIncludePdf(nextChecked)
                  if (nextChecked && !includePng) {
                    setIncludePng(true)
                  }
                }}
                disabled={busy}
                data-testid="export-format-pdf"
              />
              PDF
            </label>
          </fieldset>

          <label className="inspector-field" htmlFor="export-scale">
            <span>Resolution scale</span>
            <select
              id="export-scale"
              value={String(scale)}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10)
                setScale(Number.isFinite(parsed) ? parsed : 1)
              }}
              disabled={busy}
              data-testid="export-scale-select"
            >
              <option value="1">1x</option>
              <option value="2">2x</option>
              <option value="3">3x</option>
            </select>
          </label>

          <div className="export-pdf-section">
            <h3>PDF Options</h3>
            <label className="inspector-field" htmlFor="export-pdf-page-preset">
              <span>Page size</span>
              <select
                id="export-pdf-page-preset"
                value={pdfPagePreset}
                onChange={(event) => {
                  setPdfPagePreset(event.target.value as PdfPagePreset)
                }}
                disabled={busy}
                data-testid="export-pdf-page-select"
              >
                <option value="canvas">Canvas (exact)</option>
                <option value="us-letter-portrait">US Letter Portrait</option>
                <option value="us-letter-landscape">US Letter Landscape</option>
                <option value="a4-portrait">A4 Portrait</option>
                <option value="a4-landscape">A4 Landscape</option>
              </select>
            </label>

            <label className="inspector-field" htmlFor="export-pdf-fit">
              <span>Fit behavior</span>
              <select
                id="export-pdf-fit"
                value={pdfFit}
                onChange={(event) => {
                  setPdfFit(event.target.value as PdfFitBehavior)
                }}
                disabled={busy}
                data-testid="export-pdf-fit-select"
              >
                <option value="contain">Contain</option>
                <option value="cover">Cover</option>
                <option value="stretch">Stretch</option>
              </select>
            </label>
          </div>

          <p className="export-canvas-summary" data-testid="export-canvas-summary">
            Canvas: {canvas.width} x {canvas.height} px at {canvas.dpi} DPI
          </p>

          {validationMessage ? (
            <p
              className="template-library-error"
              data-testid="export-settings-validation"
              role="alert"
            >
              {validationMessage}
            </p>
          ) : null}
          {errorMessage ? (
            <p className="template-library-error" data-testid="export-settings-error" role="alert">
              {errorMessage}
            </p>
          ) : null}
          {statusMessage ? (
            <p className="template-library-status" data-testid="export-settings-status">
              {statusMessage}
            </p>
          ) : null}

          <div className="export-settings-actions">
            <button
              type="submit"
              className="toolbar-button"
              disabled={busy}
              data-testid="export-submit-button"
            >
              {busy ? 'Exporting...' : 'Export'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
