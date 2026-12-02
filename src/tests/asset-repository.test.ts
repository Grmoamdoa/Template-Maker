import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoredImageAsset } from '../persistence'

interface MockCursor {
  value: StoredImageAsset
  delete: () => Promise<void>
  continue: () => Promise<MockCursor | null>
}

interface MockDb {
  getAllFromIndex: (
    storeName: string,
    indexName: string,
    key: string,
  ) => Promise<StoredImageAsset[]>
  put: (storeName: string, value: StoredImageAsset) => Promise<void>
  get: (storeName: string, key: string) => Promise<StoredImageAsset | undefined>
  delete: (storeName: string, key: string) => Promise<void>
  transaction: (
    storeName: string,
    mode: string,
  ) => {
    store: {
      index: (indexName: string) => {
        openCursor: (projectId: string) => Promise<MockCursor | null>
      }
    }
    done: Promise<void>
  }
}

const { assetRecords, mockDb } = vi.hoisted(() => {
  const records = new Map<string, StoredImageAsset>()

  function getProjectRecords(projectId: string): StoredImageAsset[] {
    return [...records.values()].filter((record) => record.projectId === projectId)
  }

  function createCursor(ids: string[], index: number): MockCursor | null {
    if (index >= ids.length) {
      return null
    }

    const id = ids[index]
    const record = records.get(id)
    if (!record) {
      return createCursor(ids, index + 1)
    }

    return {
      value: record,
      delete: async () => {
        records.delete(id)
      },
      continue: async () => {
        return createCursor(ids, index + 1)
      },
    }
  }

  const db: MockDb = {
    getAllFromIndex: async (storeName, indexName, key) => {
      void storeName
      void indexName
      return getProjectRecords(key)
    },
    put: async (storeName, value) => {
      void storeName
      records.set(value.id, value)
    },
    get: async (storeName, key) => {
      void storeName
      return records.get(key)
    },
    delete: async (storeName, key) => {
      void storeName
      records.delete(key)
    },
    transaction: (storeName, mode) => {
      void storeName
      void mode
      return {
        store: {
          index: (indexName) => ({
            openCursor: async (projectId: string) => {
              void indexName
              const ids = getProjectRecords(projectId).map((record) => record.id)
              return createCursor(ids, 0)
            },
          }),
        },
        done: Promise.resolve(),
      }
    },
  }

  return {
    assetRecords: records,
    mockDb: db,
  }
})

vi.mock('../persistence/db', () => ({
  ASSETS_STORE: 'assets',
  ASSET_PROJECT_INDEX: 'by-project-id',
  getDb: async () => mockDb,
}))

import {
  cloneImageAssetsForProject,
  deleteUnreferencedAssetsForProject,
  getImageAsset,
  imageAssetLimits,
  listImageAssetsForProject,
  saveImageAsset,
} from '../persistence'

const ONE_PIXEL_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+8xkAAAAASUVORK5CYII='

function decodeBase64(base64: string): Uint8Array {
  const binary = globalThis.atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return bytes
}

function createMockFile(type: string, bytes: Uint8Array, name = 'sample-image'): File {
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer

  return {
    name,
    type,
    size: bytes.byteLength,
    arrayBuffer: async () => buffer,
  } as File
}

function createPngFile(name = 'sample.png'): File {
  const bytes = decodeBase64(ONE_PIXEL_PNG_BASE64)
  return createMockFile('image/png', bytes, name)
}

function createSizedPngFile(sizeBytes: number): File {
  const bytes = new Uint8Array(sizeBytes)
  bytes.set(decodeBase64(ONE_PIXEL_PNG_BASE64).subarray(0, Math.min(sizeBytes, 16)), 0)
  return createMockFile('image/png', bytes, 'oversized.png')
}

