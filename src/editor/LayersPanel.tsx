import { useEffect, useRef, useState } from 'react'
import type { SceneNode } from '../model'

interface LayersPanelProps {
  nodes: SceneNode[]
  selectedNodeIds: string[]
  onSelectOnlyNode: (nodeId: string) => void
  onDeleteNode: (nodeId: string) => void
}

function getLayerLabel(node: SceneNode): string {
  if (node.type === 'text') {
    return `Text: ${node.text.slice(0, 24) || 'Untitled'}`
  }

  if (node.type === 'shape') {
    return `Shape: ${node.shapeType}`
  }

  return `Image: ${node.assetId}`
}

export function LayersPanel({
  nodes,
  selectedNodeIds,
  onSelectOnlyNode,
  onDeleteNode,
}: LayersPanelProps) {
  const orderedNodes = [...nodes].sort((a, b) => b.layer - a.layer)
  const selected = new Set(selectedNodeIds)
  const [openMenuNodeId, setOpenMenuNodeId] = useState<string | null>(null)
  const panelRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!openMenuNodeId) {
      return
    }

    const onPointerDown = (event: MouseEvent) => {
      const panel = panelRef.current
      if (!panel) {
        return
      }

      const target = event.target
      if (!(target instanceof Node)) {
        return
      }

      if (!panel.contains(target)) {
        setOpenMenuNodeId(null)
      }
    }

    window.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
    }
  }, [openMenuNodeId])

  return (
    <section className="card-panel" ref={panelRef}>
      <h2>Layers</h2>
      <ul className="layer-list">
        {orderedNodes.map((node) => (
          <li
            key={node.id}
            className={`layer-item${selected.has(node.id) ? ' layer-item-selected' : ''}`}
          >
            <div className="layer-row">
              <button
                className="layer-button"
                type="button"
                onClick={() => {
                  onSelectOnlyNode(node.id)
                  setOpenMenuNodeId(null)
                }}
              >
                <span>{getLayerLabel(node)}</span>
                <span className="layer-meta">L{node.layer}</span>
              </button>
              <button
                className="layer-menu-trigger"
                type="button"
                aria-label={`Layer options for ${getLayerLabel(node)}`}
                data-testid={`layer-menu-trigger-${node.id}`}
                onClick={() => {
                  setOpenMenuNodeId((current) => (current === node.id ? null : node.id))
                }}
              >
                ...
              </button>
            </div>
            {openMenuNodeId === node.id ? (
              <div className="layer-menu" role="menu">
                <button
                  className="layer-menu-action"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelectOnlyNode(node.id)
                    setOpenMenuNodeId(null)
                  }}
                >
                  Select layer
                </button>
                <button
                  className="layer-menu-action layer-menu-action-danger"
                  type="button"
                  role="menuitem"
                  data-testid={`layer-menu-delete-${node.id}`}
                  onClick={() => {
                    onDeleteNode(node.id)
                    setOpenMenuNodeId(null)
                  }}
                >
                  Delete layer
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
