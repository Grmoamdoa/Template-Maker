import { useState } from 'react'
import {
  CANVAS_SIZE_PRESETS,
  pixelsToDisplay,
  displayToPixels,
  findMatchingCanvasPreset,
  validateCanvasInput,
  CANVAS_MIN_DPI,
  CANVAS_MAX_DPI,
  CANVAS_MIN_SIZE_PX,
  CANVAS_MAX_SIZE_PX,
  type CanvasCornerStyle,
  type CanvasSize,
  type CanvasSizeValidationError,
  type CanvasUnit,
  type ImageFit,
  type SceneNode,
  type ShapeNode,
  type TextAlign,
  type TextNode,
} from '../model'
import type { TextReadabilityWarning } from '../preview'
import type { NodeTransformUpdate } from '../store'
import type { Bounds } from './geometry'

interface InspectorPanelProps {
  projectName: string
  canvas: CanvasSize
  backgroundColor: string
  canvasCornerStyle: CanvasCornerStyle
  previewGrayscale: boolean
  readabilityWarnings: TextReadabilityWarning[]
  selectedNodes: SceneNode[]
  selectedCount: number
  selectionBounds: Bounds | null
  onTransformNode: (nodeId: string, update: NodeTransformUpdate) => void
  onSetCanvasSize: (size: CanvasSize) => void
  onSetCanvasUnit: (unit: CanvasUnit) => void
  onSetCanvasDpi: (dpi: number) => void
  onApplyCanvasPreset: (presetId: string) => void
  onSetBackgroundColor: (color: string) => void
  onUpdateTextNode: (
    nodeId: string,
    patch: {
      text?: string
      fontFamily?: string
      fontSize?: number
      fontWeight?: number
      lineHeight?: number
      align?: TextAlign
      color?: string
    },
  ) => void
  onUpdateShapeNode: (
    nodeId: string,
    patch: {
      fill?: string
      stroke?: string
      strokeWidth?: number
      cornerRadius?: number
    },
  ) => void
  onSetCanvasCornerStyle: (cornerStyle: CanvasCornerStyle) => void
  onUpdateImageNode: (
    nodeId: string,
    patch: {
      fit?: ImageFit
    },
  ) => void
}

type CanvasFieldErrors = Partial<Record<CanvasSizeValidationError['field'], string>>

const CUSTOM_PRESET_ID = '__custom__'
const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{6})$/
const CURATED_FONT_FAMILIES = [
  'IBM Plex Sans',
  'Inter',
  'Roboto',
  'Merriweather',
  'Source Sans 3',
  'Space Grotesk',
]

function formatSelectionBounds(bounds: Bounds | null): string {
  if (!bounds) {
    return 'None'
  }

  const x = Math.round(bounds.x)
  const y = Math.round(bounds.y)
  const width = Math.round(bounds.width)
  const height = Math.round(bounds.height)

  return `${x}, ${y} / ${width} x ${height}`
}

function formatReadabilityWarning(warning: TextReadabilityWarning): string {
  return `Layer ${warning.nodeLayer + 1}: ${warning.message}`
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizeHexColor(value: string): string | null {
  const normalized = value.trim().toUpperCase()
  if (!HEX_COLOR_REGEX.test(normalized)) {
    return null
  }

  return normalized
}

function toColorInputValue(value: string): string {
  const normalized = normalizeHexColor(value)
  return normalized ? normalized.toLowerCase() : '#000000'
}

function parseClampedNumber(value: string, min: number, max: number): number | null {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) {
    return null
  }

  return clampNumber(parsed, min, max)
}