describe('asset repository', () => {
  beforeEach(() => {
    assetRecords.clear()
  })

  it('rejects unsupported mime types', async () => {
    const file = createMockFile('image/gif', new Uint8Array([0x01, 0x02]), 'sample.gif')

    await expect(
      saveImageAsset({
        projectId: 'project-1',
        file,
      }),
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED_MIME_TYPE',
    })
  })

  it('rejects files larger than max per-file limit', async () => {
    const file = createSizedPngFile(imageAssetLimits.maxFileBytes + 1)

    await expect(
      saveImageAsset({
        projectId: 'project-1',
        file,
      }),
    ).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    })
  })

  it('rejects uploads that exceed per-project quota', async () => {
    assetRecords.set('existing-asset', {
      id: 'existing-asset',
      projectId: 'project-1',
      blob: createPngFile(),
      mimeType: 'image/png',
      width: 1,
      height: 1,
      sizeBytes: imageAssetLimits.maxProjectBytes,
      createdAt: '2026-02-17T00:00:00.000Z',
      updatedAt: '2026-02-17T00:00:00.000Z',
    })

    await expect(
      saveImageAsset({
        projectId: 'project-1',
        file: createPngFile(),
      }),
    ).rejects.toMatchObject({
      code: 'PROJECT_QUOTA_EXCEEDED',
    })
  })

  it('stores valid assets and reads dimensions from file bytes', async () => {
    const saved = await saveImageAsset({
      projectId: 'project-1',
      file: createPngFile(),
    })

    expect(saved.width).toBe(1)
    expect(saved.height).toBe(1)
    expect(saved.mimeType).toBe('image/png')

    const loaded = await getImageAsset(saved.id)
    expect(loaded?.id).toBe(saved.id)
  })

  it('deletes unreferenced assets for a project only', async () => {
    assetRecords.set('asset-a', {
      id: 'asset-a',
      projectId: 'project-1',
      blob: createPngFile('a.png'),
      mimeType: 'image/png',
      width: 1,
      height: 1,
      sizeBytes: 100,
      createdAt: '2026-02-17T00:00:00.000Z',
      updatedAt: '2026-02-17T00:00:00.000Z',
    })
    assetRecords.set('asset-b', {
      id: 'asset-b',
      projectId: 'project-1',
      blob: createPngFile('b.png'),
      mimeType: 'image/png',
      width: 1,
      height: 1,
      sizeBytes: 100,
      createdAt: '2026-02-17T00:00:00.000Z',
      updatedAt: '2026-02-17T00:00:00.000Z',
    })
    assetRecords.set('asset-c', {
      id: 'asset-c',
      projectId: 'project-2',
      blob: createPngFile('c.png'),
      mimeType: 'image/png',
      width: 1,
      height: 1,
      sizeBytes: 100,
      createdAt: '2026-02-17T00:00:00.000Z',
      updatedAt: '2026-02-17T00:00:00.000Z',
    })

    await deleteUnreferencedAssetsForProject('project-1', ['asset-b'])

    expect(assetRecords.has('asset-a')).toBe(false)
    expect(assetRecords.has('asset-b')).toBe(true)
    expect(assetRecords.has('asset-c')).toBe(true)
  })

  it('clones project assets with remapped ids for target project', async () => {
    assetRecords.set('asset-source', {
      id: 'asset-source',
      projectId: 'project-source',
      blob: createPngFile('source.png'),
      mimeType: 'image/png',
      width: 1,
      height: 1,
      sizeBytes: 100,
      createdAt: '2026-02-17T00:00:00.000Z',
      updatedAt: '2026-02-17T00:00:00.000Z',
    })

    const map = await cloneImageAssetsForProject('project-source', 'project-target')

    expect(map['asset-source']).toBeDefined()
    const targetAssets = await listImageAssetsForProject('project-target')
    expect(targetAssets).toHaveLength(1)
    expect(targetAssets[0]?.id).toBe(map['asset-source'])
    expect(targetAssets[0]?.projectId).toBe('project-target')
    expect(targetAssets[0]?.mimeType).toBe('image/png')
  })
})
