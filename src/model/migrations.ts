import type { LegacyProjectDocumentV0, ProjectDocumentV1 } from './document'
import { validateProjectDocumentV0, validateProjectDocumentV1 } from './schema'

type MigrationErrorCode = 'INVALID_JSON' | 'INVALID_DOCUMENT' | 'UNSUPPORTED_SCHEMA_VERSION'

export class DocumentMigrationError extends Error {
  readonly code: MigrationErrorCode

  constructor(code: MigrationErrorCode, message: string) {
    super(message)
    this.name = 'DocumentMigrationError'
    this.code = code
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  return value as Record<string, unknown>
}

function migrateV0ToV1(document: LegacyProjectDocumentV0): ProjectDocumentV1 {
  return {
    schemaVersion: 1,
    metadata: {
      ...document.metadata,
    },
    canvas: {
      ...document.canvas,
    },
    background: {
      color: '#ffffff',
      cornerStyle: 'square',
    },
    nodes: [],
  }
}

export function migrateProjectDocument(input: unknown): ProjectDocumentV1 {
  const rawDocument = asRecord(input)
  if (!rawDocument) {
    throw new DocumentMigrationError(
      'INVALID_DOCUMENT',
      'Template document must be an object with a schemaVersion field.',
    )
  }

  const schemaVersion = rawDocument.schemaVersion
  if (schemaVersion === 1) {
    try {
      return validateProjectDocumentV1(rawDocument)
    } catch (error) {
      throw new DocumentMigrationError(
        'INVALID_DOCUMENT',
        `Template document failed v1 validation: ${String(error)}`,
      )
    }
  }

  if (schemaVersion === 0) {
    try {
      const legacyDocument = validateProjectDocumentV0(rawDocument)
      return migrateV0ToV1(legacyDocument)
    } catch (error) {
      throw new DocumentMigrationError(
        'INVALID_DOCUMENT',
        `Template document failed v0 validation: ${String(error)}`,
      )
    }
  }

  throw new DocumentMigrationError(
    'UNSUPPORTED_SCHEMA_VERSION',
    `Unsupported schemaVersion: ${String(schemaVersion)}`,
  )
}

export function loadDocument(input: unknown): ProjectDocumentV1 {
  return migrateProjectDocument(input)
}

export function loadDocumentFromJson(raw: string): ProjectDocumentV1 {
  try {
    const parsed = JSON.parse(raw) as unknown
    return loadDocument(parsed)
  } catch (error) {
    if (error instanceof DocumentMigrationError) {
      throw error
    }

    throw new DocumentMigrationError('INVALID_JSON', `Invalid JSON: ${String(error)}`)
  }
}
