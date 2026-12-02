import { describe, expect, it } from 'vitest'
import { createDefaultProjectDocument } from '../model'
import { useEditorStore } from '../store'

function getFirstNodeId(): string {
  const first = useEditorStore.getState().document.nodes[0]
  if (!first) {
    throw new Error('Expected starter nodes to be present')
  }

  return first.id
}

describe('editor store history', () => {
  it('supports undo and redo for nudges', () => {
    const state = useEditorStore.getState()
    const nodeId = getFirstNodeId()
    const beforeX = state.document.nodes[0]?.x ?? 0

    state.selectOnlyNode(nodeId)
    state.nudgeSelection(8, 0)

    const afterMove = useEditorStore.getState()
    expect(afterMove.document.nodes[0]?.x).toBe(beforeX + 8)
    expect(afterMove.history.canUndo).toBe(true)
    expect(afterMove.history.canRedo).toBe(false)

    afterMove.undo()
    const afterUndo = useEditorStore.getState()
    expect(afterUndo.document.nodes[0]?.x).toBe(beforeX)
    expect(afterUndo.history.canRedo).toBe(true)

    afterUndo.redo()
    const afterRedo = useEditorStore.getState()
    expect(afterRedo.document.nodes[0]?.x).toBe(beforeX + 8)
  })

  it('clears redo stack when creating a new command after undo', () => {
    const state = useEditorStore.getState()
    const nodeId = getFirstNodeId()

    state.selectOnlyNode(nodeId)
    state.nudgeSelection(5, 0)
    state.undo()

    expect(useEditorStore.getState().history.canRedo).toBe(true)

    useEditorStore.getState().nudgeSelection(3, 0)

    const next = useEditorStore.getState()
    expect(next.history.canRedo).toBe(false)
    expect(next.historyStack.future).toHaveLength(0)
  })

  it('caps history stack at 100 commands', () => {
    const state = useEditorStore.getState()
    const nodeId = getFirstNodeId()
    state.selectOnlyNode(nodeId)

    for (let index = 0; index < 105; index += 1) {
      useEditorStore.getState().nudgeSelection(1, 0)
    }

    expect(useEditorStore.getState().historyStack.past).toHaveLength(100)
  })

  it('replaces document and resets history, selection, and guides', () => {
    const state = useEditorStore.getState()
    const nodeId = getFirstNodeId()
    state.selectOnlyNode(nodeId)
    state.nudgeSelection(6, 0)

    const replacement = createDefaultProjectDocument('Loaded template')
    replacement.metadata.id = 'loaded-template'

    state.replaceDocument(replacement)
    const nextState = useEditorStore.getState()

    expect(nextState.document.metadata.id).toBe('loaded-template')
    expect(nextState.history.canUndo).toBe(false)
    expect(nextState.history.canRedo).toBe(false)
    expect(nextState.historyStack.past).toHaveLength(0)
    expect(nextState.historyStack.future).toHaveLength(0)
    expect(nextState.selection.selectedNodeIds).toHaveLength(0)
    expect(nextState.guides.active).toBe(false)
  })
})

