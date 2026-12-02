import { describe, expect, it } from 'vitest'
import {
  buildDuplicateName,
  normalizeProjectName,
  resolveUniqueName,
  suggestConflictName,
} from '../persistence'

describe('project naming helpers', () => {
  it('normalizes blank names to untitled template', () => {
    expect(normalizeProjectName('   ')).toBe('Untitled template')
  })

  it('builds deterministic duplicate names', () => {
    expect(buildDuplicateName('Flyer', 1)).toBe('Flyer Copy')
    expect(buildDuplicateName('Flyer', 2)).toBe('Flyer Copy 2')
    expect(buildDuplicateName('Flyer', 3)).toBe('Flyer Copy 3')
  })

  it('resolves unique names with numeric suffix when needed', () => {
    const existing = ['My Template', 'My Template 2']
    expect(resolveUniqueName(existing, 'My Template')).toBe('My Template 3')
  })

  it('suggests conflict resolution names', () => {
    const existing = ['Poster', 'Poster 2']
    expect(suggestConflictName(existing, 'Poster')).toBe('Poster 3')
  })
})
