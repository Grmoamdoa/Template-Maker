import type Konva from 'konva'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildExportFileName,
  createDefaultExportSettings,
  createPdfExport,
  createPngExportBlob,
  type ExportSettings,
} from '../export'
import { createDefaultProjectDocument, type ProjectDocumentV1 } from '../model'
import { analyzeTextReadability } from '../preview'
import {
  CanvasViewport,
  EditorToolbar,
  ExportSettingsDialog,
  InspectorPanel,
  InsertPanel,
  LayersPanel,
  TemplateLibraryDialog,
  type ExportDialogSubmitInput,
  type TemplateLibraryListItem,
} from '../editor'
import { getSelectionBounds } from '../editor/geometry'
import {
  buildDuplicateName,
  cloneImageAssetsForProject,
  deleteProject,
  deleteUnreferencedAssetsForProject,
  listProjects,
  normalizeProjectName,
  parseTemplateDocument,
  readTemplateFile,
  saveImageAsset,
  saveProject,
  serializeProjectDocument,
  suggestConflictName,
  type StoredProjectRecord,
} from '../persistence'
import { useEditorStore, type NodeTransformUpdate } from '../store'
import './app-shell.css'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

function createRecordId(prefix: string): string {
  const randomId = globalThis.crypto?.randomUUID()
  if (randomId) {
    return randomId
  }

  return `${prefix}-${Date.now()}`
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message
  }

  return fallback
}

function sanitizeFileSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function buildTemplateExportFileName(projectName: string): string {
  const safe = sanitizeFileSegment(projectName)
  const fallback = 'template'
  return `${safe.length > 0 ? safe : fallback}.tmpl.json`
}

