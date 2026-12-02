import { getDb, ASSETS_STORE, ASSET_PROJECT_INDEX } from './db'

const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024
const MAX_PROJECT_ASSET_BYTES = 100 * 1024 * 1024
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

type AssetErrorCode =
  | 'UNSUPPORTED_MIME_TYPE'
  | 'FILE_TOO_LARGE'
  | 'PROJECT_QUOTA_EXCEEDED'
  | 'INVALID_IMAGE_CONTENT'

export class AssetRepositoryError extends Error {
  readonly code: AssetErrorCode

  constructor(code: AssetErrorCode, message: string) {
    super(message)
    this.name = 'AssetRepositoryError'
    this.code = code
  }
}

export interface StoredImageAsset {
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

interface SaveImageAssetInput {
  projectId: string
  file: File
}

interface ImageDimensions {
  width: number
  height: number
}

function createAssetId(): string {
  const randomId = globalThis.crypto?.randomUUID()
  if (randomId) {
    return randomId
  }

  return `asset-${Date.now()}`
}

function assertAllowedMimeType(mimeType: string): void {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new AssetRepositoryError(
      'UNSUPPORTED_MIME_TYPE',
      'Image type is not supported. Use PNG, JPEG, or WEBP.',
    )
  }
}

function assertFileSize(sizeBytes: number): void {
  if (sizeBytes > MAX_IMAGE_FILE_BYTES) {
    throw new AssetRepositoryError(
      'FILE_TOO_LARGE',
      `Image exceeds ${Math.round(MAX_IMAGE_FILE_BYTES / 1024 / 1024)}MB limit.`,
    )
  }
}

function readUint24(view: DataView, offset: number): number {
  return (
    (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2)
  )
}

function parsePngDimensions(view: DataView): ImageDimensions | null {
  if (view.byteLength < 24) {
    return null
  }

  const signature =
    view.getUint8(0) === 0x89 &&
    view.getUint8(1) === 0x50 &&
    view.getUint8(2) === 0x4e &&
    view.getUint8(3) === 0x47
  if (!signature) {
    return null
  }

  const width = view.getUint32(16)
  const height = view.getUint32(20)
  if (width < 1 || height < 1) {
    return null
  }

  return { width, height }
}

function parseJpegDimensions(view: DataView): ImageDimensions | null {
  if (view.byteLength < 4 || view.getUint8(0) !== 0xff || view.getUint8(1) !== 0xd8) {
    return null
  }

  let offset = 2
  while (offset + 9 < view.byteLength) {
    if (view.getUint8(offset) !== 0xff) {
      offset += 1
      continue
    }

    const marker = view.getUint8(offset + 1)
    offset += 2

    if (marker === 0xd9 || marker === 0xda) {
      break
    }

    if (offset + 2 > view.byteLength) {
      break
    }

    const segmentLength = view.getUint16(offset)
    if (segmentLength < 2 || offset + segmentLength > view.byteLength) {
      break
    }

    const isStartOfFrame =
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3 ||
      marker === 0xc5 ||
      marker === 0xc6 ||
      marker === 0xc7 ||
      marker === 0xc9 ||
      marker === 0xca ||
      marker === 0xcb ||
      marker === 0xcd ||
      marker === 0xce ||
      marker === 0xcf

    if (isStartOfFrame && segmentLength >= 7) {
      const height = view.getUint16(offset + 3)
      const width = view.getUint16(offset + 5)
      if (width > 0 && height > 0) {
        return { width, height }
      }
      return null
    }

    offset += segmentLength
  }

  return null
}

function parseWebpDimensions(view: DataView): ImageDimensions | null {
  if (view.byteLength < 30) {
    return null
  }

  const riff =
    view.getUint8(0) === 0x52 &&
    view.getUint8(1) === 0x49 &&
    view.getUint8(2) === 0x46 &&
    view.getUint8(3) === 0x46
  const webp =
    view.getUint8(8) === 0x57 &&
    view.getUint8(9) === 0x45 &&
    view.getUint8(10) === 0x42 &&
    view.getUint8(11) === 0x50
  if (!riff || !webp) {
    return null
  }

  const chunkType = String.fromCharCode(
    view.getUint8(12),
    view.getUint8(13),
    view.getUint8(14),
    view.getUint8(15),
  )

  if (chunkType === 'VP8X' && view.byteLength >= 30) {
    const width = readUint24(view, 24) + 1
    const height = readUint24(view, 27) + 1
    if (width > 0 && height > 0) {
      return { width, height }
    }
    return null
  }

  if (chunkType === 'VP8 ' && view.byteLength >= 30) {
    const width = view.getUint16(26, true) & 0x3fff
    const height = view.getUint16(28, true) & 0x3fff
    if (width > 0 && height > 0) {
      return { width, height }
    }
    return null
  }

  if (chunkType === 'VP8L' && view.byteLength >= 25) {
    const b0 = view.getUint8(21)
    const b1 = view.getUint8(22)
    const b2 = view.getUint8(23)
    const b3 = view.getUint8(24)

    const width = 1 + (((b1 & 0x3f) << 8) | b0)
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
    if (width > 0 && height > 0) {
      return { width, height }
    }
    return null
  }

  return null
}