function BoundsEditor({
  node,
  onTransformNode,
}: {
  node: SceneNode
  onTransformNode: InspectorPanelProps['onTransformNode']
}) {
  const [drafts, setDrafts] = useState({
    x: String(Math.round(node.x)),
    y: String(Math.round(node.y)),
    width: String(Math.round(node.width)),
    height: String(Math.round(node.height)),
    rotation: String(Math.round(node.rotation * 100) / 100),
  })

  const commitField = (field: keyof NodeTransformUpdate, value: string) => {
    const min = field === 'rotation' ? -360 : field === 'x' || field === 'y' ? -20_000 : 0
    const max = field === 'rotation' ? 360 : 20_000
    const parsed = parseClampedNumber(value, min, max)
    if (parsed === null) {
      setDrafts({
        x: String(Math.round(node.x)),
        y: String(Math.round(node.y)),
        width: String(Math.round(node.width)),
        height: String(Math.round(node.height)),
        rotation: String(Math.round(node.rotation * 100) / 100),
      })
      return
    }

    const normalized = field === 'rotation' ? Math.round(parsed * 100) / 100 : Math.round(parsed)
    setDrafts((current) => ({ ...current, [field]: String(normalized) }))
    if (normalized === node[field]) {
      return
    }

    onTransformNode(node.id, { [field]: normalized })
  }

  const renderField = (field: keyof typeof drafts, label: string, step = '1') => (
    <label className="inspector-field">
      <span>{label}</span>
      <input
        type="text"
        inputMode="decimal"
        step={step}
        value={drafts[field]}
        data-testid={`inspector-bounds-${field}`}
        onChange={(event) => {
          setDrafts((current) => ({ ...current, [field]: event.currentTarget.value }))
        }}
        onBlur={(event) => {
          commitField(field, event.currentTarget.value)
        }}
        onKeyDown={(event) => {
          event.stopPropagation()
          const input = event.currentTarget
          const selectionStart = input.selectionStart ?? input.value.length
          const selectionEnd = input.selectionEnd ?? input.value.length

          const replaceSelection = (insertedText: string) => {
            const nextValue = `${input.value.slice(0, selectionStart)}${insertedText}${input.value.slice(selectionEnd)}`
            const nextCaret = selectionStart + insertedText.length
            setDrafts((current) => ({ ...current, [field]: nextValue }))
            requestAnimationFrame(() => {
              input.setSelectionRange(nextCaret, nextCaret)
            })
          }

          if (event.key === 'Backspace' || event.key === 'Delete') {
            event.preventDefault()
            const hasSelection = selectionStart !== selectionEnd
            const deleteStart =
              event.key === 'Backspace' && !hasSelection
                ? Math.max(0, selectionStart - 1)
                : selectionStart
            const deleteEnd =
              event.key === 'Delete' && !hasSelection
                ? Math.min(input.value.length, selectionEnd + 1)
                : selectionEnd
            const nextValue = `${input.value.slice(0, deleteStart)}${input.value.slice(deleteEnd)}`
            setDrafts((current) => ({ ...current, [field]: nextValue }))
            requestAnimationFrame(() => {
              input.setSelectionRange(deleteStart, deleteStart)
            })
            return
          }

          if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.length === 1) {
            event.preventDefault()
            replaceSelection(event.key)
            return
          }

          if (event.key !== 'Enter') {
            return
          }

          event.preventDefault()
          commitField(field, event.currentTarget.value)
        }}
      />
    </label>
  )

  return (
    <div className="inspector-edit-stack" data-testid="inspector-bounds-editor">
      <div className="inspector-field-row">
        {renderField('x', 'X')}
        {renderField('y', 'Y')}
      </div>
      <div className="inspector-field-row">
        {renderField('width', 'Width')}
        {renderField('height', 'Height')}
      </div>
      {renderField('rotation', 'Rotation', '0.1')}
    </div>
  )
}

