import { useRef, useState, type ChangeEvent } from 'react'
import type { SceneNode, ShapeKind } from '../model'

interface InsertPanelProps {
  selectedNodes: SceneNode[]
  linePatternActive: boolean
  onSetLinePatternActive: (active: boolean) => void
  onInsertText: () => void
  onInsertShape: (shapeType: ShapeKind) => void
  onUploadImage: (file: File) => Promise<void>
  onFillLinesBetweenSelection: (count: number) => void
  onDistributeSelectedLines: () => void
}

const SHAPE_TOOLS: Array<{ label: string; shapeType: ShapeKind; testId: string }> = [
  { label: 'Rectangle', shapeType: 'rect', testId: 'insert-rect-button' },
  { label: 'Rounded Rectangle', shapeType: 'roundedRect', testId: 'insert-rounded-rect-button' },
  { label: 'Ellipse', shapeType: 'ellipse', testId: 'insert-ellipse-button' },
  { label: 'Line', shapeType: 'line', testId: 'insert-line-button' },
]

const MAX_LINE_PATTERN_INSERTIONS = 500

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message
  }

  return 'Image upload failed.'
}

function LinePatternTool({
  selectedNodes,
  active,
  onSetActive,
  onFillLinesBetweenSelection,
  onDistributeSelectedLines,
}: {
  selectedNodes: SceneNode[]
  active: boolean
  onSetActive: (active: boolean) => void
  onFillLinesBetweenSelection: (count: number) => void
  onDistributeSelectedLines: () => void
}) {
  const [lineCountDraft, setLineCountDraft] = useState('1')
  const selectedLines = selectedNodes.filter(
    (node) => node.type === 'shape' && node.shapeType === 'line',
  )
  const lineCount = Math.max(
    1,
    Math.min(MAX_LINE_PATTERN_INSERTIONS, Math.round(Number(lineCountDraft) || 1)),
  )
  const canFill = selectedLines.length === 2
  const canEqualize = selectedLines.length >= 3

  return (
    <section className="constraint-tool" data-testid="constraint-line-pattern">
      <button
        type="button"
        className="constraint-toggle"
        aria-expanded={active}
        data-testid="constraint-line-pattern-toggle"
        onClick={() => {
          onSetActive(!active)
        }}
      >
        <span>Line Pattern</span>
        <span aria-hidden>{active ? '-' : '+'}</span>
      </button>
      {active ? (
        <div className="constraint-panel">
          <p className="constraint-status" data-testid="constraint-line-pattern-status">
            {selectedLines.length} selected line{selectedLines.length === 1 ? '' : 's'}
          </p>
          <label className="constraint-field">
            <span>Lines between</span>
            <input
              type="number"
              min={1}
              max={MAX_LINE_PATTERN_INSERTIONS}
              step={1}
              value={lineCountDraft}
              data-testid="constraint-line-pattern-count"
              onChange={(event) => {
                setLineCountDraft(event.currentTarget.value)
              }}
            />
          </label>
          <button
            type="button"
            className="constraint-plus-button"
            disabled={!canFill}
            aria-label="Add evenly spaced line pattern"
            title="Add evenly spaced line pattern"
            data-testid="constraint-line-pattern-add"
            onClick={() => {
              onFillLinesBetweenSelection(lineCount)
            }}
          >
            +
          </button>
          {canEqualize ? (
            <button
              type="button"
              className="constraint-secondary-button"
              data-testid="constraint-line-pattern-equalize"
              onClick={onDistributeSelectedLines}
            >
              Equalize Spacing
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

export function InsertPanel({
  selectedNodes,
  linePatternActive,
  onSetLinePatternActive,
  onInsertText,
  onInsertShape,
  onUploadImage,
  onFillLinesBetweenSelection,
  onDistributeSelectedLines,
}: InsertPanelProps) {
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const imageInputRef = useRef<HTMLInputElement | null>(null)

  const onImageSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }

    setUploadError(null)
    setUploading(true)
    try {
      await onUploadImage(file)
    } catch (error) {
      setUploadError(toErrorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="card-panel">
      <h2>Insert</h2>
      <ul className="insert-list">
        <li className="insert-item">
          <button
            className="insert-action"
            type="button"
            data-testid="insert-text-button"
            onClick={onInsertText}
          >
            Text
          </button>
        </li>
        {SHAPE_TOOLS.map((tool) => (
          <li key={tool.label} className="insert-item">
            <button
              className="insert-action"
              type="button"
              data-testid={tool.testId}
              onClick={() => {
                onInsertShape(tool.shapeType)
              }}
            >
              {tool.label}
            </button>
          </li>
        ))}
        <li className="insert-item">
          <button
            className="insert-action"
            type="button"
            data-testid="insert-image-button"
            disabled={uploading}
            onClick={() => {
              imageInputRef.current?.click()
            }}
          >
            {uploading ? 'Uploading image...' : 'Image'}
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="insert-image-input"
            data-testid="insert-image-input"
            onChange={onImageSelection}
          />
        </li>
      </ul>
      {uploadError ? (
        <p className="insert-error" role="alert" data-testid="insert-image-error">
          {uploadError}
        </p>
      ) : null}
      <div className="constraints-menu">
        <h3>Constraints</h3>
        <LinePatternTool
          selectedNodes={selectedNodes}
          active={linePatternActive}
          onSetActive={onSetLinePatternActive}
          onFillLinesBetweenSelection={onFillLinesBetweenSelection}
          onDistributeSelectedLines={onDistributeSelectedLines}
        />
      </div>
    </section>
  )
}