describe('editor store step 5 content actions', () => {
  it('inserts text nodes with deterministic defaults and selects the new node', () => {
    const before = useEditorStore.getState().document.nodes

    useEditorStore.getState().insertTextNode()

    const afterState = useEditorStore.getState()
    const insertedNode = afterState.document.nodes.find(
      (node) => node.id === afterState.selection.selectedNodeIds[0],
    )

    expect(afterState.document.nodes).toHaveLength(before.length + 1)
    expect(afterState.selection.selectedNodeIds).toHaveLength(1)
    expect(insertedNode?.type).toBe('text')

    if (!insertedNode || insertedNode.type !== 'text') {
      throw new Error('Expected inserted text node')
    }

    expect(insertedNode.text).toBe('New text')
    expect(insertedNode.fontFamily).toBe('IBM Plex Sans')
    expect(insertedNode.fontSize).toBe(48)
    expect(afterState.history.canUndo).toBe(true)
  })

  it('inserts image nodes from asset dimensions using bounded canvas fit', () => {
    useEditorStore.getState().insertImageNodeFromAsset({
      assetId: 'asset-1',
      width: 2000,
      height: 1000,
    })

    const state = useEditorStore.getState()
    const insertedId = state.selection.selectedNodeIds[0]
    const inserted = state.document.nodes.find((node) => node.id === insertedId)

    expect(inserted?.type).toBe('image')
    if (!inserted || inserted.type !== 'image') {
      throw new Error('Expected inserted image node')
    }

    expect(inserted.assetId).toBe('asset-1')
    expect(inserted.width).toBe(720)
    expect(inserted.height).toBe(360)
    expect(inserted.fit).toBe('cover')
  })

  it('staggers repeated inserts of the same tool instead of stacking them', () => {
    const state = useEditorStore.getState()

    state.insertShapeNode('line')
    const firstId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const secondId = useEditorStore.getState().selection.selectedNodeIds[0]

    const nodes = useEditorStore.getState().document.nodes
    const first = nodes.find((node) => node.id === firstId)
    const second = nodes.find((node) => node.id === secondId)

    expect(first?.type).toBe('shape')
    expect(second?.type).toBe('shape')
    expect(second?.x).not.toBe(first?.x)
    expect(second?.y).not.toBe(first?.y)
  })

  it('fills new lines evenly between two selected boundary lines', () => {
    const state = useEditorStore.getState()
    state.insertShapeNode('line')
    const firstId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const secondId = useEditorStore.getState().selection.selectedNodeIds[0]

    if (!firstId || !secondId) {
      throw new Error('Expected inserted line ids')
    }

    useEditorStore.getState().selectOnlyNode(firstId)
    useEditorStore.getState().selectNode(secondId, true)
    useEditorStore.getState().transformSelection({
      [firstId]: { x: 100, y: 100 },
      [secondId]: { x: 100, y: 220 },
    })
    useEditorStore.getState().fillLinesBetweenSelection(2)

    const lines = useEditorStore
      .getState()
      .document.nodes.filter((node) => node.type === 'shape' && node.shapeType === 'line')
      .sort((left, right) => left.y - right.y)

    expect(lines.map((line) => line.y)).toEqual([100, 140, 180, 220])
  })

  it('fills all requested lines even when the pattern is dense', () => {
    const state = useEditorStore.getState()
    state.insertShapeNode('line')
    const firstId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const secondId = useEditorStore.getState().selection.selectedNodeIds[0]

    if (!firstId || !secondId) {
      throw new Error('Expected inserted line ids')
    }

    useEditorStore.getState().selectOnlyNode(firstId)
    useEditorStore.getState().selectNode(secondId, true)
    useEditorStore.getState().transformSelection({
      [firstId]: { x: 100, y: 100 },
      [secondId]: { x: 100, y: 410 },
    })
    useEditorStore.getState().fillLinesBetweenSelection(30)

    const lines = useEditorStore
      .getState()
      .document.nodes.filter((node) => node.type === 'shape' && node.shapeType === 'line')
      .sort((left, right) => left.y - right.y)

    expect(lines).toHaveLength(32)
    expect(lines.at(0)?.y).toBe(100)
    expect(lines.at(-1)?.y).toBe(410)
    expect(lines.map((line) => line.y)).toEqual(
      Array.from({ length: 32 }, (_, index) => 100 + index * 10),
    )
  })

  it('matches the second line pattern boundary to the first selected line', () => {
    const state = useEditorStore.getState()
    state.insertShapeNode('line')
    const firstId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const secondId = useEditorStore.getState().selection.selectedNodeIds[0]

    if (!firstId || !secondId) {
      throw new Error('Expected inserted line ids')
    }

    useEditorStore.getState().selectOnlyNode(firstId)
    useEditorStore.getState().transformSelection({
      [firstId]: { width: 180, height: 0, rotation: 90 },
    })
    useEditorStore.getState().updateShapeNode(firstId, {
      stroke: '#112233',
      strokeWidth: 9,
    })

    useEditorStore.getState().selectOnlyNode(null)
    useEditorStore.getState().selectLinePatternNode(firstId)
    useEditorStore.getState().selectLinePatternNode(secondId)

    const secondLine = useEditorStore.getState().document.nodes.find((node) => node.id === secondId)

    expect(secondLine?.type).toBe('shape')
    if (!secondLine || secondLine.type !== 'shape') {
      throw new Error('Expected second line shape')
    }

    expect(secondLine.width).toBe(180)
    expect(secondLine.height).toBe(0)
    expect(secondLine.rotation).toBe(90)
    expect(secondLine.stroke).toBe('#112233'.toUpperCase())
    expect(secondLine.strokeWidth).toBe(9)
    expect(useEditorStore.getState().selection.selectedNodeIds).toEqual([firstId, secondId])
  })

  it('copies the first boundary line orientation when filling a line pattern', () => {
    const state = useEditorStore.getState()
    state.insertShapeNode('line')
    const firstId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const secondId = useEditorStore.getState().selection.selectedNodeIds[0]

    if (!firstId || !secondId) {
      throw new Error('Expected inserted line ids')
    }

    useEditorStore.getState().selectOnlyNode(firstId)
    useEditorStore.getState().selectNode(secondId, true)
    useEditorStore.getState().transformSelection({
      [firstId]: { x: 100, y: 100, rotation: 90, width: 240, height: 0 },
      [secondId]: { x: 500, y: 100, rotation: 90, width: 240, height: 0 },
    })
    useEditorStore.getState().fillLinesBetweenSelection(3)

    const insertedLines = useEditorStore.getState().document.nodes.filter((node) => {
      return (
        node.type === 'shape' &&
        node.shapeType === 'line' &&
        node.id !== firstId &&
        node.id !== secondId
      )
    })

    expect(insertedLines).toHaveLength(3)
    for (const line of insertedLines) {
      expect(line.rotation).toBe(90)
      expect(line.width).toBe(240)
      expect(line.height).toBe(0)
    }
    expect(insertedLines.map((line) => line.x)).toEqual([200, 300, 400])
  })

  it('distributes selected lines between the outer lines', () => {
    const state = useEditorStore.getState()
    state.insertShapeNode('line')
    const firstId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const middleId = useEditorStore.getState().selection.selectedNodeIds[0]
    state.insertShapeNode('line')
    const lastId = useEditorStore.getState().selection.selectedNodeIds[0]

    if (!firstId || !middleId || !lastId) {
      throw new Error('Expected inserted line ids')
    }

    useEditorStore.getState().selectOnlyNode(firstId)
    useEditorStore.getState().selectNode(middleId, true)
    useEditorStore.getState().selectNode(lastId, true)
    useEditorStore.getState().transformSelection({
      [firstId]: { x: 100, y: 100 },
      [middleId]: { x: 100, y: 130 },
      [lastId]: { x: 100, y: 220 },
    })
    useEditorStore.getState().distributeSelectedLines()

    const middle = useEditorStore.getState().document.nodes.find((node) => node.id === middleId)
    expect(middle?.y).toBe(160)
  })

  it('keeps nudged nodes inside the canvas boundary', () => {
    const state = useEditorStore.getState()
    const nodeId = getFirstNodeId()
    state.selectOnlyNode(nodeId)
    state.nudgeSelection(-1000, -1000)

    const node = useEditorStore
      .getState()
      .document.nodes.find((candidate) => candidate.id === nodeId)
    expect(node?.x).toBe(0)
    expect(node?.y).toBe(0)
  })

  it('allows vertical lines to reach the right canvas edge based on visual bounds', () => {
    const state = useEditorStore.getState()
    state.insertShapeNode('line')
    const lineId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!lineId) {
      throw new Error('Expected inserted line id')
    }

    state.transformSelection({
      [lineId]: {
        x: 1200,
        y: 120,
        rotation: 90,
      },
    })

    const line = useEditorStore.getState().document.nodes.find((node) => node.id === lineId)
    expect(line?.x).toBeCloseTo(1200)
  })

  it('allows vertical lines to span tall canvas presets without raw width clamping', () => {
    const state = useEditorStore.getState()
    state.setCanvasSize({
      width: 1200,
      height: 2480,
      unit: 'px',
      dpi: 300,
    })
    state.insertShapeNode('line')
    const lineId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!lineId) {
      throw new Error('Expected inserted line id')
    }

    useEditorStore.getState().transformSelection({
      [lineId]: {
        x: 600,
        y: 0,
        width: 2480,
        height: 0,
        rotation: 90,
      },
    })

    const line = useEditorStore.getState().document.nodes.find((node) => node.id === lineId)
    expect(line).toMatchObject({
      x: 600,
      y: 0,
      width: 2480,
      height: 0,
      rotation: 90,
    })
  })

  it('supports inspector-driven text and background updates with undo', () => {
    useEditorStore.getState().insertTextNode()

    const insertedId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!insertedId) {
      throw new Error('Expected selected inserted text node')
    }

    useEditorStore.getState().updateTextNode(insertedId, {
      text: 'Inspector Edit',
      color: '#ffaa11',
      fontSize: 96,
    })
    useEditorStore.getState().setBackgroundColor('#123456')
    useEditorStore.getState().setCanvasCornerStyle('rounded')

    const afterEdit = useEditorStore.getState()
    const textNode = afterEdit.document.nodes.find((node) => node.id === insertedId)
    expect(textNode?.type).toBe('text')
    if (!textNode || textNode.type !== 'text') {
      throw new Error('Expected text node')
    }

    expect(textNode.text).toBe('Inspector Edit')
    expect(textNode.color).toBe('#FFAA11')
    expect(textNode.fontSize).toBe(96)
    expect(afterEdit.document.background.color).toBe('#123456'.toUpperCase())
    expect(afterEdit.document.background.cornerStyle).toBe('rounded')

    afterEdit.undo()
    afterEdit.undo()
    afterEdit.undo()

    const afterUndo = useEditorStore.getState()
    const revertedTextNode = afterUndo.document.nodes.find((node) => node.id === insertedId)
    expect(revertedTextNode?.type).toBe('text')
    if (!revertedTextNode || revertedTextNode.type !== 'text') {
      throw new Error('Expected text node after undo')
    }

    expect(revertedTextNode.text).toBe('New text')
    expect(afterUndo.document.background.color).toBe('#ffffff')
    expect(afterUndo.document.background.cornerStyle).toBe('square')
  })

  it('updates text node font family through inspector patch', () => {
    useEditorStore.getState().insertTextNode()
    const insertedId = useEditorStore.getState().selection.selectedNodeIds[0]
    if (!insertedId) {
      throw new Error('Expected selected inserted text node')
    }

    useEditorStore.getState().updateTextNode(insertedId, {
      fontFamily: 'Merriweather',
    })

    const textNode = useEditorStore.getState().document.nodes.find((node) => node.id === insertedId)
    if (!textNode || textNode.type !== 'text') {
      throw new Error('Expected text node after font update')
    }

    expect(textNode.fontFamily).toBe('Merriweather')
  })

  it('ignores no-op inspector updates without creating history entries', () => {
    useEditorStore.getState().insertTextNode()
    const stateAfterInsert = useEditorStore.getState()
    const insertedId = stateAfterInsert.selection.selectedNodeIds[0]
    if (!insertedId) {
      throw new Error('Expected selected inserted text node')
    }

    const commandCountBeforeNoop = stateAfterInsert.historyStack.past.length
    const textNode = stateAfterInsert.document.nodes.find((node) => node.id === insertedId)
    if (!textNode || textNode.type !== 'text') {
      throw new Error('Expected text node for no-op update test')
    }

    stateAfterInsert.updateTextNode(insertedId, {
      fontFamily: textNode.fontFamily,
      fontSize: textNode.fontSize,
      align: textNode.align,
      color: textNode.color,
    })

    const stateAfterNoop = useEditorStore.getState()
    expect(stateAfterNoop.historyStack.past).toHaveLength(commandCountBeforeNoop)
  })

  it('deletes current selection and restores with undo', () => {
    const state = useEditorStore.getState()
    const initialCount = state.document.nodes.length
    const targetId = state.document.nodes[0]?.id
    if (!targetId) {
      throw new Error('Expected starter node')
    }

    state.selectOnlyNode(targetId)
    state.deleteSelection()

    const afterDelete = useEditorStore.getState()
    expect(afterDelete.document.nodes).toHaveLength(initialCount - 1)
    expect(afterDelete.document.nodes.some((node) => node.id === targetId)).toBe(false)
    expect(afterDelete.selection.selectedNodeIds).toHaveLength(0)

    afterDelete.undo()
    const afterUndo = useEditorStore.getState()
    expect(afterUndo.document.nodes).toHaveLength(initialCount)
    expect(afterUndo.document.nodes.some((node) => node.id === targetId)).toBe(true)
  })
})

