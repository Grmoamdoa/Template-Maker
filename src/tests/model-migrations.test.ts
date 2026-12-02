import { describe, expect, it } from 'vitest'
import type { LegacyProjectDocumentV0, ProjectDocumentV1 } from '../model'
import { DocumentMigrationError, createDefaultProjectDocument } from '../model'
import { parseTemplateDocument, serializeProjectDocument } from '../persistence'

function buildSampleDocumentV1(): ProjectDocumentV1 {
  const document = createDefaultProjectDocument('Sample Project')
  document.nodes.push({
    id: 'node-text-1',
    type: 'text',
    x: 48,
    y: 32,
    width: 420,
    height: 90,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    layer: 1,
    text: 'Hello Template Maker',
    fontFamily: 'IBM Plex Sans',
    fontSize: 32,
    fontWeight: 500,
    lineHeight: 1.25,
    align: 'left',
    color: '#1a2b3c',
  })

  return document
}

describe('document schema + migration pipeline', () => {
  it('accepts a valid v1 document', () => {
    const source = buildSampleDocumentV1()
    const raw = JSON.stringify(source)

    const parsed = parseTemplateDocument(raw)

    expect(parsed).toEqual(source)
  })

  it('migrates legacy v0 document into v1', () => {
    const legacyDocument: LegacyProjectDocumentV0 = {
      schemaVersion: 0,
      metadata: {
        id: 'legacy-1',
        name: 'Legacy Template',
        createdAt: '2026-02-17T00:00:00.000Z',
        updatedAt: '2026-02-17T00:00:00.000Z',
      },
      canvas: {
        width: 800,
        height: 600,
        unit: 'px',
        dpi: 300,
      },
    }

    const migrated = parseTemplateDocument(JSON.stringify(legacyDocument))

    expect(migrated.schemaVersion).toBe(1)
    expect(migrated.metadata).toEqual(legacyDocument.metadata)
    expect(migrated.canvas).toEqual(legacyDocument.canvas)
    expect(migrated.background.color).toBe('#ffffff')
    expect(migrated.nodes).toEqual([])
  })

  it('throws INVALID_JSON on malformed JSON input', () => {
    try {
      parseTemplateDocument('{ malformed json')
      throw new Error('Expected parseTemplateDocument to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentMigrationError)
      expect((error as DocumentMigrationError).code).toBe('INVALID_JSON')
    }
  })

  it('throws INVALID_DOCUMENT when v1 shape is invalid', () => {
    const invalidDocument = buildSampleDocumentV1()
    invalidDocument.background.color = '#fff'

    try {
      parseTemplateDocument(JSON.stringify(invalidDocument))
      throw new Error('Expected parseTemplateDocument to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentMigrationError)
      expect((error as DocumentMigrationError).code).toBe('INVALID_DOCUMENT')
    }
  })

  it('throws UNSUPPORTED_SCHEMA_VERSION for unknown versions', () => {
    const unsupported = {
      schemaVersion: 99,
      metadata: {
        id: 'unsupported',
        name: 'Unsupported',
        createdAt: '2026-02-17T00:00:00.000Z',
        updatedAt: '2026-02-17T00:00:00.000Z',
      },
      canvas: {
        width: 1200,
        height: 675,
        unit: 'px',
        dpi: 300,
      },
    }

    try {
      parseTemplateDocument(JSON.stringify(unsupported))
      throw new Error('Expected parseTemplateDocument to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentMigrationError)
      expect((error as DocumentMigrationError).code).toBe('UNSUPPORTED_SCHEMA_VERSION')
    }
  })

  it('preserves deterministic serialize/deserialize round-trip', () => {
    const source = buildSampleDocumentV1()

    const firstSerialized = serializeProjectDocument(source)
    const parsed = parseTemplateDocument(firstSerialized)
    const secondSerialized = serializeProjectDocument(parsed)

    expect(secondSerialized).toBe(firstSerialized)
  })
})
