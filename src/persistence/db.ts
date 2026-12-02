import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

export const DATABASE_NAME = 'template-builder'
export const DATABASE_VERSION = 2

export const PROJECTS_STORE = 'projects'
export const PROJECT_UPDATED_AT_INDEX = 'by-updated-at'

export const ASSETS_STORE = 'assets'
export const ASSET_PROJECT_INDEX = 'by-project-id'
export const ASSET_UPDATED_AT_INDEX = 'by-updated-at'

export interface TemplateBuilderDB extends DBSchema {
  projects: {
    key: string
    value: {
      id: string
      document: unknown
      updatedAt: string
    }
    indexes: {
      'by-updated-at': string
    }
  }
  assets: {
    key: string
    value: {
      id: string
      projectId: string
      blob: Blob
      mimeType: string
      width: number
      height: number
      sizeBytes: number
      createdAt: string
      updatedAt: string
    }
    indexes: {
      'by-project-id': string
      'by-updated-at': string
    }
  }
}

let dbPromise: Promise<IDBPDatabase<TemplateBuilderDB>> | null = null

export function getDb(): Promise<IDBPDatabase<TemplateBuilderDB>> {
  if (!dbPromise) {
    dbPromise = openDB<TemplateBuilderDB>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (!transaction) {
          return
        }

        if (oldVersion < 1) {
          const projectStore = db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' })
          projectStore.createIndex(PROJECT_UPDATED_AT_INDEX, 'updatedAt')
        } else if (db.objectStoreNames.contains(PROJECTS_STORE)) {
          const projectStore = transaction.objectStore(PROJECTS_STORE)
          if (!projectStore.indexNames.contains(PROJECT_UPDATED_AT_INDEX)) {
            projectStore.createIndex(PROJECT_UPDATED_AT_INDEX, 'updatedAt')
          }
        }

        if (oldVersion < 2) {
          const assetStore = db.createObjectStore(ASSETS_STORE, { keyPath: 'id' })
          assetStore.createIndex(ASSET_PROJECT_INDEX, 'projectId')
          assetStore.createIndex(ASSET_UPDATED_AT_INDEX, 'updatedAt')
        } else if (db.objectStoreNames.contains(ASSETS_STORE)) {
          const assetStore = transaction.objectStore(ASSETS_STORE)
          if (!assetStore.indexNames.contains(ASSET_PROJECT_INDEX)) {
            assetStore.createIndex(ASSET_PROJECT_INDEX, 'projectId')
          }
          if (!assetStore.indexNames.contains(ASSET_UPDATED_AT_INDEX)) {
            assetStore.createIndex(ASSET_UPDATED_AT_INDEX, 'updatedAt')
          }
        }
      },
    })
  }

  return dbPromise
}
