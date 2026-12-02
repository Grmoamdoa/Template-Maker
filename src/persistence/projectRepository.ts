import { loadDocument, type ProjectDocumentV1 } from '../model'
import {
  ASSET_PROJECT_INDEX,
  ASSETS_STORE,
  getDb,
  PROJECTS_STORE,
  PROJECT_UPDATED_AT_INDEX,
} from './db'

export interface StoredProjectRecord {
  id: string
  document: ProjectDocumentV1
  updatedAt: string
}

export async function listProjects(): Promise<StoredProjectRecord[]> {
  const db = await getDb()
  const projects = await db.getAllFromIndex(PROJECTS_STORE, PROJECT_UPDATED_AT_INDEX)
  const normalizedProjects = projects.map((record) => {
    try {
      return {
        id: record.id,
        document: loadDocument(record.document),
        updatedAt: record.updatedAt,
      }
    } catch (error) {
      throw new Error(`Failed to load stored project "${record.id}": ${String(error)}`)
    }
  })

  return normalizedProjects.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
}

export async function saveProject(document: ProjectDocumentV1): Promise<void> {
  const db = await getDb()
  const normalizedDocument = loadDocument(document)
  const record: StoredProjectRecord = {
    id: normalizedDocument.metadata.id,
    document: normalizedDocument,
    updatedAt: new Date().toISOString(),
  }

  await db.put(PROJECTS_STORE, record)
}

export async function deleteProject(projectId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction([PROJECTS_STORE, ASSETS_STORE], 'readwrite')
  await tx.objectStore(PROJECTS_STORE).delete(projectId)

  const assetIndex = tx.objectStore(ASSETS_STORE).index(ASSET_PROJECT_INDEX)
  let cursor = await assetIndex.openCursor(projectId)
  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }

  await tx.done
}