function triggerFileDownload(
  fileName: string,
  contents: string,
  mimeType = 'application/json',
): void {
  const blob = new Blob([contents], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function triggerBlobDownload(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  // Delay cleanup so browsers can reliably start the download, especially when
  // multiple files are triggered back-to-back from one export action.
  window.setTimeout(() => {
    link.remove()
    URL.revokeObjectURL(url)
  }, 1_000)
}

async function waitForNextPaint(): Promise<void> {
  await new Promise<void>((resolve) => {
    if (typeof window.requestAnimationFrame !== 'function') {
      setTimeout(resolve, 0)
      return
    }

    window.requestAnimationFrame(() => resolve())
  })
}

function cloneDocument(document: ProjectDocumentV1): ProjectDocumentV1 {
  return parseTemplateDocument(serializeProjectDocument(document))
}

function hasImageNodes(document: ProjectDocumentV1): boolean {
  return document.nodes.some((node) => node.type === 'image')
}

export function TemplateBuilderApp() {
  const document = useEditorStore((state) => state.document)
  const projectId = document.metadata.id
  const projectName = document.metadata.name
  const canvas = document.canvas
  const backgroundColor = document.background.color
  const canvasCornerStyle = document.background.cornerStyle
  const nodes = document.nodes

  const selectedNodeIds = useEditorStore((state) => state.selection.selectedNodeIds)
  const previewGrayscale = useEditorStore((state) => state.previewGrayscale)
  const history = useEditorStore((state) => state.history)
  const replaceDocument = useEditorStore((state) => state.replaceDocument)
  const selectOnlyNode = useEditorStore((state) => state.selectOnlyNode)
  const insertTextNode = useEditorStore((state) => state.insertTextNode)
  const insertShapeNode = useEditorStore((state) => state.insertShapeNode)
  const insertImageNodeFromAsset = useEditorStore((state) => state.insertImageNodeFromAsset)
  const setBackgroundColor = useEditorStore((state) => state.setBackgroundColor)
  const setCanvasCornerStyle = useEditorStore((state) => state.setCanvasCornerStyle)
  const updateTextNode = useEditorStore((state) => state.updateTextNode)
  const updateShapeNode = useEditorStore((state) => state.updateShapeNode)
  const updateImageNode = useEditorStore((state) => state.updateImageNode)
  const fillLinesBetweenSelection = useEditorStore((state) => state.fillLinesBetweenSelection)
  const distributeSelectedLines = useEditorStore((state) => state.distributeSelectedLines)
  const setCanvasSize = useEditorStore((state) => state.setCanvasSize)
  const setCanvasUnit = useEditorStore((state) => state.setCanvasUnit)
  const setCanvasDpi = useEditorStore((state) => state.setCanvasDpi)
  const applyCanvasPreset = useEditorStore((state) => state.applyCanvasPreset)
  const transformSelection = useEditorStore((state) => state.transformSelection)
  const deleteSelection = useEditorStore((state) => state.deleteSelection)
  const deleteNodeById = useEditorStore((state) => state.deleteNodeById)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const togglePreview = useEditorStore((state) => state.togglePreview)

  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryProjects, setLibraryProjects] = useState<StoredProjectRecord[]>([])
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [libraryBusy, setLibraryBusy] = useState(false)
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [libraryStatus, setLibraryStatus] = useState<string | null>(null)

  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<string | null>(null)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportStatus, setExportStatus] = useState<string | null>(null)
  const [exportRendering, setExportRendering] = useState(false)
  const [linePatternActive, setLinePatternActive] = useState(false)
  const stageRef = useRef<Konva.Stage | null>(null)

  const selectionBounds = getSelectionBounds(nodes, selectedNodeIds)
  const nextExportFileName = buildExportFileName(projectName, 'png')
  const defaultExportSettings = useMemo(() => {
    return createDefaultExportSettings(projectName, canvas)
  }, [canvas, projectName])
  const selectedNodes = useMemo(() => {
    const selected = new Set(selectedNodeIds)
    return nodes.filter((node) => selected.has(node.id))
  }, [nodes, selectedNodeIds])
  const imageAssetIds = useMemo(() => {
    return nodes.filter((node) => node.type === 'image').map((node) => node.assetId)
  }, [nodes])
  const readabilityWarnings = useMemo(() => {
    return analyzeTextReadability(document, {
      minFontSizePx: 18,
      minContrastRatio: 4.5,
    })
  }, [document])

  const currentSnapshot = useMemo(() => {
    try {
      return serializeProjectDocument(document)
    } catch {
      return null
    }
  }, [document])
  const isDirty = currentSnapshot === null || lastSavedSnapshot !== currentSnapshot

  const libraryItems = useMemo<TemplateLibraryListItem[]>(() => {
    return libraryProjects.map((project) => ({
      id: project.id,
      name: project.document.metadata.name,
      updatedAt: project.updatedAt,
      isCurrent: project.id === projectId,
    }))
  }, [libraryProjects, projectId])

  const refreshLibraryProjects = useCallback(async () => {
    setLibraryLoading(true)
    setLibraryError(null)
    try {
      const projects = await listProjects()
      setLibraryProjects(projects)
    } catch (error) {
      setLibraryError(toErrorMessage(error, 'Failed to load local templates.'))
    } finally {
      setLibraryLoading(false)
    }
  }, [])

  const confirmDiscardUnsaved = useCallback(() => {
    if (!isDirty) {
      return true
    }

    return window.confirm('You have unsaved changes. Continue and discard them?')
  }, [isDirty])

  const onUploadImage = useCallback(
    async (file: File) => {
      const asset = await saveImageAsset({
        projectId,
        file,
      })
      insertImageNodeFromAsset({
        assetId: asset.id,
        width: asset.width,
        height: asset.height,
      })
    },
    [insertImageNodeFromAsset, projectId],
  )

  useEffect(() => {
    void deleteUnreferencedAssetsForProject(projectId, imageAssetIds).catch(() => {
      // Cleanup is best-effort and should not block editing interactions.
    })
  }, [imageAssetIds, projectId])

  useEffect(() => {
    if (saveState !== 'saved' || !isDirty) {
      return
    }

    setSaveState('idle')
    setSaveMessage(null)
  }, [isDirty, saveState])

  useEffect(() => {
    if (!libraryOpen) {
      return
    }

    void refreshLibraryProjects()
  }, [libraryOpen, refreshLibraryProjects])

  const onSaveProject = useCallback(async () => {
    setSaveState('saving')
    setSaveMessage('Saving locally...')
    setLibraryError(null)

    try {
      await saveProject(document)
      const snapshot = serializeProjectDocument(document)
      setLastSavedSnapshot(snapshot)
      setSaveState('saved')
      setSaveMessage('Saved locally.')
      setLibraryStatus(`Saved "${document.metadata.name}".`)
      if (libraryOpen) {
        await refreshLibraryProjects()
      }
    } catch (error) {
      setSaveState('error')
      setSaveMessage(toErrorMessage(error, 'Save failed.'))
    }
  }, [document, libraryOpen, refreshLibraryProjects])

  const onNewProject = useCallback(() => {
    if (!confirmDiscardUnsaved()) {
      return
    }

    replaceDocument(createDefaultProjectDocument('Untitled template'))
    setLastSavedSnapshot(null)
    setSaveState('idle')
    setSaveMessage(null)
    setLibraryStatus('Created a new unsaved template.')
  }, [confirmDiscardUnsaved, replaceDocument])

  const onOpenLibrary = useCallback(() => {
    setLibraryOpen(true)
  }, [])

  const onOpenExportDialog = useCallback(() => {
    setExportDialogOpen(true)
    setExportError(null)
    setExportStatus(null)
  }, [])

  const onCloseExportDialog = useCallback(() => {
    if (exportBusy) {
      return
    }

    setExportDialogOpen(false)
    setExportError(null)
    setExportStatus(null)
  }, [exportBusy])

  const onStageReady = useCallback((stage: Konva.Stage | null) => {
    stageRef.current = stage
  }, [])

  const onTransformNodeFromInspector = useCallback(
    (nodeId: string, update: NodeTransformUpdate) => {
      transformSelection({ [nodeId]: update }, 'Update bounds')
    },
    [transformSelection],
  )

  const onCloseLibrary = useCallback(() => {
    setLibraryOpen(false)
    setLibraryError(null)
    setLibraryStatus(null)
  }, [])

  const onOpenProjectFromLibrary = useCallback(
    async (targetProjectId: string) => {
      const target = libraryProjects.find((project) => project.id === targetProjectId)
      if (!target) {
        setLibraryError('Selected template is no longer available.')
        return
      }

      if (!confirmDiscardUnsaved()) {
        return
      }

      replaceDocument(target.document)
      setLastSavedSnapshot(serializeProjectDocument(target.document))
      setSaveState('idle')
      setSaveMessage('Opened local template.')
      setLibraryStatus(`Opened "${target.document.metadata.name}".`)
      setLibraryOpen(false)
    },
    [confirmDiscardUnsaved, libraryProjects, replaceDocument],
  )

  const onDuplicateProjectFromLibrary = useCallback(
    async (sourceProjectId: string) => {
      const source = libraryProjects.find((project) => project.id === sourceProjectId)
      if (!source) {
        setLibraryError('Template to duplicate was not found.')
        return
      }

      setLibraryBusy(true)
      setLibraryError(null)
      try {
        const existingNames = libraryProjects.map((project) => project.document.metadata.name)
        let copyNumber = 1
        let duplicateName = buildDuplicateName(source.document.metadata.name, copyNumber)
        while (
          existingNames.some(
            (name) => name.trim().toLocaleLowerCase() === duplicateName.trim().toLocaleLowerCase(),
          )
        ) {
          copyNumber += 1
          duplicateName = buildDuplicateName(source.document.metadata.name, copyNumber)
        }

        const duplicate = cloneDocument(source.document)
        const now = new Date().toISOString()
        const duplicateProjectId = createRecordId('template')
        duplicate.metadata.id = duplicateProjectId
        duplicate.metadata.name = duplicateName
        duplicate.metadata.createdAt = now
        duplicate.metadata.updatedAt = now

        const assetIdMap = await cloneImageAssetsForProject(source.id, duplicateProjectId)
        duplicate.nodes = duplicate.nodes.map((node) => {
          if (node.type !== 'image') {
            return node
          }

          return {
            ...node,
            assetId: assetIdMap[node.assetId] ?? node.assetId,
          }
        })

        await saveProject(duplicate)
        setLibraryStatus(`Duplicated "${source.document.metadata.name}" as "${duplicateName}".`)
        await refreshLibraryProjects()
      } catch (error) {
        setLibraryError(toErrorMessage(error, 'Failed to duplicate template.'))
      } finally {
        setLibraryBusy(false)
      }
    },
    [libraryProjects, refreshLibraryProjects],
  )

  const onRenameProjectFromLibrary = useCallback(
    async (targetProjectId: string) => {
      const target = libraryProjects.find((project) => project.id === targetProjectId)
      if (!target) {
        setLibraryError('Template to rename was not found.')
        return
      }

      const promptValue = window.prompt('Rename template', target.document.metadata.name)
      if (promptValue === null) {
        return
      }

      const nextName = normalizeProjectName(promptValue)
      const existingNames = libraryProjects
        .filter((project) => project.id !== targetProjectId)
        .map((project) => project.document.metadata.name)
      const hasConflict = existingNames.some(
        (name) => name.trim().toLocaleLowerCase() === nextName.trim().toLocaleLowerCase(),
      )
      if (hasConflict) {
        const suggestion = suggestConflictName(existingNames, nextName)
        const conflictMessage = `A template named "${nextName}" already exists. Try "${suggestion}" instead.`
        window.alert(conflictMessage)
        setLibraryStatus(conflictMessage)
        return
      }

      setLibraryBusy(true)
      setLibraryError(null)
      try {
        const sourceDocument = targetProjectId === projectId ? document : target.document
        const renamed = cloneDocument(sourceDocument)
        renamed.metadata.name = nextName
        renamed.metadata.updatedAt = new Date().toISOString()

        await saveProject(renamed)
        setLibraryStatus(`Renamed template to "${nextName}".`)

        if (targetProjectId === projectId) {
          replaceDocument(renamed)
          const snapshot = serializeProjectDocument(renamed)
          setLastSavedSnapshot(snapshot)
          setSaveState('saved')
          setSaveMessage('Saved locally.')
        }

        await refreshLibraryProjects()
      } catch (error) {
        setLibraryError(toErrorMessage(error, 'Failed to rename template.'))
      } finally {
        setLibraryBusy(false)
      }
    },
    [document, libraryProjects, projectId, refreshLibraryProjects, replaceDocument],
  )

  const onDeleteProjectFromLibrary = useCallback(
    async (targetProjectId: string) => {
      const target = libraryProjects.find((project) => project.id === targetProjectId)
      if (!target) {
        setLibraryError('Template to delete was not found.')
        return
      }

      if (targetProjectId === projectId && isDirty && !confirmDiscardUnsaved()) {
        return
      }

      const accepted = window.confirm(
        `Delete "${target.document.metadata.name}"? This removes its local project record and image assets.`,
      )
      if (!accepted) {
        return
      }

      setLibraryBusy(true)
      setLibraryError(null)
      try {
        await deleteProject(targetProjectId)
        setLibraryStatus(`Deleted "${target.document.metadata.name}".`)
        if (targetProjectId === projectId) {
          replaceDocument(createDefaultProjectDocument('Untitled template'))
          setLastSavedSnapshot(null)
          setSaveState('idle')
          setSaveMessage(null)
        }
        await refreshLibraryProjects()
      } catch (error) {
        setLibraryError(toErrorMessage(error, 'Failed to delete template.'))
      } finally {
        setLibraryBusy(false)
      }
    },
    [
      confirmDiscardUnsaved,
      isDirty,
      libraryProjects,
      projectId,
      refreshLibraryProjects,
      replaceDocument,
    ],
  )

  const onExportTemplateFile = useCallback(() => {
    try {
      const serialized = serializeProjectDocument(document)
      if (hasImageNodes(document)) {
        window.alert(
          'This .tmpl.json export contains document data only. Image assets are not bundled in template files.',
        )
      }
      triggerFileDownload(buildTemplateExportFileName(document.metadata.name), serialized)
      setLibraryStatus(`Exported "${document.metadata.name}" to .tmpl.json.`)
    } catch (error) {
      const message = toErrorMessage(error, 'Failed to export template file.')
      setSaveState('error')
      setSaveMessage(message)
    }
  }, [document])

  const onExportOutputFiles = useCallback(
    async (input: ExportDialogSubmitInput) => {
      setExportBusy(true)
      setExportError(null)
      setExportStatus(null)
      setExportRendering(true)

      try {
        await waitForNextPaint()
        await waitForNextPaint()

        const stage = stageRef.current
        if (!stage) {
          throw new Error('Canvas is not ready for export yet.')
        }

        const settings: ExportSettings = {
          fileName: input.fileName,
          formats: input.formats,
          canvas,
          scale: input.scale,
          pdfPagePreset: input.pdfPagePreset,
          pdfFit: input.pdfFit,
        }

        const pngBlob = await createPngExportBlob(stage, settings.scale)
        const pngBytes = new Uint8Array(await pngBlob.arrayBuffer())

        if (settings.formats.includes('png')) {
          triggerBlobDownload(buildExportFileName(settings.fileName, 'png'), pngBlob)
          await waitForNextPaint()
        }

        if (settings.formats.includes('pdf')) {
          const pdfBytes = await createPdfExport(settings, pngBytes)
          const pdfBlob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' })
          triggerBlobDownload(buildExportFileName(settings.fileName, 'pdf'), pdfBlob)
        }

        setExportStatus(
          `Exported ${settings.formats.map((format) => format.toUpperCase()).join(' + ')}.`,
        )
      } catch (error) {
        setExportError(toErrorMessage(error, 'Failed to export output files.'))
      } finally {
        setExportRendering(false)
        setExportBusy(false)
      }
    },
    [canvas],
  )

  const onImportTemplateFile = useCallback(
    async (file: File) => {
      setLibraryBusy(true)
      setLibraryError(null)
      try {
        const imported = await readTemplateFile(file)
        if (!confirmDiscardUnsaved()) {
          return
        }

        const importedDocument = cloneDocument(imported)
        const now = new Date().toISOString()
        importedDocument.metadata.id = createRecordId('template')
        importedDocument.metadata.name = normalizeProjectName(importedDocument.metadata.name)
        importedDocument.metadata.createdAt = now
        importedDocument.metadata.updatedAt = now

        replaceDocument(importedDocument)
        setLastSavedSnapshot(null)
        setSaveState('idle')
        setSaveMessage('Imported template loaded (unsaved).')
        setLibraryStatus(
          'Imported template loaded into editor. Save to add it to your local template library.',
        )
        setLibraryOpen(false)

        if (hasImageNodes(importedDocument)) {
          window.alert(
            'Imported template includes image nodes. .tmpl.json files are document-only, so missing images may appear until re-uploaded.',
          )
        }
      } catch (error) {
        setLibraryError(toErrorMessage(error, 'Failed to import template file.'))
      } finally {
        setLibraryBusy(false)
      }
    },
    [confirmDiscardUnsaved, replaceDocument],
  )

  return (
    <div className="app-shell" data-testid="app-shell">
      <EditorToolbar
        projectName={projectName}
        isDirty={isDirty}
        saveState={saveState}
        saveMessage={saveMessage}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        canDeleteSelection={selectedNodeIds.length > 0}
        previewGrayscale={previewGrayscale}
        nextExportFileName={nextExportFileName}
        onNewProject={onNewProject}
        onOpenLibrary={onOpenLibrary}
        onSaveProject={() => {
          void onSaveProject()
        }}
        onOpenExportDialog={onOpenExportDialog}
        onExportTemplateFile={onExportTemplateFile}
        onDeleteSelection={deleteSelection}
        onUndo={undo}
        onRedo={redo}
        onTogglePreview={togglePreview}
      />
      <div className="workspace-grid">
        <aside className="workspace-pane workspace-pane-left">
          <InsertPanel
            selectedNodes={selectedNodes}
            linePatternActive={linePatternActive}
            onSetLinePatternActive={setLinePatternActive}
            onInsertText={insertTextNode}
            onInsertShape={insertShapeNode}
            onUploadImage={onUploadImage}
            onFillLinesBetweenSelection={fillLinesBetweenSelection}
            onDistributeSelectedLines={distributeSelectedLines}
          />
        </aside>
        <main className="workspace-canvas">
          <CanvasViewport
            canvas={canvas}
            previewGrayscale={previewGrayscale}
            linePatternActive={linePatternActive}
            exportRendering={exportRendering}
            onStageReady={onStageReady}
          />
        </main>
        <aside className="workspace-pane workspace-pane-right">
          <InspectorPanel
            projectName={projectName}
            canvas={canvas}
            backgroundColor={backgroundColor}
            canvasCornerStyle={canvasCornerStyle}
            previewGrayscale={previewGrayscale}
            readabilityWarnings={readabilityWarnings}
            selectedNodes={selectedNodes}
            selectedCount={selectedNodeIds.length}
            selectionBounds={selectionBounds}
            onTransformNode={onTransformNodeFromInspector}
            onSetCanvasSize={setCanvasSize}
            onSetCanvasUnit={setCanvasUnit}
            onSetCanvasDpi={setCanvasDpi}
            onApplyCanvasPreset={applyCanvasPreset}
            onSetBackgroundColor={setBackgroundColor}
            onSetCanvasCornerStyle={setCanvasCornerStyle}
            onUpdateTextNode={updateTextNode}
            onUpdateShapeNode={updateShapeNode}
            onUpdateImageNode={updateImageNode}
          />
          <LayersPanel
            nodes={nodes}
            selectedNodeIds={selectedNodeIds}
            onSelectOnlyNode={selectOnlyNode}
            onDeleteNode={deleteNodeById}
          />
        </aside>
      </div>
      {libraryOpen ? (
        <TemplateLibraryDialog
          projects={libraryItems}
          loading={libraryLoading}
          busy={libraryBusy}
          errorMessage={libraryError}
          statusMessage={libraryStatus}
          onClose={onCloseLibrary}
          onRefresh={() => {
            void refreshLibraryProjects()
          }}
          onCreateNew={onNewProject}
          onOpenProject={(targetProjectId) => {
            void onOpenProjectFromLibrary(targetProjectId)
          }}
          onDuplicateProject={(targetProjectId) => {
            void onDuplicateProjectFromLibrary(targetProjectId)
          }}
          onRenameProject={(targetProjectId) => {
            void onRenameProjectFromLibrary(targetProjectId)
          }}
          onDeleteProject={(targetProjectId) => {
            void onDeleteProjectFromLibrary(targetProjectId)
          }}
          onExportCurrentTemplate={onExportTemplateFile}
          onImportTemplate={onImportTemplateFile}
        />
      ) : null}
      {exportDialogOpen ? (
        <ExportSettingsDialog
          defaultFileName={defaultExportSettings.fileName}
          canvas={canvas}
          busy={exportBusy}
          errorMessage={exportError}
          statusMessage={exportStatus}
          onClose={onCloseExportDialog}
          onSubmit={onExportOutputFiles}
        />
      ) : null}
    </div>
  )
}
