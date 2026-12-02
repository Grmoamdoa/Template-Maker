function clampColor(value: number): number {
  return Math.min(255, Math.max(0, Math.round(value)))
}

function parseHexPair(value: string): number {
  return Number.parseInt(value, 16)
}

export function toGrayscaleHex(hexColor: string): string {
  const normalized = hexColor.replace('#', '').trim()
  if (normalized.length !== 6) {
    return '#8d8d8d'
  }

  const red = parseHexPair(normalized.slice(0, 2))
  const green = parseHexPair(normalized.slice(2, 4))
  const blue = parseHexPair(normalized.slice(4, 6))

  if ([red, green, blue].some((value) => Number.isNaN(value))) {
    return '#8d8d8d'
  }

  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue
  const gray = clampColor(luminance).toString(16).padStart(2, '0')

  return `#${gray}${gray}${gray}`
}
