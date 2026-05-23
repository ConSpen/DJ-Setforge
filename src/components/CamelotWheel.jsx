/**
 * CamelotWheel — interactive SVG representation of the Camelot Key Wheel.
 *
 * The Camelot system assigns every musical key a number (1–12) and a letter
 * (A = minor, B = major). The wheel arranges these 24 positions in a circle,
 * making harmonic compatibility immediately visible:
 *
 *   Perfect mix  — same code | adjacent number, same letter | ±1 wrap
 *   Good mix     — same number, opposite letter (minor ↔ major swap)
 *   Clash        — everything else
 *
 * Click any segment to lock it as the reference key. All compatible positions
 * light up; everything else dims. Click again or click the centre to clear.
 *
 * Optionally pass `highlightCode` (from outside) to sync the wheel with a
 * selected track in the set.
 */

import { useState } from 'react'
import { checkCompatibility, getCompatibilityColor } from '../utils/camelot'

// ─── Key name data ────────────────────────────────────────────────────────────

const KEY_NAMES = {
  '1B':  'B',      '1A':  'Ab/G#',
  '2B':  'F#/Gb',  '2A':  'Eb/D#',
  '3B':  'Db/C#',  '3A':  'Bb/A#',
  '4B':  'Ab/G#',  '4A':  'F',
  '5B':  'Eb/D#',  '5A':  'C',
  '6B':  'Bb/A#',  '6A':  'G',
  '7B':  'F',      '7A':  'D',
  '8B':  'C',      '8A':  'A',
  '9B':  'G',      '9A':  'E',
  '10B': 'D',      '10A': 'B',
  '11B': 'A',      '11A': 'F#/Gb',
  '12B': 'E',      '12A': 'Db/C#',
}

// 12 distinct colours going around the wheel (warm → cool → warm)
const SEGMENT_COLORS = {
  1:  '#e74c3c',
  2:  '#e67e22',
  3:  '#f39c12',
  4:  '#f1c40f',
  5:  '#27ae60',
  6:  '#1abc9c',
  7:  '#2980b9',
  8:  '#3498db',
  9:  '#8e44ad',
  10: '#9b59b6',
  11: '#c0392b',
  12: '#e91e63',
}

// ─── SVG geometry helpers ─────────────────────────────────────────────────────

const CX = 160
const CY = 160

// Radii (px): inner A ring, gap, outer B ring
const R_A_INNER = 52
const R_A_OUTER = 100
const R_B_INNER = 105
const R_B_OUTER = 152

/** Convert polar coords (angle in degrees, 0 = top, clockwise) to SVG x/y. */
function polar(r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: CX + r * Math.cos(rad), y: CY + r * Math.sin(rad) }
}

/** Build an SVG arc path for an annular segment (donut slice). */
function arcPath(r1, r2, startDeg, endDeg) {
  // Add a small gap between segments for visual separation
  const gap = 1.2
  const s = startDeg + gap
  const e = endDeg - gap

  const p1 = polar(r1, s)
  const p2 = polar(r2, s)
  const p3 = polar(r2, e)
  const p4 = polar(r1, e)
  const large = e - s > 180 ? 1 : 0

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `L ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `A ${r2} ${r2} 0 ${large} 1 ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `L ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    `A ${r1} ${r1} 0 ${large} 0 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    'Z',
  ].join(' ')
}

// ─── Wheel component ──────────────────────────────────────────────────────────

