/**
 * Camelot Wheel — key compatibility logic for harmonic mixing.
 *
 * Spotify returns key as an integer (0–11, Pitch Class notation) and mode
 * as 0 (minor) or 1 (major). We map these to Camelot codes like "8A" or "8B",
 * where the number is the Camelot position (1–12) and the letter is A (minor)
 * or B (major).
 *
 * Compatibility rules:
 *   perfect — same code, adjacent number (±1, wrapping 12↔1), or energy boost (+7 positions)
 *   good    — same number, opposite letter (e.g. 8A ↔ 8B, minor/major swap)
 *   clash   — everything else
 */

// Maps "key_mode" → Camelot code
export const CAMELOT_MAP = {
  '0_1':  '8B',  // C major
  '1_1':  '3B',  // C# / Db major
  '2_1':  '10B', // D major
  '3_1':  '5B',  // D# / Eb major
  '4_1':  '12B', // E major
  '5_1':  '7B',  // F major
  '6_1':  '2B',  // F# / Gb major
  '7_1':  '9B',  // G major
  '8_1':  '4B',  // G# / Ab major
  '9_1':  '11B', // A major
  '10_1': '6B',  // A# / Bb major
  '11_1': '1B',  // B major
  '0_0':  '5A',  // C minor
  '1_0':  '12A', // C# / Db minor
  '2_0':  '7A',  // D minor
  '3_0':  '2A',  // D# / Eb minor
  '4_0':  '9A',  // E minor
  '5_0':  '4A',  // F minor
  '6_0':  '11A', // F# / Gb minor
  '7_0':  '6A',  // G minor
  '8_0':  '1A',  // G# / Ab minor
  '9_0':  '8A',  // A minor
  '10_0': '3A',  // A# / Bb minor
  '11_0': '10A', // B minor
}

// Distinct colours for each Camelot number (1–12), going around the wheel
const CAMELOT_COLORS = {
  1:  '#e74c3c', // red
  2:  '#e67e22', // orange
  3:  '#f39c12', // amber
  4:  '#f1c40f', // yellow
  5:  '#2ecc71', // green
  6:  '#1abc9c', // teal
  7:  '#3498db', // blue
  8:  '#2980b9', // dark blue
  9:  '#9b59b6', // purple
  10: '#8e44ad', // dark purple
  11: '#e91e63', // pink
  12: '#c0392b', // crimson
}

/**
 * Convert Spotify key + mode integers to a Camelot code string.
 * Returns '?' if the mapping is not found.
 */
export function getCamelotCode(key, mode) {
  return CAMELOT_MAP[`${key}_${mode}`] ?? '?'
}

/**
 * Return the display colour for a Camelot code.
 */
export function getCamelotColor(code) {
  const num = parseInt(code, 10)
  return CAMELOT_COLORS[num] ?? '#64748b'
}

/**
 * Check harmonic compatibility between two Camelot codes.
 *
 * Returns: 'perfect' | 'good' | 'clash' | null
 * Returns null if either code is missing or invalid.
 */
export function checkCompatibility(code1, code2) {
  if (!code1 || !code2 || code1 === '?' || code2 === '?') return null

  const num1 = parseInt(code1, 10)
  const letter1 = code1.slice(-1) // 'A' or 'B'
  const num2 = parseInt(code2, 10)
  const letter2 = code2.slice(-1)

  // Identical key
  if (code1 === code2) return 'perfect'

  // Adjacent number on same letter (wraps: 12 and 1 are neighbours)
  if (letter1 === letter2) {
    const diff = Math.abs(num1 - num2)
    if (diff === 1 || diff === 11) return 'perfect'
  }

  // Same number, minor ↔ major swap (e.g. 8A ↔ 8B)
  if (num1 === num2 && letter1 !== letter2) return 'good'

  return 'clash'
}

/**
 * Return the hex colour associated with a compatibility result.
 */
export function getCompatibilityColor(result) {
  switch (result) {
    case 'perfect': return '#22c55e'
    case 'good':    return '#f59e0b'
    case 'clash':   return '#ef4444'
    default:        return '#64748b'
  }
}

/**
 * Return an emoji indicator for a compatibility result.
 */
export function getCompatibilityEmoji(result) {
  switch (result) {
    case 'perfect': return '●'
    case 'good':    return '◐'
    case 'clash':   return '○'
    default:        return ''
  }
}