function formatCanvasDisplay(value: number, unit: CanvasUnit): string {
  if (unit === 'px') {
    return String(Math.round(value))
  }

  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

function toCanvasFieldErrors(errors: CanvasSizeValidationError[]): CanvasFieldErrors {
  const fieldErrors: CanvasFieldErrors = {}
  for (const error of errors) {
    if (!fieldErrors[error.field]) {
      fieldErrors[error.field] = error.message
    }
  }

  return fieldErrors
}

function CanvasSettingsEditor({
  canvas,
  onSetCanvasSize,
  onSetCanvasUnit,
  onSetCanvasDpi,
  onApplyCanvasPreset,
}: {
  canvas: CanvasSize
  onSetCanvasSize: InspectorPanelProps['onSetCanvasSize']
  onSetCanvasUnit: InspectorPanelProps['onSetCanvasUnit']
  onSetCanvasDpi: InspectorPanelProps['onSetCanvasDpi']
  onApplyCanvasPreset: InspectorPanelProps['onApplyCanvasPreset']
}) {
  const displayWidth = pixelsToDisplay(canvas.width, canvas.unit, canvas.dpi)
  const displayHeight = pixelsToDisplay(canvas.height, canvas.unit, canvas.dpi)
  const matchingPreset = findMatchingCanvasPreset(canvas)

  const [widthDraft, setWidthDraft] = useState(formatCanvasDisplay(displayWidth, canvas.unit))
  const [heightDraft, setHeightDraft] = useState(formatCanvasDisplay(displayHeight, canvas.unit))
  const [dpiDraft, setDpiDraft] = useState(String(canvas.dpi))
  const [fieldErrors, setFieldErrors] = useState<CanvasFieldErrors>({})

  const widthStep = canvas.unit === 'px' ? '1' : canvas.unit === 'in' ? '0.01' : '0.1'
  const heightStep = widthStep
  const widthMin = formatCanvasDisplay(
    pixelsToDisplay(CANVAS_MIN_SIZE_PX, canvas.unit, canvas.dpi),
    canvas.unit,
  )
  const widthMax = formatCanvasDisplay(
    pixelsToDisplay(CANVAS_MAX_SIZE_PX, canvas.unit, canvas.dpi),
    canvas.unit,
  )
  const heightMin = widthMin
  const heightMax = widthMax

  const commitDimensions = () => {
    const parsedWidth = Number(widthDraft)
    const parsedHeight = Number(heightDraft)

    const validationErrors = validateCanvasInput({
      width: parsedWidth,
      height: parsedHeight,
      unit: canvas.unit,
      dpi: canvas.dpi,
    })

    const nextFieldErrors = toCanvasFieldErrors(validationErrors)
    setFieldErrors((current) => ({
      ...current,
      width: nextFieldErrors.width,
      height: nextFieldErrors.height,
    }))
    if (nextFieldErrors.width || nextFieldErrors.height) {
      return
    }

    const widthPx = displayToPixels(parsedWidth, canvas.unit, canvas.dpi)
    const heightPx = displayToPixels(parsedHeight, canvas.unit, canvas.dpi)

    onSetCanvasSize({
      width: widthPx,
      height: heightPx,
      unit: canvas.unit,
      dpi: canvas.dpi,
    })
  }

  const commitDpi = () => {
    const parsedDpi = Number(dpiDraft)
    const validationErrors = validateCanvasInput({
      width: displayWidth,
      height: displayHeight,
      unit: canvas.unit,
      dpi: parsedDpi,
    })

    const nextFieldErrors = toCanvasFieldErrors(validationErrors)
    setFieldErrors((current) => ({
      ...current,
      dpi: nextFieldErrors.dpi,
    }))
    if (nextFieldErrors.dpi) {
      return
    }

    onSetCanvasDpi(Math.round(parsedDpi))
  }

  return (
    <div className="inspector-edit-stack">
      <label className="inspector-field">
        <span>Preset</span>
        <select
          value={matchingPreset?.id ?? CUSTOM_PRESET_ID}
          data-testid="inspector-canvas-preset"
          onChange={(event) => {
            const nextPresetId = event.currentTarget.value
            if (nextPresetId === CUSTOM_PRESET_ID) {
              return
            }

            setFieldErrors({})
            onApplyCanvasPreset(nextPresetId)
          }}
        >
          {CANVAS_SIZE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
          <option value={CUSTOM_PRESET_ID}>Custom</option>
        </select>
      </label>

      <div className="inspector-field-row">
        <label className="inspector-field">
          <span>Width</span>
          <input
            type="number"
            step={widthStep}
            min={widthMin}
            max={widthMax}
            value={widthDraft}
            data-testid="inspector-canvas-width"
            onChange={(event) => {
              setWidthDraft(event.currentTarget.value)
              setFieldErrors((current) => ({
                ...current,
                width: undefined,
              }))
            }}
            onBlur={commitDimensions}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') {
                return
              }

              event.preventDefault()
              commitDimensions()
            }}
          />
          {fieldErrors.width ? (
            <p
              className="inspector-field-error"
              data-testid="inspector-canvas-width-error"
              role="alert"
            >
              {fieldErrors.width}
            </p>
          ) : null}
        </label>
        <label className="inspector-field">
          <span>Height</span>
          <input
            type="number"
            step={heightStep}
            min={heightMin}
            max={heightMax}
            value={heightDraft}
            data-testid="inspector-canvas-height"
            onChange={(event) => {
              setHeightDraft(event.currentTarget.value)
              setFieldErrors((current) => ({
                ...current,
                height: undefined,
              }))
            }}
            onBlur={commitDimensions}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') {
                return
              }

              event.preventDefault()
              commitDimensions()
            }}
          />
          {fieldErrors.height ? (
            <p
              className="inspector-field-error"
              data-testid="inspector-canvas-height-error"
              role="alert"
            >
              {fieldErrors.height}
            </p>
          ) : null}
        </label>
      </div>

      <div className="inspector-field-row">
        <label className="inspector-field">
          <span>Unit</span>
          <select
            value={canvas.unit}
            data-testid="inspector-canvas-unit"
            onChange={(event) => {
              onSetCanvasUnit(event.currentTarget.value as CanvasUnit)
            }}
          >
            <option value="px">px</option>
            <option value="in">in</option>
            <option value="mm">mm</option>
          </select>
        </label>

        <label className="inspector-field">
          <span>DPI</span>
          <input
            type="number"
            min={CANVAS_MIN_DPI}
            max={CANVAS_MAX_DPI}
            step={1}
            value={dpiDraft}
            data-testid="inspector-canvas-dpi"
            onChange={(event) => {
              setDpiDraft(event.currentTarget.value)
              setFieldErrors((current) => ({
                ...current,
                dpi: undefined,
              }))
            }}
            onBlur={commitDpi}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') {
                return
              }

              event.preventDefault()
              commitDpi()
            }}
          />
          {fieldErrors.dpi ? (
            <p
              className="inspector-field-error"
              data-testid="inspector-canvas-dpi-error"
              role="alert"
            >
              {fieldErrors.dpi}
            </p>
          ) : null}
        </label>
      </div>

      <p className="inspector-hint" data-testid="inspector-canvas-px-size">
        Stored canvas: {canvas.width} x {canvas.height} px
      </p>
    </div>
  )
}

