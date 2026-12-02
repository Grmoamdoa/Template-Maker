import '@testing-library/jest-dom/vitest'
import { beforeEach } from 'vitest'
import { createDefaultProjectDocument, DEFAULT_CANVAS_SIZE } from '../model'
import { useEditorStore } from '../store'

beforeEach(() => {
  useEditorStore.setState({
    document: createDefaultProjectDocument('Untitled template', DEFAULT_CANVAS_SIZE),
    previewGrayscale: false,
    history: {
      canUndo: false,
      canRedo: false,
    },
    historyStack: {
      past: [],
      future: [],
    },
    selection: {
      selectedNodeIds: [],
    },
    guides: {
      vertical: [],
      horizontal: [],
      active: false,
    },
  })
})
