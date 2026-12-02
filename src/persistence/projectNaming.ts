const UNTITLED_PROJECT_NAME = 'Untitled template'

function toNameKey(name: string): string {
  return normalizeProjectName(name).toLocaleLowerCase()
}

function hasConflict(existingNames: string[], candidate: string): boolean {
  const target = toNameKey(candidate)
  return existingNames.some((name) => toNameKey(name) === target)
}

export function normalizeProjectName(name: string): string {
  const normalized = name.trim()
  return normalized.length > 0 ? normalized : UNTITLED_PROJECT_NAME
}

export function buildDuplicateName(name: string, copyNumber = 1): string {
  const normalized = normalizeProjectName(name)
  if (copyNumber <= 1) {
    return `${normalized} Copy`
  }

  return `${normalized} Copy ${copyNumber}`
}

export function resolveUniqueName(existingNames: string[], desiredName: string): string {
  const normalizedDesired = normalizeProjectName(desiredName)
  if (!hasConflict(existingNames, normalizedDesired)) {
    return normalizedDesired
  }

  let suffix = 2
  while (true) {
    const candidate = `${normalizedDesired} ${suffix}`
    if (!hasConflict(existingNames, candidate)) {
      return candidate
    }
    suffix += 1
  }
}

export function suggestConflictName(existingNames: string[], desiredName: string): string {
  return resolveUniqueName(existingNames, desiredName)
}