function TextNodeEditor({
  node,
  onUpdate,
}: {
  node: TextNode
  onUpdate: InspectorPanelProps['onUpdateTextNode']
}) {
  const [textDraft, setTextDraft] = useState(node.text)
  const [fontSizeDraft, setFontSizeDraft] = useState(String(node.fontSize))
  const [fontWeightDraft, setFontWeightDraft] = useState(String(node.fontWeight))
  const [lineHeightDraft, setLineHeightDraft] = useState(String(node.lineHeight))

  const fontOptions = CURATED_FONT_FAMILIES.includes(node.fontFamily)
    ? CURATED_FONT_FAMILIES
    : [node.fontFamily, ...CURATED_FONT_FAMILIES]

  return (
    <div className="inspector-edit-stack">
      <label className="inspector-field">
        <span>Text</span>
        <textarea
          value={textDraft}
          data-testid="inspector-text-content"
          rows={3}
          onChange={(event) => {
            setTextDraft(event.currentTarget.value)
          }}
          onBlur={(event) => {
            const nextText = event.currentTarget.value
            if (nextText === node.text) {
              return
            }

            onUpdate(node.id, { text: nextText })
          }}
        />
      </label>
      <label className="inspector-field">
        <span>Font Family</span>
        <select
          value={node.fontFamily}
          data-testid="inspector-text-font-family"
          onChange={(event) => {
            onUpdate(node.id, { fontFamily: event.currentTarget.value })
          }}
        >
          {fontOptions.map((fontFamily) => (
            <option key={fontFamily} value={fontFamily}>
              {fontFamily}
            </option>
          ))}
        </select>
      </label>
      <div className="inspector-field-row">
        <label className="inspector-field">
          <span>Size</span>
          <input
            type="number"
            min={1}
            max={512}
            step={1}
            value={fontSizeDraft}
            data-testid="inspector-text-font-size"
            onChange={(event) => {
              setFontSizeDraft(event.currentTarget.value)
            }}
            onBlur={(event) => {
              const nextValue = parseClampedNumber(event.currentTarget.value, 1, 512)
              if (nextValue === null) {
                setFontSizeDraft(String(node.fontSize))
                return
              }

              const rounded = Math.round(nextValue)
              setFontSizeDraft(String(rounded))
              if (rounded === node.fontSize) {
                return
              }

              onUpdate(node.id, { fontSize: rounded })
            }}
          />
        </label>
        <label className="inspector-field">
          <span>Weight</span>
          <input
            type="number"
            min={100}
            max={900}
            step={100}
            value={fontWeightDraft}
            data-testid="inspector-text-font-weight"
            onChange={(event) => {
              setFontWeightDraft(event.currentTarget.value)
            }}
            onBlur={(event) => {
              const nextValue = parseClampedNumber(event.currentTarget.value, 100, 900)
              if (nextValue === null) {
                setFontWeightDraft(String(node.fontWeight))
                return
              }

              const rounded = Math.round(nextValue / 100) * 100
              setFontWeightDraft(String(rounded))
              if (rounded === node.fontWeight) {
                return
              }

              onUpdate(node.id, { fontWeight: rounded })
            }}
          />
        </label>
      </div>
      <div className="inspector-field-row">
        <label className="inspector-field">
          <span>Line Height</span>
          <input
            type="number"
            min={0.1}
            max={5}
            step={0.05}
            value={lineHeightDraft}
            data-testid="inspector-text-line-height"
            onChange={(event) => {
              setLineHeightDraft(event.currentTarget.value)
            }}
            onBlur={(event) => {
              const nextValue = parseClampedNumber(event.currentTarget.value, 0.1, 5)
              if (nextValue === null) {
                setLineHeightDraft(String(node.lineHeight))
                return
              }

              const normalized = Math.round(nextValue * 100) / 100
              setLineHeightDraft(String(normalized))
              if (normalized === node.lineHeight) {
                return
              }

              onUpdate(node.id, { lineHeight: normalized })
            }}
          />
        </label>
        <label className="inspector-field">
          <span>Align</span>
          <select
            value={node.align}
            data-testid="inspector-text-align"
            onChange={(event) => {
              onUpdate(node.id, { align: event.currentTarget.value as TextAlign })
            }}
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>
      <label className="inspector-field">
        <span>Color</span>
        <input
          type="color"
          value={toColorInputValue(node.color)}
          data-testid="inspector-text-color"
          onChange={(event) => {
            onUpdate(node.id, { color: event.currentTarget.value })
          }}
        />
      </label>
    </div>
  )
}