export default function CamelotWheel({ highlightCode = null }) {
  // `selected` is the code the user clicked; null = no selection
  const [selected, setSelected] = useState(null)

  // Use external highlight if no internal selection
  const activeCode = selected ?? highlightCode

  function handleClick(code) {
    setSelected(prev => (prev === code ? null : code))
  }

  function clearSelection() {
    setSelected(null)
  }

  // Build rendering data for each of the 24 segments
  const segments = []
  for (let num = 1; num <= 12; num++) {
    const startDeg = (num - 1) * 30
    const endDeg   = num * 30
    const midDeg   = startDeg + 15  // label placement angle

    for (const letter of ['A', 'B']) {
      const code  = `${num}${letter}`
      const isA   = letter === 'A'
      const r1    = isA ? R_A_INNER : R_B_INNER
      const r2    = isA ? R_A_OUTER : R_B_OUTER
      const rMid  = (r1 + r2) / 2
      const label = polar(rMid, midDeg)
      const color = SEGMENT_COLORS[num]

      // Determine opacity / glow based on active selection
      let opacity = 1
      let ring    = 'none'

      if (activeCode) {
        if (code === activeCode) {
          opacity = 1
          ring    = 'selected'
        } else {
          const compat = checkCompatibility(activeCode, code)
          if (compat === 'perfect') {
            opacity = 1
            ring    = 'perfect'
          } else if (compat === 'good') {
            opacity = 0.75
            ring    = 'good'
          } else {
            opacity = 0.12
            ring    = 'none'
          }
        }
      }

      segments.push({ num, letter, code, r1, r2, startDeg, endDeg, label, color, opacity, ring })
    }
  }

  // Info to display in the centre circle
  const selectedKey  = activeCode ? KEY_NAMES[activeCode] : null
  const selectedMode = activeCode ? (activeCode.endsWith('A') ? 'minor' : 'major') : null

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 320 320"
        width="100%"
        style={{ maxWidth: 300 }}
        aria-label="Camelot Key Wheel"
      >
        {/* ── Defs: glow filters ────────────────────────────────────── */}
        <defs>
          <filter id="glow-perfect" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="glow-selected" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* ── Dark background circle ────────────────────────────────── */}
        <circle cx={CX} cy={CY} r={R_B_OUTER + 4} fill="#0f172a" />

        {/* ── Segments ─────────────────────────────────────────────── */}
        {segments.map(({ code, r1, r2, startDeg, endDeg, label, color, opacity, ring }) => {
          const path   = arcPath(r1, r2, startDeg, endDeg)
          const isA    = code.endsWith('A')
          const filter = ring === 'selected' ? 'url(#glow-selected)'
                       : ring === 'perfect'  ? 'url(#glow-perfect)'
                       : undefined

          return (
            <g
              key={code}
              onClick={() => handleClick(code)}
              style={{ cursor: 'pointer' }}
              role="button"
              aria-label={`${code} — ${KEY_NAMES[code]} ${isA ? 'minor' : 'major'}`}
            >
              {/* Segment fill */}
              <path
                d={path}
                fill={color}
                fillOpacity={opacity}
                filter={filter}
                style={{ transition: 'fill-opacity 0.15s ease' }}
              />

              {/* Highlight ring for perfect/selected */}
              {(ring === 'selected' || ring === 'perfect') && (
                <path
                  d={path}
                  fill="none"
                  stroke={ring === 'selected' ? '#ffffff' : getCompatibilityColor('perfect')}
                  strokeWidth={ring === 'selected' ? 1.5 : 1}
                  strokeOpacity={0.7}
                  style={{ pointerEvents: 'none' }}
                />
              )}

              {/* Good compatibility — amber border only */}
              {ring === 'good' && (
                <path
                  d={path}
                  fill="none"
                  stroke={getCompatibilityColor('good')}
                  strokeWidth={1}
                  strokeOpacity={0.6}
                  style={{ pointerEvents: 'none' }}
                />
              )}

              {/* Label text */}
              <text
                x={label.x}
                y={label.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={opacity < 0.3 ? '#334155' : '#0f172a'}
                fontSize={isA ? 9.5 : 10}
                fontWeight="700"
                fontFamily="monospace"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {code}
              </text>
            </g>
          )
        })}

        {/* ── Centre circle ─────────────────────────────────────────── */}
        <circle
          cx={CX}
          cy={CY}
          r={R_A_INNER - 2}
          fill="#1e293b"
          stroke="#334155"
          strokeWidth={1}
          onClick={clearSelection}
          style={{ cursor: activeCode ? 'pointer' : 'default' }}
        />

        {activeCode ? (
          <g>
            <text
              x={CX}
              y={CY - 8}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#ffffff"
              fontSize={16}
              fontWeight="800"
              fontFamily="monospace"
            >
              {activeCode}
            </text>
            <text
              x={CX}
              y={CY + 10}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#94a3b8"
              fontSize={9}
              fontFamily="sans-serif"
            >
              {selectedKey}
            </text>
            <text
              x={CX}
              y={CY + 22}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#64748b"
              fontSize={8}
              fontFamily="sans-serif"
            >
              {selectedMode}
            </text>
          </g>
        ) : (
          <text
            x={CX}
            y={CY}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#334155"
            fontSize={9}
            fontFamily="sans-serif"
          >
            tap a key
          </text>
        )}

        {/* ── Ring labels: A (inner) and B (outer) ─────────────────── */}
        <text x={CX} y={CY - R_A_INNER + 14} textAnchor="middle" fill="#475569" fontSize={8} fontFamily="sans-serif">minor</text>
        <text x={CX} y={CY - R_B_OUTER + 10} textAnchor="middle" fill="#475569" fontSize={8} fontFamily="sans-serif">major</text>
      </svg>

      {/* ── Compatibility legend ──────────────────────────────────────── */}
      {activeCode && (
        <div className="flex items-center gap-4 mt-3 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" />
            Perfect mix
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
            Good mix
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700 inline-block" />
            Clash
          </span>
        </div>
      )}
    </div>
  )
}