async function getImageDimensions(file: File): Promise<ImageDimensions> {
  const buffer =
    typeof file.arrayBuffer === 'function'
      ? await file.arrayBuffer()
      : await new Response(file).arrayBuffer()
  const view = new DataView(buffer)

  const parser =
    file.type === 'image/png'
      ? parsePngDimensions
      : file.type === 'image/jpeg'
        ? parseJpegDimensions
        : parseWebpDimensions

  const dimensions = parser(view)
  if (!dimensions) {
    throw new AssetRepositoryError(
      'INVALID_IMAGE_CONTENT',
      'Could not read image dimensions from uploaded file.',
    )
  }

  return dimensions
}

async function getProjectAssetUsageBytes(projectId: string): Promise<number> {
  const db = await getDb()
  const assets = await db.getAllFromIndex(ASSETS_STORE, ASSET_PROJECT_INDEX, projectId)
  return assets.reduce((total, asset) => total + asset.sizeBytes, 0)
}

async function assertProjectQuota(projectId: string, nextFileSize: number): Promise<void> {
  const usedBytes = await getProjectAssetUsageBytes(projectId)
  if (usedBytes + nextFileSize > MAX_PROJECT_ASSET_BYTES) {
    throw new AssetRepositoryError(
      'PROJECT_QUOTA_EXCEEDED',
      `Project assets exceed ${Math.round(MAX_PROJECT_ASSET_BYTES / 1024 / 1024)}MB limit.`,
    )
  }
}

export async function saveImageAsset(input: SaveImageAssetInput): Promise<StoredImageAsset> {
  assertAllowedMimeType(input.file.type)
  assertFileSize(input.file.size)
  await assertProjectQuota(input.projectId, input.file.size)

  const dimensions = await getImageDimensions(input.file)
  const now = new Date().toISOString()
  const record: StoredImageAsset = {
    id: createAssetId(),
    projectId: input.projectId,
    blob: input.file,
    mimeType: input.file.type,
    width: dimensions.width,
    height: dimensions.height,
    sizeBytes: input.file.size,
    createdAt: now,
    updatedAt: now,
  }

  const db = await getDb()
  await db.put(ASSETS_STORE, record)
  return record
}

export async function listImageAssetsForProject(projectId: string): Promise<StoredImageAsset[]> {
  const db = await getDb()
  return db.getAllFromIndex(ASSETS_STORE, ASSET_PROJECT_INDEX, projectId)
}

export async function cloneImageAssetsForProject(
  sourceProjectId: string,
  targetProjectId: string,
): Promise<Record<string, string>> {
  const sourceAssets = await listImageAssetsForProject(sourceProjectId)
  if (sourceAssets.length === 0) {
    return {}
  }

  const db = await getDb()
  const now = new Date().toISOString()
  const assetIdMap: Record<string, string> = {}

  for (const sourceAsset of sourceAssets) {
    const clonedId = createAssetId()
    const clonedRecord: StoredImageAsset = {
      id: clonedId,
      projectId: targetProjectId,
      blob: sourceAsset.blob,
      mimeType: sourceAsset.mimeType,
      width: sourceAsset.width,
      height: sourceAsset.height,
      sizeBytes: sourceAsset.sizeBytes,
      createdAt: now,
      updatedAt: now,
    }
    await db.put(ASSETS_STORE, clonedRecord)
    assetIdMap[sourceAsset.id] = clonedId
  }

  return assetIdMap
}

export async function getImageAsset(assetId: string): Promise<StoredImageAsset | null> {
  const db = await getDb()
  const asset = await db.get(ASSETS_STORE, assetId)
  return asset ?? null
}

export async function deleteImageAsset(assetId: string): Promise<void> {
  const db = await getDb()
  await db.delete(ASSETS_STORE, assetId)
}

export async function deleteAssetsForProject(projectId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(ASSETS_STORE, 'readwrite')
  const index = tx.store.index(ASSET_PROJECT_INDEX)
  let cursor = await index.openCursor(projectId)

  while (cursor) {
    await cursor.delete()
    cursor = await cursor.continue()
  }

  await tx.done
}

export async function deleteUnreferencedAssetsForProject(
  projectId: string,
  referencedAssetIds: string[],
): Promise<void> {
  const referenced = new Set(referencedAssetIds)
  const db = await getDb()
  const tx = db.transaction(ASSETS_STORE, 'readwrite')
  const index = tx.store.index(ASSET_PROJECT_INDEX)
  let cursor = await index.openCursor(projectId)

  while (cursor) {
    if (!referenced.has(cursor.value.id)) {
      await cursor.delete()
    }
    cursor = await cursor.continue()
  }

  await tx.done
}

export const imageAssetLimits = {
  maxFileBytes: MAX_IMAGE_FILE_BYTES,
  maxProjectBytes: MAX_PROJECT_ASSET_BYTES,
  allowedMimeTypes: [...ALLOWED_IMAGE_MIME_TYPES],
} as const
