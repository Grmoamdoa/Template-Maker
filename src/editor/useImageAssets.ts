import { useEffect, useMemo, useRef, useState } from 'react'
import { getImageAsset } from '../persistence'

export type LoadedImageMap = Record<string, HTMLImageElement | null>

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Failed to load image preview.'))
    image.src = url
  })
}

export function useImageAssets(assetIds: string[], enabled: boolean): LoadedImageMap {
  const [images, setImages] = useState<LoadedImageMap>({})
  const loadingIdsRef = useRef<Set<string>>(new Set())
  const objectUrlByAssetIdRef = useRef<Record<string, string>>({})

  const assetIdsKey = useMemo(() => {
    return [...new Set(assetIds.filter((id) => id.trim().length > 0))].sort().join('|')
  }, [assetIds])

  useEffect(() => {
    if (!enabled) {
      return
    }

    const uniqueIds = assetIdsKey.length > 0 ? assetIdsKey.split('|') : []
    const uniqueSet = new Set(uniqueIds)

    setImages((previous) => {
      const next: LoadedImageMap = {}
      let changed = false

      for (const [assetId, image] of Object.entries(previous)) {
        if (uniqueSet.has(assetId)) {
          next[assetId] = image
        } else {
          changed = true
        }
      }

      return changed ? next : previous
    })

    for (const [assetId, url] of Object.entries(objectUrlByAssetIdRef.current)) {
      if (uniqueSet.has(assetId)) {
        continue
      }

      URL.revokeObjectURL(url)
      delete objectUrlByAssetIdRef.current[assetId]
      loadingIdsRef.current.delete(assetId)
    }

    for (const assetId of uniqueIds) {
      if (loadingIdsRef.current.has(assetId)) {
        continue
      }

      if (Object.prototype.hasOwnProperty.call(images, assetId)) {
        continue
      }

      loadingIdsRef.current.add(assetId)
      void (async () => {
        try {
          const asset = await getImageAsset(assetId)
          if (!asset) {
            setImages((previous) => ({ ...previous, [assetId]: null }))
            return
          }

          const objectUrl = URL.createObjectURL(asset.blob)
          objectUrlByAssetIdRef.current[assetId] = objectUrl

          const image = await loadHtmlImage(objectUrl)
          setImages((previous) => ({ ...previous, [assetId]: image }))
        } catch {
          setImages((previous) => ({ ...previous, [assetId]: null }))
        } finally {
          loadingIdsRef.current.delete(assetId)
        }
      })()
    }
  }, [assetIdsKey, enabled, images])

  useEffect(() => {
    const objectUrlByAssetId = objectUrlByAssetIdRef.current
    const loadingIds = loadingIdsRef.current

    return () => {
      for (const url of Object.values(objectUrlByAssetId)) {
        URL.revokeObjectURL(url)
      }
      objectUrlByAssetIdRef.current = {}
      loadingIds.clear()
    }
  }, [])

  return images
}