function ShapeNodeEditor({
  node,
  onUpdate,
}: {
  node: ShapeNode
  onUpdate: InspectorPanelProps['onUpdateShapeNode']
}) {
  const [strokeWidthDraft, setStrokeWidthDraft] = useState(String(node.strokeWidth))
  const [cornerRadiusDraft, setCornerRadiusDraft] = useState(String(node.cornerRadius))

  return (
    <div className="inspector-edit-stack">
      <div className="inspector-field-row">
        <label className="inspector-field">
          <span>Fill</span>
          <input
            type="color"
            value={toColorInputValue(node.fill)}
            data-testid="inspector-shape-fill"
            onChange={(event) => {
              onUpdate(node.id, { fill: event.currentTarget.value })
            }}
          />
        </label>
        <label className="inspector-field">
          <span>Stroke</span>
          <input
            type="color"
            value={toColorInputValue(node.stroke)}
            data-testid="inspector-shape-stroke"
            onChange={(event) => {
              onUpdate(node.id, { stroke: event.currentTarget.value })
            }}
          />
        </label>
      </div>
      <label className="inspector-field">
        <span>Stroke Width</span>
        <input
          type="number"
          min={0}
          max={128}
          step={0.5}
          value={strokeWidthDraft}
          data-testid="inspector-shape-stroke-width"
          onChange={(event) => {
            setStrokeWidthDraft(event.currentTarget.value)
          }}
          onBlur={(event) => {
            const nextValue = parseClampedNumber(event.currentTarget.value, 0, 128)
            if (nextValue === null) {
              setStrokeWidthDraft(String(node.strokeWidth))
              return
            }

            const normalized = Math.round(nextValue * 10) / 10
            setStrokeWidthDraft(String(normalized))
            if (normalized === node.strokeWidth) {
              return
            }

            onUpdate(node.id, { strokeWidth: normalized })
          }}
        />
      </label>
      {node.shapeType === 'roundedRect' ? (
        <label className="inspector-field">
          <span>Corner Radius</span>
          <input
            type="number"
            min={0}
            max={2000}
            step={1}
            value={cornerRadiusDraft}
            data-testid="inspector-shape-corner-radius"
            onChange={(event) => {
              setCornerRadiusDraft(event.currentTarget.value)
            }}
            onBlur={(event) => {
              const nextValue = parseClampedNumber(event.currentTarget.value, 0, 2000)
              if (nextValue === null) {
                setCornerRadiusDraft(String(node.cornerRadius))
                return
              }

              const rounded = Math.round(nextValue)
              setCornerRadiusDraft(String(rounded))
              if (rounded === node.cornerRadius) {
                return
              }

              onUpdate(node.id, { cornerRadius: rounded })
            }}
          />
        </label>
      ) : null}
    </div>
  )
}

