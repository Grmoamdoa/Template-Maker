import { describe, expect, it } from 'vitest'
import { createDefaultProjectDocument, type TextNode } from '../model'
import { analyzeTextReadability } from '../preview'

function createTextNode(overrides: Partial<TextNode> = {}): TextNode {
  return {
    id: 'node-text',
    type: 'text',
    x: 20,
    y: 20,
    width: 320,
    height: 90,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    layer: 0,
    text: 'Readable text',
    fontFamily: 'IBM Plex Sans',
    fontSize: 24,
    fontWeight: 400,
    lineHeight: 1.2,
    align: 'left',
    color: '#111111',
    ...overrides,
  }
}

describe('readability heuristics', () => {
  it('returns no warnings when text size and contrast both pass thresholds', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-pass',
        layer: 1,
        fontSize: 18,
        color: '#111111',
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(warnings).toHaveLength(0)
  })

  it('warns when text size is below minimum threshold', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-small',
        fontSize: 17,
        color: '#111111',
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({
      nodeId: 'node-small',
      kind: 'small-text',
      threshold: 18,
      fontSizePx: 17,
    })
  })

  it('warns when text contrast is below minimum threshold', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-contrast',
        fontSize: 24,
        color: '#888888',
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({
      nodeId: 'node-contrast',
      kind: 'low-contrast',
      threshold: 4.5,
    })
    expect(warnings[0]?.contrastRatio).toBeLessThan(4.5)
  })

  it('emits both warnings for one node when both checks fail', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-both',
        fontSize: 12,
        color: '#999999',
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(warnings).toHaveLength(2)
    expect(warnings.map((warning) => warning.kind)).toEqual(['small-text', 'low-contrast'])
  })

  it('ignores hidden text nodes', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-hidden',
        visible: false,
        fontSize: 10,
        color: '#AAAAAA',
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(warnings).toHaveLength(0)
  })

  it('accounts for text opacity when evaluating contrast', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-opacity-1',
        layer: 0,
        fontSize: 24,
        color: '#000000',
        opacity: 1,
      }),
      createTextNode({
        id: 'node-opacity-low',
        layer: 1,
        fontSize: 24,
        color: '#000000',
        opacity: 0.2,
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({
      nodeId: 'node-opacity-low',
      kind: 'low-contrast',
    })
  })

  it('returns warnings in deterministic order by layer, node id, and warning kind', () => {
    const document = createDefaultProjectDocument('Readability')
    document.background.color = '#FFFFFF'
    document.nodes = [
      createTextNode({
        id: 'node-z',
        layer: 2,
        fontSize: 12,
        color: '#999999',
      }),
      createTextNode({
        id: 'node-a',
        layer: 1,
        fontSize: 12,
        color: '#000000',
      }),
    ]

    const warnings = analyzeTextReadability(document)
    expect(
      warnings.map((warning) => `${warning.nodeLayer}:${warning.nodeId}:${warning.kind}`),
    ).toEqual(['1:node-a:small-text', '2:node-z:small-text', '2:node-z:low-contrast'])
  })
})
