import { useMemo, useRef, type ChangeEvent } from 'react'

export interface TemplateLibraryListItem {
  id: string
  name: string
  updatedAt: string
  isCurrent: boolean
}

interface TemplateLibraryDialogProps {
  projects: TemplateLibraryListItem[]
  loading: boolean
  busy: boolean
  errorMessage: string | null
  statusMessage: string | null
  onClose: () => void
  onRefresh: () => void
  onCreateNew: () => void
  onOpenProject: (projectId: string) => void
  onDuplicateProject: (projectId: string) => void
  onRenameProject: (projectId: string) => void
  onDeleteProject: (projectId: string) => void
  onExportCurrentTemplate: () => void
  onImportTemplate: (file: File) => Promise<void>
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function TemplateLibraryDialog({
  projects,
  loading,
  busy,
  errorMessage,
  statusMessage,
  onClose,
  onRefresh,
  onCreateNew,
  onOpenProject,
  onDuplicateProject,
  onRenameProject,
  onDeleteProject,
  onExportCurrentTemplate,
  onImportTemplate,
}: TemplateLibraryDialogProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const hasProjects = projects.length > 0
  const orderedProjects = useMemo(() => {
    return [...projects].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  }, [projects])

  const onImportChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }

    await onImportTemplate(file)
  }

  return (
    <div className="dialog-overlay" role="presentation">
      <section
        className="dialog-panel template-library-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Template Library"
        data-testid="template-library-dialog"
      >
        <header className="dialog-header">
          <div>
            <h2>Template Library</h2>
            <p>Manage local templates saved in this browser.</p>
          </div>
          <button
            type="button"
            className="toolbar-button"
            onClick={onClose}
            data-testid="template-library-close"
          >
            Close
          </button>
        </header>

        <div className="template-library-actions">
          <button
            type="button"
            className="toolbar-button"
            onClick={onCreateNew}
            disabled={busy}
            data-testid="template-library-create-new"
          >
            Create New
          </button>
          <button
            type="button"
            className="toolbar-button"
            onClick={onExportCurrentTemplate}
            disabled={busy}
            data-testid="template-library-export-current"
          >
            Export .tmpl.json
          </button>
          <button
            type="button"
            className="toolbar-button"
            onClick={() => {
              importInputRef.current?.click()
            }}
            disabled={busy}
            data-testid="template-library-import-button"
          >
            Import .tmpl.json
          </button>
          <button
            type="button"
            className="toolbar-button"
            onClick={onRefresh}
            disabled={busy || loading}
            data-testid="template-library-refresh"
          >
            Refresh
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.tmpl.json,application/json"
            className="template-library-import-input"
            onChange={(event) => {
              void onImportChange(event)
            }}
            data-testid="template-library-import-input"
          />
        </div>

        {statusMessage ? (
          <p className="template-library-status" data-testid="template-library-status">
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p className="template-library-error" role="alert" data-testid="template-library-error">
            {errorMessage}
          </p>
        ) : null}

        <div className="template-library-body">
          {loading ? (
            <p data-testid="template-library-loading">Loading templates...</p>
          ) : hasProjects ? (
            <ul className="template-library-list" data-testid="template-library-list">
              {orderedProjects.map((project) => (
                <li className="template-library-row" key={project.id}>
                  <div className="template-library-row-main">
                    <strong>{project.name}</strong>
                    <span>{formatTimestamp(project.updatedAt)}</span>
                    {project.isCurrent ? (
                      <span className="template-library-current-badge">Current</span>
                    ) : null}
                  </div>
                  <div className="template-library-row-actions">
                    <button
                      type="button"
                      className="toolbar-button"
                      onClick={() => {
                        onOpenProject(project.id)
                      }}
                      disabled={busy}
                      data-testid={`template-library-open-${project.id}`}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      className="toolbar-button"
                      onClick={() => {
                        onDuplicateProject(project.id)
                      }}
                      disabled={busy}
                      data-testid={`template-library-duplicate-${project.id}`}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className="toolbar-button"
                      onClick={() => {
                        onRenameProject(project.id)
                      }}
                      disabled={busy}
                      data-testid={`template-library-rename-${project.id}`}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="toolbar-button"
                      onClick={() => {
                        onDeleteProject(project.id)
                      }}
                      disabled={busy}
                      data-testid={`template-library-delete-${project.id}`}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p data-testid="template-library-empty">No saved templates yet.</p>
          )}
        </div>
      </section>
    </div>
  )
}
