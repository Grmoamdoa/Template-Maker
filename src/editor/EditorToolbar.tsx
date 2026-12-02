interface EditorToolbarProps {
  projectName: string
  isDirty: boolean
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  saveMessage: string | null
  canUndo: boolean
  canRedo: boolean
  canDeleteSelection: boolean
  previewGrayscale: boolean
  nextExportFileName: string
  onNewProject: () => void
  onOpenLibrary: () => void
  onSaveProject: () => void
  onOpenExportDialog: () => void
  onExportTemplateFile: () => void
  onDeleteSelection: () => void
  onUndo: () => void
  onRedo: () => void
  onTogglePreview: () => void
}

export function EditorToolbar({
  projectName,
  isDirty,
  saveState,
  saveMessage,
  canUndo,
  canRedo,
  canDeleteSelection,
  previewGrayscale,
  nextExportFileName,
  onNewProject,
  onOpenLibrary,
  onSaveProject,
  onOpenExportDialog,
  onExportTemplateFile,
  onDeleteSelection,
  onUndo,
  onRedo,
  onTogglePreview,
}: EditorToolbarProps) {
  return (
    <header className="toolbar">
      <div>
        <h1 className="toolbar-title">Template Builder</h1>
        <p className="toolbar-subtitle">
          {projectName}
          {isDirty ? (
            <span className="toolbar-dirty-indicator" data-testid="toolbar-dirty-indicator">
              {' '}
              (Unsaved)
            </span>
          ) : null}
        </p>
      </div>
      <div className="toolbar-buttons">
        <button
          className="toolbar-button"
          type="button"
          onClick={onNewProject}
          data-testid="toolbar-new-project"
        >
          New
        </button>
        <button
          className="toolbar-button"
          type="button"
          onClick={onOpenLibrary}
          data-testid="toolbar-open-library"
        >
          Open
        </button>
        <button
          className="toolbar-button"
          type="button"
          onClick={onSaveProject}
          disabled={saveState === 'saving'}
          data-testid="toolbar-save-project"
        >
          {saveState === 'saving' ? 'Saving...' : 'Save'}
        </button>
        <button
          className="toolbar-button"
          type="button"
          onClick={onOpenExportDialog}
          data-testid="toolbar-open-export-dialog"
        >
          Export...
        </button>
        <button
          className="toolbar-button"
          type="button"
          onClick={onExportTemplateFile}
          data-testid="toolbar-export-template"
        >
          Export .tmpl
        </button>
        <button
          className="toolbar-button"
          type="button"
          disabled={!canDeleteSelection}
          onClick={onDeleteSelection}
          data-testid="toolbar-delete-selection"
        >
          Delete
        </button>
        <button className="toolbar-button" type="button" disabled={!canUndo} onClick={onUndo}>
          Undo
        </button>
        <button className="toolbar-button" type="button" disabled={!canRedo} onClick={onRedo}>
          Redo
        </button>
        <button className="toolbar-button" type="button" onClick={onTogglePreview}>
          {previewGrayscale ? 'Color Preview' : 'Grayscale Preview'}
        </button>
      </div>
      <div className="toolbar-meta">
        <strong>Next export file</strong>
        {nextExportFileName}
        {saveMessage ? (
          <span
            className={`toolbar-save-state toolbar-save-state-${saveState}`}
            data-testid="toolbar-save-state"
          >
            {saveMessage}
          </span>
        ) : null}
      </div>
    </header>
  )
}
