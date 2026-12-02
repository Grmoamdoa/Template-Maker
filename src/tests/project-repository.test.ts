import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultProjectDocument } from '../model'

interface MockAssetCursor {
  value: { id: string; projectId: string }
  delete: () => Promise<void>
  continue: () => Promise<MockAssetCursor | null>
}

interface MockDb {
  getAllFromIndex: (storeName: string, indexName: string) => Promise<Array<Record<string, unknown>>>
  put: (storeName: string, value: Record<string, unknown>) => Promise<void>
  transaction: (
    storeNames: string[],
    mode: string,
  ) => {
    objectStore: (storeName: string) => {
      delete: (id: string) => Promise<void>
      index: (indexName: string) => {
        openCursor: (projectId: string) => Promise<MockAssetCursor | null>
      }
    }
    done: Promise<void>
  }
}

const { projectRecords, assetRecords, mockDb } = vi.hoisted(() => {
  const projects = new Map<string, Record<string, unknown>>()
  const assets = new Map<string, { id: string; projectId: string }>()

  function createAssetCursor(projectId: string, index: number): MockAssetCursor | null {
    const ids = [...assets.values()]
      .filter((asset) => asset.projectId === projectId)
      .map((asset) => asset.id)

    if (index >= ids.length) {
      return null
    }

    const id = ids[index]
    if (!id) {
      return null
    }

    return {
      value: assets.get(id) ?? { id, projectId },
      delete: async () => {
        assets.delete(id)
      },
      continue: async () => {
        return createAssetCursor(projectId, index + 1)
      },
    }
  }

  const db: MockDb = {
    getAllFromIndex: async (storeName) => {
      if (storeName === 'projects') {
        return [...projects.values()]
      }
      return [...assets.values()]
    },
    put: async (storeName, value) => {
      if (storeName === 'projects') {
        const id = String(value.id)
        projects.set(id, value)
      }
    },
    transaction: () => ({
      objectStore: (storeName) => ({
        delete: async (id) => {
          if (storeName === 'projects') {
            projects.delete(id)
          }
        },
        index: () => ({
          openCursor: async (projectId: string) => createAssetCursor(projectId, 0),
        }),
      }),
      done: Promise.resolve(),
    }),
  }

  return {
    projectRecords: projects,
    assetRecords: assets,
    mockDb: db,
  }
})

vi.mock('../persistence/db', () => ({
  ASSETS_STORE: 'assets',
  ASSET_PROJECT_INDEX: 'by-project-id',
  PROJECTS_STORE: 'projects',
  PROJECT_UPDATED_AT_INDEX: 'by-updated-at',
  getDb: async () => mockDb,
}))

import { deleteProject, listProjects, saveProject } from '../persistence'

describe('project repository', () => {
  beforeEach(() => {
    projectRecords.clear()
    assetRecords.clear()
  })

  it('lists projects by updatedAt descending', async () => {
    const older = createDefaultProjectDocument('Older')
    older.metadata.id = 'project-older'
    const newer = createDefaultProjectDocument('Newer')
    newer.metadata.id = 'project-newer'

    projectRecords.set('project-older', {
      id: 'project-older',
      document: older,
      updatedAt: '2026-02-16T00:00:00.000Z',
    })
    projectRecords.set('project-newer', {
      id: 'project-newer',
      document: newer,
      updatedAt: '2026-02-17T00:00:00.000Z',
    })

    const projects = await listProjects()

    expect(projects.map((project) => project.id)).toEqual(['project-newer', 'project-older'])
  })

  it('saves project records using project id as key', async () => {
    const document = createDefaultProjectDocument('Saved project')
    document.metadata.id = 'saved-project'

    await saveProject(document)

    expect(projectRecords.has('saved-project')).toBe(true)
  })

  it('deletes project and related assets', async () => {
    const document = createDefaultProjectDocument('To delete')
    document.metadata.id = 'project-1'
    projectRecords.set('project-1', {
      id: 'project-1',
      document,
      updatedAt: '2026-02-17T00:00:00.000Z',
    })
    assetRecords.set('asset-a', { id: 'asset-a', projectId: 'project-1' })
    assetRecords.set('asset-b', { id: 'asset-b', projectId: 'project-2' })

    await deleteProject('project-1')

    expect(projectRecords.has('project-1')).toBe(false)
    expect(assetRecords.has('asset-a')).toBe(false)
    expect(assetRecords.has('asset-b')).toBe(true)
  })
})
