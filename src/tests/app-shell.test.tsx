import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import * as exporter from '../export'
import { createDefaultProjectDocument } from '../model'
import type { StoredProjectRecord } from '../persistence'
import * as persistence from '../persistence'
import { useEditorStore } from '../store'

function createStoredProject(id: string, name: string, updatedAt: string): StoredProjectRecord {
  const document = createDefaultProjectDocument(name)
  document.metadata.id = id
  document.metadata.name = name
  document.metadata.updatedAt = updatedAt

  return {
    id,
    document,
    updatedAt,
  }
}

function createDeferredPromise<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve
    reject = innerReject
  })

  return {
    promise,
    resolve,
    reject,
  }
}

describe('Template builder shell', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true),
    )
    vi.stubGlobal('alert', vi.fn())
    vi.stubGlobal(
      'prompt',
      vi.fn(() => null),
    )
  })

  it('renders the single-page editor shell', () => {
    render(<App />)

    expect(screen.getByTestId('app-shell')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Template Builder' })).toBeInTheDocument()
    expect(screen.getByTestId('editor-canvas')).toBeInTheDocument()
  })

  it('supports insert buttons and inspector background editing', () => {
    render(<App />)

    expect(document.querySelectorAll('.layer-item')).toHaveLength(3)

    fireEvent.click(screen.getByTestId('insert-text-button'))

    expect(document.querySelectorAll('.layer-item')).toHaveLength(4)
    expect(screen.getByTestId('inspector-selection-count')).toHaveTextContent('1')

    const colorInput = screen.getByTestId('inspector-background-color')
    fireEvent.change(colorInput, { target: { value: '#112233' } })

    expect(useEditorStore.getState().document.background.color).toBe('#112233'.toUpperCase())
  })

  it('inserts straight horizontal line shapes', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('insert-line-button'))

    const lineNode = useEditorStore
      .getState()
      .document.nodes.find((node) => node.type === 'shape' && node.shapeType === 'line')

    expect(lineNode).toMatchObject({
      height: 0,
      rotation: 0,
    })
  })

  it('supports canvas zoom buttons', () => {
    render(<App />)

    const zoomOut = screen.getByTestId('canvas-zoom-out')
    const zoomIn = screen.getByTestId('canvas-zoom-in')
    const zoomReset = screen.getByTestId('canvas-zoom-reset')

    expect(zoomReset).toHaveTextContent('100%')

    fireEvent.click(zoomOut)
    expect(zoomReset).toHaveTextContent('75%')

    fireEvent.click(zoomIn)
    expect(zoomReset).toHaveTextContent('100%')

    fireEvent.click(zoomIn)
    expect(zoomReset).toHaveTextContent('125%')

    fireEvent.click(zoomReset)
    expect(zoomReset).toHaveTextContent('100%')
  })

  it('supports canvas corner and selected-line constraint controls', () => {
    render(<App />)

    expect(screen.getByTestId('inspector-canvas-corners')).toHaveValue('square')
    fireEvent.change(screen.getByTestId('inspector-canvas-corners'), {
      target: { value: 'rounded' },
    })
    expect(useEditorStore.getState().document.background.cornerStyle).toBe('rounded')

    fireEvent.click(screen.getByTestId('insert-line-button'))
    const firstLineId = useEditorStore.getState().selection.selectedNodeIds[0]
    fireEvent.click(screen.getByTestId('insert-line-button'))
    const secondLineId = useEditorStore.getState().selection.selectedNodeIds[0]

    if (!firstLineId || !secondLineId) {
      throw new Error('Expected inserted line ids')
    }

    act(() => {
      useEditorStore.getState().selectOnlyNode(firstLineId)
      useEditorStore.getState().selectNode(secondLineId, true)
    })

    fireEvent.click(screen.getByTestId('constraint-line-pattern-toggle'))

    expect(screen.getByTestId('constraint-line-pattern')).toBeInTheDocument()
    expect(screen.getByTestId('constraint-line-pattern-count')).toBeInTheDocument()
    expect(screen.getByTestId('constraint-line-pattern-add')).toBeEnabled()
  })

  it('edits selected node bounds from the inspector', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('insert-rect-button'))
    const selectedId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!selectedId) {
      throw new Error('Expected selected rectangle id')
    }

    const xInput = screen.getByTestId('inspector-bounds-x')
    fireEvent.change(xInput, { target: { value: '42' } })
    fireEvent.blur(xInput)

    const widthInput = screen.getByTestId('inspector-bounds-width')
    fireEvent.change(widthInput, { target: { value: '300' } })
    fireEvent.blur(widthInput)

    const rotationInput = screen.getByTestId('inspector-bounds-rotation')
    fireEvent.change(rotationInput, { target: { value: '15' } })
    fireEvent.blur(rotationInput)

    const node = useEditorStore.getState().document.nodes.find((candidate) => {
      return candidate.id === selectedId
    })

    expect(node?.x).toBe(42)
    expect(node?.width).toBe(300)
    expect(node?.rotation).toBe(15)
  })

  it('does not delete selected nodes when backspace edits a bounds field', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('insert-rect-button'))
    const selectedId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!selectedId) {
      throw new Error('Expected selected rectangle id')
    }

    const xInput = screen.getByTestId('inspector-bounds-x')
    fireEvent.keyDown(xInput, { key: 'Backspace' })

    expect(useEditorStore.getState().document.nodes.some((node) => node.id === selectedId)).toBe(
      true,
    )
  })

  it('supports toolbar delete for selected nodes', () => {
    render(<App />)

    const deleteButton = screen.getByTestId('toolbar-delete-selection')
    expect(deleteButton).toBeDisabled()

    fireEvent.click(screen.getByTestId('insert-text-button'))
    expect(deleteButton).toBeEnabled()
    expect(document.querySelectorAll('.layer-item')).toHaveLength(4)

    fireEvent.click(deleteButton)
    expect(document.querySelectorAll('.layer-item')).toHaveLength(3)
    expect(deleteButton).toBeDisabled()
  })

  it('supports layer options menu delete action', () => {
    render(<App />)

    expect(document.querySelectorAll('.layer-item')).toHaveLength(3)

    const firstMenuTrigger = document.querySelector(
      '[data-testid^="layer-menu-trigger-"]',
    ) as HTMLButtonElement | null
    if (!firstMenuTrigger) {
      throw new Error('Expected at least one layer menu trigger')
    }

    fireEvent.click(firstMenuTrigger)

    const deleteFromMenu = document.querySelector(
      '[data-testid^="layer-menu-delete-"]',
    ) as HTMLButtonElement | null
    if (!deleteFromMenu) {
      throw new Error('Expected layer menu delete action')
    }

    fireEvent.click(deleteFromMenu)
    expect(document.querySelectorAll('.layer-item')).toHaveLength(2)
  })

  it('renders editable canvas controls in inspector', () => {
    render(<App />)

    expect(screen.getByTestId('inspector-canvas-preset')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-canvas-width')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-canvas-height')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-canvas-unit')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-canvas-dpi')).toBeInTheDocument()
  })

  it('applies canvas preset selection from inspector', () => {
    render(<App />)

    const presetSelect = screen.getByTestId('inspector-canvas-preset')
    fireEvent.change(presetSelect, { target: { value: 'print-8x4-in-300' } })

    expect(useEditorStore.getState().document.canvas).toEqual({
      width: 2400,
      height: 1200,
      unit: 'in',
      dpi: 300,
    })
  })

  it('blocks invalid canvas dimensions and shows field-level errors', () => {
    render(<App />)

    const widthInput = screen.getByTestId('inspector-canvas-width')
    const canvasBefore = useEditorStore.getState().document.canvas

    fireEvent.change(widthInput, { target: { value: '0' } })
    fireEvent.blur(widthInput)

    expect(screen.getByTestId('inspector-canvas-width-error')).toBeInTheDocument()
    expect(useEditorStore.getState().document.canvas.width).toBe(canvasBefore.width)
  })

  it('keeps existing canvas errors visible when another field also becomes invalid', () => {
    render(<App />)

    const widthInput = screen.getByTestId('inspector-canvas-width')
    fireEvent.change(widthInput, { target: { value: '0' } })
    fireEvent.blur(widthInput)
    expect(screen.getByTestId('inspector-canvas-width-error')).toBeInTheDocument()

    const dpiInput = screen.getByTestId('inspector-canvas-dpi')
    fireEvent.change(dpiInput, { target: { value: '10' } })
    fireEvent.blur(dpiInput)

    expect(screen.getByTestId('inspector-canvas-width-error')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-canvas-dpi-error')).toBeInTheDocument()
  })

  it('commits manual canvas resize on blur (not on change)', () => {
    render(<App />)

    const widthInput = screen.getByTestId('inspector-canvas-width')
    const stateBeforeChange = useEditorStore.getState()
    const commandsBefore = stateBeforeChange.historyStack.past.length

    fireEvent.change(widthInput, { target: { value: '1600' } })
    expect(useEditorStore.getState().historyStack.past).toHaveLength(commandsBefore)

    fireEvent.blur(widthInput)
    expect(useEditorStore.getState().document.canvas.width).toBe(1600)
    expect(useEditorStore.getState().historyStack.past).toHaveLength(commandsBefore + 1)
  })

  it('shows readability hint while grayscale preview is disabled', () => {
    render(<App />)

    expect(screen.getByTestId('inspector-readability-section')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-readability-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('inspector-readability-list')).not.toBeInTheDocument()
    expect(screen.queryByTestId('inspector-readability-ok')).not.toBeInTheDocument()
  })

  it('shows readability warnings only when grayscale preview is enabled', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('insert-text-button'))
    const fontSizeInput = screen.getByTestId('inspector-text-font-size')
    fireEvent.change(fontSizeInput, { target: { value: '12' } })
    fireEvent.blur(fontSizeInput)
    fireEvent.change(screen.getByTestId('inspector-text-color'), {
      target: { value: '#999999' },
    })

    expect(screen.getByTestId('inspector-readability-hint')).toBeInTheDocument()
    expect(screen.queryByTestId('inspector-readability-list')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Grayscale Preview' }))

    expect(screen.getByTestId('inspector-readability-list')).toBeInTheDocument()
    expect(screen.getByTestId('inspector-readability-item-0')).toBeInTheDocument()
    expect(screen.queryByTestId('inspector-readability-hint')).not.toBeInTheDocument()
  })

  it('shows readability clear state when preview is enabled and no warnings exist', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('button', { name: 'Grayscale Preview' }))

    expect(screen.getByTestId('inspector-readability-ok')).toBeInTheDocument()
    expect(screen.queryByTestId('inspector-readability-list')).not.toBeInTheDocument()
  })

  it('does not mutate stored colors when toggling grayscale preview', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('insert-text-button'))
    fireEvent.change(screen.getByTestId('inspector-text-color'), {
      target: { value: '#112233' },
    })
    fireEvent.change(screen.getByTestId('inspector-background-color'), {
      target: { value: '#ddeeff' },
    })

    const selectedId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!selectedId) {
      throw new Error('Expected inserted text node to be selected')
    }

    const beforeState = useEditorStore.getState().document
    const beforeTextNode = beforeState.nodes.find((node) => node.id === selectedId)
    if (!beforeTextNode || beforeTextNode.type !== 'text') {
      throw new Error('Expected selected node to be text')
    }

    const beforeBackgroundColor = beforeState.background.color
    const beforeTextColor = beforeTextNode.color

    fireEvent.click(screen.getByRole('button', { name: 'Grayscale Preview' }))
    fireEvent.click(screen.getByRole('button', { name: 'Color Preview' }))

    const afterState = useEditorStore.getState().document
    const afterTextNode = afterState.nodes.find((node) => node.id === selectedId)
    if (!afterTextNode || afterTextNode.type !== 'text') {
      throw new Error('Expected selected node to stay as text')
    }

    expect(afterState.background.color).toBe(beforeBackgroundColor)
    expect(afterTextNode.color).toBe(beforeTextColor)
  })

  it('saves locally and clears unsaved toolbar state', async () => {
    const saveProjectSpy = vi.spyOn(persistence, 'saveProject').mockResolvedValue()

    render(<App />)

    expect(screen.getByTestId('toolbar-dirty-indicator')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('toolbar-save-project'))

    await waitFor(() => {
      expect(saveProjectSpy).toHaveBeenCalledTimes(1)
    })

    expect(screen.queryByTestId('toolbar-dirty-indicator')).not.toBeInTheDocument()
    expect(screen.getByTestId('toolbar-save-state')).toHaveTextContent('Saved locally.')
  })

  it('shows unsaved confirmation when creating new or opening another template', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const listProjectsSpy = vi
      .spyOn(persistence, 'listProjects')
      .mockResolvedValue([createStoredProject('saved-1', 'Saved 1', '2026-02-17T00:00:00.000Z')])

    render(<App />)

    const currentName = useEditorStore.getState().document.metadata.name

    fireEvent.click(screen.getByTestId('toolbar-new-project'))
    expect(confirmSpy).toHaveBeenCalledTimes(1)
    expect(useEditorStore.getState().document.metadata.name).toBe(currentName)

    fireEvent.click(screen.getByTestId('toolbar-open-library'))
    await waitFor(() => {
      expect(listProjectsSpy).toHaveBeenCalled()
    })

    fireEvent.click(screen.getByTestId('template-library-open-saved-1'))
    expect(confirmSpy).toHaveBeenCalledTimes(2)
    expect(useEditorStore.getState().document.metadata.name).toBe(currentName)
  })

  it('supports library duplicate, rename, and delete actions', async () => {
    const projects = [
      createStoredProject('project-a', 'Project A', '2026-02-17T10:00:00.000Z'),
      createStoredProject('project-b', 'Project B', '2026-02-17T09:00:00.000Z'),
    ]
    vi.spyOn(persistence, 'listProjects').mockResolvedValue(projects)
    const saveProjectSpy = vi.spyOn(persistence, 'saveProject').mockResolvedValue()
    vi.spyOn(persistence, 'cloneImageAssetsForProject').mockResolvedValue({})
    const deleteProjectSpy = vi.spyOn(persistence, 'deleteProject').mockResolvedValue()
    vi.spyOn(window, 'prompt').mockReturnValue('Project A Renamed')

    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-library'))
    await waitFor(() => {
      expect(screen.getByTestId('template-library-dialog')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('template-library-duplicate-project-a'))
    await waitFor(() => {
      expect(saveProjectSpy).toHaveBeenCalledTimes(1)
    })
    const duplicateCall = saveProjectSpy.mock.calls[0]?.[0]
    expect(duplicateCall?.metadata.name).toBe('Project A Copy')

    fireEvent.click(screen.getByTestId('template-library-rename-project-a'))
    await waitFor(() => {
      expect(saveProjectSpy).toHaveBeenCalledTimes(2)
    })
    const renameCall = saveProjectSpy.mock.calls[1]?.[0]
    expect(renameCall?.metadata.name).toBe('Project A Renamed')

    fireEvent.click(screen.getByTestId('template-library-delete-project-b'))
    await waitFor(() => {
      expect(deleteProjectSpy).toHaveBeenCalledWith('project-b')
    })
  })

  it('blocks rename conflicts and suggests the next available name', async () => {
    const projects = [
      createStoredProject('project-a', 'Project A', '2026-02-17T10:00:00.000Z'),
      createStoredProject('project-b', 'Project A 2', '2026-02-17T09:00:00.000Z'),
    ]
    vi.spyOn(persistence, 'listProjects').mockResolvedValue(projects)
    const saveProjectSpy = vi.spyOn(persistence, 'saveProject').mockResolvedValue()
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.spyOn(window, 'prompt').mockReturnValue('Project A')

    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-library'))
    await waitFor(() => {
      expect(screen.getByTestId('template-library-dialog')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('template-library-rename-project-b'))

    expect(saveProjectSpy).not.toHaveBeenCalled()
    expect(alertSpy).toHaveBeenCalledWith(
      'A template named "Project A" already exists. Try "Project A 2" instead.',
    )
  })

  it('opens export settings modal with default values', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-export-dialog'))

    expect(screen.getByTestId('export-settings-dialog')).toBeInTheDocument()
    expect(screen.getByTestId('export-file-name-input')).toHaveValue('Untitled template')
    expect(screen.getByTestId('export-format-png')).toBeChecked()
    expect(screen.getByTestId('export-format-pdf')).not.toBeChecked()
    expect(screen.getByTestId('export-scale-select')).toHaveValue('1')
    expect(screen.getByTestId('export-pdf-page-select')).toBeEnabled()
    expect(screen.getByTestId('export-pdf-fit-select')).toBeEnabled()
  })

  it('validates export form file name and selected formats', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-export-dialog'))

    fireEvent.change(screen.getByTestId('export-file-name-input'), { target: { value: '  ' } })
    fireEvent.click(screen.getByTestId('export-format-png'))
    fireEvent.click(screen.getByTestId('export-submit-button'))

    expect(screen.getByTestId('export-settings-validation')).toHaveTextContent(
      'File name is required.',
    )

    fireEvent.change(screen.getByTestId('export-file-name-input'), { target: { value: 'my-file' } })
    fireEvent.click(screen.getByTestId('export-submit-button'))

    expect(screen.getByTestId('export-settings-validation')).toHaveTextContent(
      'Select at least one export format.',
    )
  })

  it('keeps PNG selected when enabling PDF from an empty format selection state', () => {
    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-export-dialog'))

    fireEvent.click(screen.getByTestId('export-format-png'))
    expect(screen.getByTestId('export-format-png')).not.toBeChecked()
    expect(screen.getByTestId('export-format-pdf')).not.toBeChecked()

    fireEvent.click(screen.getByTestId('export-format-pdf'))

    expect(screen.getByTestId('export-format-png')).toBeChecked()
    expect(screen.getByTestId('export-format-pdf')).toBeChecked()
  })

  it('shows export busy state and surfaces errors', async () => {
    const deferred = createDeferredPromise<Blob>()
    deferred.promise.catch(() => {
      // Promise rejection is asserted through UI state below.
    })
    vi.spyOn(exporter, 'createPngExportBlob').mockReturnValue(deferred.promise)

    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-export-dialog'))
    fireEvent.click(screen.getByTestId('export-submit-button'))

    await waitFor(() => {
      expect(screen.getByTestId('export-submit-button')).toBeDisabled()
      expect(screen.getByTestId('export-close-button')).toBeDisabled()
    })

    deferred.reject(new Error('Export failed'))

    await waitFor(() => {
      expect(screen.getByTestId('export-settings-error')).toHaveTextContent('Export failed')
      expect(screen.getByTestId('export-submit-button')).toBeEnabled()
    })
  })

  it('surfaces import validation errors in the template library', async () => {
    vi.spyOn(persistence, 'listProjects').mockResolvedValue([])
    vi.spyOn(persistence, 'readTemplateFile').mockRejectedValue(new Error('Invalid template file'))

    render(<App />)

    fireEvent.click(screen.getByTestId('toolbar-open-library'))
    await waitFor(() => {
      expect(screen.getByTestId('template-library-dialog')).toBeInTheDocument()
    })

    const input = screen.getByTestId('template-library-import-input')
    fireEvent.change(input, {
      target: {
        files: [new File(['invalid'], 'invalid.tmpl.json', { type: 'application/json' })],
      },
    })

    await waitFor(() => {
      expect(screen.getByTestId('template-library-error')).toHaveTextContent(
        'Invalid template file',
      )
    })
  })
})
