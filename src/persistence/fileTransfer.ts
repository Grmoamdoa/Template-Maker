import { loadDocument, loadDocumentFromJson, type ProjectDocumentV1 } from '../model'

export function serializeProjectDocument(document: ProjectDocumentV1): string {
  const validatedDocument = loadDocument(document)
  return JSON.stringify(validatedDocument, null, 2)
}

export function parseTemplateDocument(raw: string): ProjectDocumentV1 {
  return loadDocumentFromJson(raw)
}

export async function readTemplateFile(file: File): Promise<ProjectDocumentV1> {
  const raw = await file.text()
  return parseTemplateDocument(raw)
}