export function InspectorPanel({
  projectName,
  canvas,
  backgroundColor,
  canvasCornerStyle,
  previewGrayscale,
  readabilityWarnings,
  selectedNodes,
  selectedCount,
  selectionBounds,
  onTransformNode,
  onSetCanvasSize,
  onSetCanvasUnit,
  onSetCanvasDpi,
  onApplyCanvasPreset,
  onSetBackgroundColor,
  onSetCanvasCornerStyle,
  onUpdateTextNode,
  onUpdateShapeNode,
  onUpdateImageNode,
}: InspectorPanelProps) {
  const singleSelectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null

  return (
    <section className="card-panel">
      <h2>Inspector</h2>
      <div className="inspector-grid">
        <span>Project</span>
        <span className="inspector-value">{projectName}</span>
        <span>Mode</span>
        <span className="inspector-value">Single page</span>
        <span>Selection</span>
        <span className="inspector-value" data-testid="inspector-selection-count">
          {selectedCount}
        </span>
        <span>Bounds</span>
        <span className="inspector-value" data-testid="inspector-selection-bounds">
          {formatSelectionBounds(selectionBounds)}
        </span>
      </div>

      <div className="inspector-section">
        <h3>Canvas</h3>
        <CanvasSettingsEditor
          key={[canvas.width, canvas.height, canvas.unit, canvas.dpi].join(':')}
          canvas={canvas}
          onSetCanvasSize={onSetCanvasSize}
          onSetCanvasUnit={onSetCanvasUnit}
          onSetCanvasDpi={onSetCanvasDpi}
          onApplyCanvasPreset={onApplyCanvasPreset}
        />
      </div>

      <div className="inspector-section">
        <h3>Background</h3>
        <label className="inspector-field">
          <span>Canvas Color</span>
          <input
            type="color"
            value={toColorInputValue(backgroundColor)}
            data-testid="inspector-background-color"
            onChange={(event) => {
              onSetBackgroundColor(event.currentTarget.value)
            }}
          />
        </label>
        <label className="inspector-field">
          <span>Canvas Corners</span>
          <select
            value={canvasCornerStyle}
            data-testid="inspector-canvas-corners"
            onChange={(event) => {
              onSetCanvasCornerStyle(event.currentTarget.value as CanvasCornerStyle)
            }}
          >
            <option value="square">Squared</option>
            <option value="rounded">Rounded</option>
          </select>
        </label>
      </div>

      <div className="inspector-section" data-testid="inspector-readability-section">
        <h3>E-ink Readability</h3>
        {!previewGrayscale ? (
          <p
            className="inspector-hint inspector-readability-hint"
            data-testid="inspector-readability-hint"
          >
            Enable Grayscale Preview to show readability warnings.
          </p>
        ) : null}
        {previewGrayscale && readabilityWarnings.length === 0 ? (
          <p className="inspector-readability-ok" data-testid="inspector-readability-ok">
            No readability warnings for visible text layers.
          </p>
        ) : null}
        {previewGrayscale && readabilityWarnings.length > 0 ? (
          <ul className="inspector-readability-list" data-testid="inspector-readability-list">
            {readabilityWarnings.map((warning, index) => (
              <li
                key={`${warning.nodeId}:${warning.kind}`}
                className="inspector-readability-warning"
                data-testid={`inspector-readability-item-${index}`}
              >
                {formatReadabilityWarning(warning)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {singleSelectedNode ? (
        <div className="inspector-section">
          <h3>Bounds</h3>
          <BoundsEditor
            key={[
              singleSelectedNode.id,
              singleSelectedNode.x,
              singleSelectedNode.y,
              singleSelectedNode.width,
              singleSelectedNode.height,
              singleSelectedNode.rotation,
            ].join(':')}
            node={singleSelectedNode}
            onTransformNode={onTransformNode}
          />
        </div>
      ) : null}

      <div className="inspector-section">
        <h3>Selection Properties</h3>
        {!singleSelectedNode && selectedCount === 0 ? (
          <p className="inspector-hint">
            Select one node to edit text, shape, or image properties.
          </p>
        ) : null}
        {!singleSelectedNode && selectedCount > 1 ? (
          <p className="inspector-hint">
            Multi-select is read-only in Step 5. Select a single node to edit properties.
          </p>
        ) : null}
        {singleSelectedNode?.type === 'text' ? (
          <TextNodeEditor
            key={[
              singleSelectedNode.id,
              singleSelectedNode.text,
              singleSelectedNode.fontSize,
              singleSelectedNode.fontWeight,
              singleSelectedNode.lineHeight,
            ].join(':')}
            node={singleSelectedNode}
            onUpdate={onUpdateTextNode}
          />
        ) : null}
        {singleSelectedNode?.type === 'shape' ? (
          <ShapeNodeEditor
            key={[
              singleSelectedNode.id,
              singleSelectedNode.strokeWidth,
              singleSelectedNode.cornerRadius,
            ].join(':')}
            node={singleSelectedNode}
            onUpdate={onUpdateShapeNode}
          />
        ) : null}
        {singleSelectedNode?.type === 'image' ? (
          <div className="inspector-edit-stack">
            <label className="inspector-field">
              <span>Fit</span>
              <select
                value={singleSelectedNode.fit}
                data-testid="inspector-image-fit"
                onChange={(event) => {
                  onUpdateImageNode(singleSelectedNode.id, {
                    fit: event.currentTarget.value as ImageFit,
                  })
                }}
              >
                <option value="cover">Cover</option>
                <option value="contain">Contain</option>
                <option value="stretch">Stretch</option>
              </select>
            </label>
          </div>
        ) : null}
      </div>
    </section>
  )
}
