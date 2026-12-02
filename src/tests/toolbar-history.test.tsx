import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '../App'
import { useEditorStore } from '../store'

function getFirstNodeId(): string {
  const first = useEditorStore.getState().document.nodes[0]
  if (!first) {
    throw new Error('Expected starter nodes to be present')
  }

  return first.id
}

describe('toolbar history state', () => {
  it('enables undo/redo buttons as history changes', () => {
    render(<App />)

    const undoButton = screen.getByRole('button', { name: 'Undo' })
    const redoButton = screen.getByRole('button', { name: 'Redo' })

    expect(undoButton).toBeDisabled()
    expect(redoButton).toBeDisabled()

    act(() => {
      const nodeId = getFirstNodeId()
      const state = useEditorStore.getState()
      state.selectOnlyNode(nodeId)
      state.nudgeSelection(5, 0)
    })

    expect(undoButton).toBeEnabled()
    expect(redoButton).toBeDisabled()

    fireEvent.click(undoButton)

    expect(undoButton).toBeDisabled()
    expect(redoButton).toBeEnabled()
  })
})