describe('editor store step 6 canvas sizing actions', () => {
  it('changes canvas unit without modifying canonical pixel dimensions', () => {
    const state = useEditorStore.getState()
    const beforeCanvas = state.document.canvas

    state.setCanvasUnit('mm')

    const nextCanvas = useEditorStore.getState().document.canvas
    expect(nextCanvas.unit).toBe('mm')
    expect(nextCanvas.width).toBe(beforeCanvas.width)
    expect(nextCanvas.height).toBe(beforeCanvas.height)
    expect(nextCanvas.dpi).toBe(beforeCanvas.dpi)
  })

  it('changes dpi in px mode without resizing canvas pixels', () => {
    const state = useEditorStore.getState()
    const beforeCanvas = state.document.canvas

    state.setCanvasDpi(600)

    const nextCanvas = useEditorStore.getState().document.canvas
    expect(nextCanvas.unit).toBe('px')
    expect(nextCanvas.width).toBe(beforeCanvas.width)
    expect(nextCanvas.height).toBe(beforeCanvas.height)
    expect(nextCanvas.dpi).toBe(600)
  })

  it('changes dpi in physical unit mode while preserving physical size', () => {
    const state = useEditorStore.getState()
    state.setCanvasUnit('in')

    const beforeCanvas = useEditorStore.getState().document.canvas
    const widthInches = beforeCanvas.width / beforeCanvas.dpi
    const heightInches = beforeCanvas.height / beforeCanvas.dpi

    state.setCanvasDpi(600)

    const nextCanvas = useEditorStore.getState().document.canvas
    expect(nextCanvas.dpi).toBe(600)
    expect(nextCanvas.width).toBe(Math.round(widthInches * 600))
    expect(nextCanvas.height).toBe(Math.round(heightInches * 600))
  })

  it('applies canvas preset in one history command', () => {
    const state = useEditorStore.getState()
    const commandCountBefore = state.historyStack.past.length

    state.applyCanvasPreset('print-8x4-in-300')

    const nextState = useEditorStore.getState()
    expect(nextState.document.canvas).toEqual({
      width: 2400,
      height: 1200,
      dpi: 300,
      unit: 'in',
    })
    expect(nextState.historyStack.past).toHaveLength(commandCountBefore + 1)
  })

  it('resizes canvas without scaling existing node geometry', () => {
    const state = useEditorStore.getState()
    const nodeId = getFirstNodeId()
    const beforeNode = state.document.nodes.find((node) => node.id === nodeId)
    if (!beforeNode) {
      throw new Error('Expected starter node before resize')
    }

    state.setCanvasSize({
      width: 1800,
      height: 900,
      unit: 'px',
      dpi: 300,
    })

    const afterNode = useEditorStore.getState().document.nodes.find((node) => node.id === nodeId)
    if (!afterNode) {
      throw new Error('Expected starter node after resize')
    }

    expect(afterNode.x).toBe(beforeNode.x)
    expect(afterNode.y).toBe(beforeNode.y)
    expect(afterNode.width).toBe(beforeNode.width)
    expect(afterNode.height).toBe(beforeNode.height)
  })
})
