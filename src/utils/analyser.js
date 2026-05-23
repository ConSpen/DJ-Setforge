/**
 * analyser.js — full DJ set analysis engine.
 *
 * Evaluates a set across four dimensions:
 *   Energy Arc    — shape, peak placement, opening/closing energy
 *   Harmonic Flow — key compatibility, clashes, tonal coherence
 *   BPM Flow      — tempo consistency, jarring jumps
 *   Vibe          — overall character from energy + valence + tempo
 *
 * Returns a structured report with a score, grade, narrative summary,
 * per-dimension breakdowns, prioritised recommendations, and strengths.
 *
 * All computation is local — no API calls needed.
 */

import { checkCompatibility } from './camelot'
import { optimizeSequence }   from './suggestions'

// ─── Main entry point ─────────────────────────────────────────────────────────

export function analyseSet(tracks) {
  const enriched = tracks.filter(t => t.audioFeatures)

  if (enriched.length < 2) {
    return {
      canAnalyse: false,
      reason: enriched.length === 0
        ? 'No tracks have audio data yet — add some tracks from the search panel.'
        : 'Need at least 2 tracks with audio data to run a full analysis.',
    }
  }

  const energy   = analyseEnergyArc(enriched)
  const harmonic = analyseHarmonic(enriched)
  const bpm      = analyseBpm(enriched)
  const vibe     = analyseVibe(enriched)
  const optimized = optimizeSequence(tracks)

  const overallScore = Math.round(
    energy.score   * 0.35 +
    harmonic.score * 0.35 +
    bpm.score      * 0.20 +
    vibe.score     * 0.10
  )

  const grade = overallScore >= 85 ? 'A'
              : overallScore >= 70 ? 'B'
              : overallScore >= 55 ? 'C'
              : overallScore >= 40 ? 'D' : 'F'

  return {
    canAnalyse:   true,
    overallScore,
    grade,
    summary:      buildSummary(overallScore, energy, harmonic, bpm, vibe),
    enrichedCount: enriched.length,
    totalTracks:  tracks.length,
    energy,
    harmonic,
    bpm,
    vibe,
    optimized,
    recommendations: buildRecommendations(energy, harmonic, bpm, tracks, enriched),
    strengths:       buildStrengths(energy, harmonic, bpm, vibe),
  }
}

// ─── Energy arc ───────────────────────────────────────────────────────────────

function analyseEnergyArc(enriched) {
  const energies    = enriched.map(t => t.audioFeatures.energy)
  const n           = energies.length
  const opening     = energies[0]
  const closing     = energies[n - 1]
  const max         = Math.max(...energies)
  const min         = Math.min(...energies)
  const avg         = energies.reduce((s, e) => s + e, 0) / n
  const peakIdx     = energies.indexOf(max)
  const peakPos     = peakIdx / Math.max(n - 1, 1)   // 0–1 relative position
  const range       = max - min

  // Classify shape
  let shape, shapeLabel
  if (range < 0.15) {
    shape = 'flat'; shapeLabel = 'Flat — little energy variation'
  } else if (peakPos < 0.3 && peakIdx > 0) {
    shape = 'peak-early'; shapeLabel = 'Front-loaded — peaks too early'
  } else if (peakPos > 0.75) {
    shape = 'peak-late'; shapeLabel = 'Back-loaded — builds throughout'
  } else if (opening < avg && closing < avg && max > avg * 1.15) {
    shape = 'mountain'; shapeLabel = 'Mountain arc — builds and resolves'
  } else if (closing > max * 0.8) {
    shape = 'plateau'; shapeLabel = 'Plateau — stays high, no resolution'
  } else {
    shape = 'build'; shapeLabel = 'Gradual build'
  }

  const issues = []
  let score = 100

  if (opening > 0.80) {
    issues.push(`Opens at ${pct(opening)} energy — no headroom to build`)
    score -= 20
  } else if (opening < 0.28) {
    issues.push(`Opens at ${pct(opening)} energy — may feel cold`)
    score -= 8
  }

  if (closing > 0.75) {
    issues.push(`Closes at ${pct(closing)} energy — no resolution or cool-down`)
    score -= 15
  }

  if (max < 0.60) {
    issues.push(`Set never peaks above ${pct(max)} — lacks a proper climax`)
    score -= 22
  }

  if (shape === 'flat') {
    issues.push('Energy barely changes — may feel monotonous over a full set')
    score -= 25
  } else if (shape === 'peak-early' && n > 3) {
    issues.push(`Energy peaks at track ${peakIdx + 1} — front-loaded, fizzles after`)
    score -= 15
  }

  // Sudden drops between consecutive tracks
  const drops = []
  for (let i = 0; i < enriched.length - 1; i++) {
    const drop = enriched[i].audioFeatures.energy - enriched[i + 1].audioFeatures.energy
    if (drop > 0.30) {
      drops.push({ position: i, drop, trackA: enriched[i], trackB: enriched[i + 1] })
      issues.push(`Sudden ${pct(drop)} energy drop at track ${i + 1}→${i + 2}`)
      score -= 10
    }
  }

  return {
    score: Math.max(0, score),
    shape, shapeLabel,
    opening, closing, max, min, avg,
    peakIdx,
    peakTrackName: enriched[peakIdx]?.name ?? '',
    range, drops, issues,
  }
}

// ─── Harmonic flow ────────────────────────────────────────────────────────────

function analyseHarmonic(enriched) {
  const codes = enriched.map(t => t.camelotCode).filter(Boolean)
  if (codes.length < 2) return { score: 70, clashes: [], issues: [], uniqueKeys: 0, dominantKey: null, tonal: 'unknown' }

  // Dominant key
  const freq = {}
  for (const c of codes) freq[c] = (freq[c] ?? 0) + 1
  const dominantKey = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0]
  const uniqueKeys  = Object.keys(freq).length
  const minorCount  = codes.filter(c => c.endsWith('A')).length
  const majorCount  = codes.filter(c => c.endsWith('B')).length
  const tonal = minorCount > majorCount ? 'minor' : majorCount > minorCount ? 'major' : 'mixed'

  // Pair analysis
  const clashes = []
  const goodTransitions = []
  for (let i = 0; i < codes.length - 1; i++) {
    const compat = checkCompatibility(codes[i], codes[i + 1])
    if (compat === 'clash') {
      clashes.push({ position: i, fromKey: codes[i], toKey: codes[i + 1], trackA: enriched[i], trackB: enriched[i + 1] })
    } else if (compat === 'perfect') {
      goodTransitions.push(i)
    }
  }

  const issues = []
  let score = 100

  for (const c of clashes) {
    issues.push(`Clash: "${c.trackA.name}" (${c.fromKey}) → "${c.trackB.name}" (${c.toKey})`)
    score -= 28
  }

  if (uniqueKeys > Math.max(5, codes.length * 0.75)) {
    issues.push(`${uniqueKeys} different keys used — set may feel harmonically scattered`)
    score -= 12
  }

  return {
    score: Math.max(0, score),
    dominantKey, uniqueKeys, tonal,
    clashes, goodTransitions, issues,
    keySequence: codes,
  }
}

// ─── BPM flow ─────────────────────────────────────────────────────────────────

function analyseBpm(enriched) {
  const bpms   = enriched.map(t => t.audioFeatures.tempo)
  const avg    = Math.round(bpms.reduce((s, b) => s + b, 0) / bpms.length)
  const max    = Math.max(...bpms)
  const min    = Math.min(...bpms)
  const range  = Math.round(max - min)

  const jumps  = []
  const issues = []
  let score = 100

  for (let i = 0; i < bpms.length - 1; i++) {
    const delta = Math.abs(bpms[i + 1] - bpms[i])
    if (delta > 14) {
      jumps.push({ position: i, from: Math.round(bpms[i]), to: Math.round(bpms[i + 1]), delta: Math.round(delta), trackA: enriched[i], trackB: enriched[i + 1] })
      issues.push(`${delta > 25 ? 'Large' : 'Noticeable'} BPM jump: "${enriched[i].name}" (${Math.round(bpms[i])}) → "${enriched[i+1].name}" (${Math.round(bpms[i+1])}) — Δ${Math.round(delta)}`)
      score -= delta > 25 ? 22 : 12
    }
  }

  if (range > 40) {
    issues.push(`Wide BPM range (${Math.round(min)}–${Math.round(max)}) — may feel stylistically incoherent`)
    score -= 15
  }

  return {
    score: Math.max(0, score),
    avg, min: Math.round(min), max: Math.round(max), range,
    jumps, issues,
  }
}

// ─── Vibe ─────────────────────────────────────────────────────────────────────

function analyseVibe(enriched) {
  const avgE  = enriched.reduce((s, t) => s + t.audioFeatures.energy, 0) / enriched.length
  const avgV  = enriched.reduce((s, t) => s + t.audioFeatures.valence, 0) / enriched.length
  const avgT  = enriched.reduce((s, t) => s + t.audioFeatures.tempo, 0) / enriched.length
  const avgD  = enriched.reduce((s, t) => s + t.audioFeatures.danceability, 0) / enriched.length

  let character, description
  if      (avgE > 0.75 && avgV > 0.60) { character = 'Euphoric';    description = 'High energy + positive — peak-time, euphoric party vibes' }
  else if (avgE > 0.75 && avgV < 0.40) { character = 'Dark & Hard'; description = 'High energy + dark — industrial, hard techno, or rave intensity' }
  else if (avgE > 0.75)                { character = 'Driving';     description = 'High energy, neutral tone — functional, relentless floor-filling' }
  else if (avgE > 0.55 && avgV > 0.55) { character = 'Groovy';      description = 'Mid energy + positive — house, funky, feel-good dancefloor' }
  else if (avgE > 0.55 && avgV < 0.40) { character = 'Hypnotic';    description = 'Mid energy + dark — deep, hypnotic, melodic techno or minimal' }
  else if (avgE < 0.45 && avgV > 0.55) { character = 'Warm';        description = 'Lower energy + bright — sunset set, warm-up, or closing scene' }
  else                                  { character = 'Melancholic'; description = 'Lower energy + dark — atmospheric, introspective, or deep listening' }

  return {
    score: 80,  // Vibe has no "wrong" — just characterise it
    character, description,
    avgEnergy: avgE, avgValence: avgV, avgTempo: Math.round(avgT), avgDance: avgD,
  }
}

// ─── Recommendations ──────────────────────────────────────────────────────────

function buildRecommendations(energy, harmonic, bpm, allTracks, enriched) {
  const recs = []
  const setSeeds = enriched.slice(0, 5).map(t => t.id)

  // Harmonic clashes
  for (const c of harmonic.clashes) {
    const midBpm = Math.round((c.trackA.audioFeatures.tempo + c.trackB.audioFeatures.tempo) / 2)
    const midEnergy = (c.trackA.audioFeatures.energy + c.trackB.audioFeatures.energy) / 2
    recs.push({
      priority: 'high', type: 'add_bridge', position: c.position,
      title: `Insert a harmonic bridge — tracks ${c.position + 1} & ${c.position + 2}`,
      detail: `"${c.trackA.name}" (${c.fromKey}) clashes with "${c.trackB.name}" (${c.toKey}). Drop in a track in ${c.fromKey} or an adjacent key at around ${midBpm} BPM.`,
      action: { type: 'bridge', seedIds: [c.trackA.id, c.trackB.id], target: { targetBpm: midBpm, targetEnergy: midEnergy, targetKey: c.fromKey } },
    })
  }

  // Large BPM jumps
  for (const j of bpm.jumps.filter(j => j.delta > 18)) {
    const midBpm = Math.round((j.from + j.to) / 2)
    const midEnergy = (j.trackA.audioFeatures.energy + j.trackB.audioFeatures.energy) / 2
    recs.push({
      priority: 'high', type: 'add_bridge', position: j.position,
      title: `Insert a tempo bridge — tracks ${j.position + 1} & ${j.position + 2}`,
      detail: `${j.delta} BPM jump from "${j.trackA.name}" (${j.from} BPM) to "${j.trackB.name}" (${j.to} BPM). A track near ${midBpm} BPM would ease this shift.`,
      action: { type: 'bridge', seedIds: [j.trackA.id, j.trackB.id], target: { targetBpm: midBpm, targetEnergy: midEnergy, targetKey: j.trackA.camelotCode ?? null } },
    })
  }

  // Sudden energy drops
  for (const d of energy.drops.slice(0, 2)) {
    const midBpm = Math.round((d.trackA.audioFeatures.tempo + d.trackB.audioFeatures.tempo) / 2)
    const midEnergy = (d.trackA.audioFeatures.energy + d.trackB.audioFeatures.energy) / 2
    recs.push({
      priority: 'medium', type: 'add_bridge', position: d.position,
      title: `Cushion the energy drop — tracks ${d.position + 1} & ${d.position + 2}`,
      detail: `"${d.trackA.name}" drops ${pct(d.drop)} to "${d.trackB.name}". A transition track around ${pct(midEnergy)} energy makes this feel intentional.`,
      action: { type: 'bridge', seedIds: [d.trackA.id, d.trackB.id], target: { targetBpm: midBpm, targetEnergy: midEnergy, targetKey: d.trackA.camelotCode ?? null } },
    })
  }

  // Opening too high
  if (energy.opening > 0.78) {
    recs.push({
      priority: 'medium', type: 'add_track', position: 0,
      title: 'Add a softer opener before track 1',
      detail: `Set detonates at ${pct(energy.opening)} energy — no headroom to build. A 45–60% intro track creates tension before the main push.`,
      action: { type: 'search', seedIds: setSeeds, target: { targetBpm: bpm.avg, targetEnergy: 0.50, targetKey: enriched[0]?.camelotCode ?? null } },
    })
  }

  // No climax
  if (energy.max < 0.65) {
    const idealPos = Math.floor(allTracks.length * 0.6) + 1
    recs.push({
      priority: 'high', type: 'add_track', position: idealPos,
      title: `Set needs a peak — add a high-energy track around position ${idealPos}`,
      detail: `Max energy only hits ${pct(energy.max)}. A 75–90% track around the 60% mark creates the climax a dancefloor needs.`,
      action: { type: 'search', seedIds: setSeeds, target: { targetBpm: bpm.avg, targetEnergy: 0.85, targetKey: null } },
    })
  }

  // Peak too early
  if (energy.shape === 'peak-early' && enriched.length > 3) {
    recs.push({
      priority: 'medium', type: 'reorder', position: energy.peakIdx,
      title: `Move "${energy.peakTrackName}" later in the set`,
      detail: `Peak at track ${energy.peakIdx + 1} is too early. Moving it to around track ${Math.floor(enriched.length * 0.6) + 1} builds a proper arc.`,
      action: { type: 'reorder' },
    })
  }

  // No wind-down
  if (energy.closing > 0.70 && allTracks.length >= 3) {
    recs.push({
      priority: 'low', type: 'add_track', position: allTracks.length,
      title: 'Add a wind-down closer',
      detail: `Set ends at ${pct(energy.closing)} — no resolution. One or two 35–55% energy tracks let the crowd breathe.`,
      action: { type: 'search', seedIds: enriched.slice(-3).map(t => t.id), target: { targetBpm: bpm.avg, targetEnergy: 0.42, targetKey: enriched[enriched.length - 1]?.camelotCode ?? null } },
    })
  }

  // Flat energy
  if (energy.shape === 'flat') {
    recs.push({
      priority: 'high', type: 'add_track', position: Math.floor(allTracks.length * 0.55),
      title: 'Inject a high-energy peak moment',
      detail: 'Energy barely changes throughout. Add a high-energy track around the 55% mark for a climax, then let it breathe again.',
      action: { type: 'search', seedIds: setSeeds, target: { targetBpm: bpm.avg, targetEnergy: 0.88, targetKey: null } },
    })
  }

  const order = { high: 0, medium: 1, low: 2 }
  return recs.sort((a, b) => order[a.priority] - order[b.priority])
}

// ─── Strengths ────────────────────────────────────────────────────────────────

function buildStrengths(energy, harmonic, bpm, vibe) {
  const s = []

  if (harmonic.clashes.length === 0)
    s.push('All harmonic transitions are clean — no key clashes detected')

  if (bpm.jumps.length === 0)
    s.push(`Smooth BPM flow — tempo stays in the ${bpm.min}–${bpm.max} BPM range throughout`)
  else if (bpm.jumps.every(j => j.delta <= 18))
    s.push('BPM changes are manageable — no sudden jarring tempo shifts')

  if (energy.shape === 'mountain')
    s.push(`Classic mountain arc — builds to a ${pct(energy.max)} peak at track ${energy.peakIdx + 1} then resolves`)

  if (energy.max > 0.78 && energy.opening < 0.68)
    s.push(`Strong ${pct(energy.max)} peak at track ${energy.peakIdx + 1} with good room to build`)

  if (energy.opening >= 0.38 && energy.opening <= 0.65)
    s.push(`Well-judged opening energy (${pct(energy.opening)}) — creates tension before the build`)

  if (energy.closing < 0.50 && energy.max > 0.65)
    s.push(`Set resolves well — closes at ${pct(energy.closing)} after the peak`)

  if (harmonic.uniqueKeys <= 3 && harmonic.dominantKey)
    s.push(`Tight harmonic focus — set stays in ${harmonic.dominantKey} territory`)

  if (harmonic.goodTransitions.length > harmonic.clashes.length + 1)
    s.push(`${harmonic.goodTransitions.length} perfect harmonic transitions`)

  return s
}

// ─── Narrative summary ────────────────────────────────────────────────────────

function buildSummary(score, energy, harmonic, bpm, vibe) {
  const parts = []

  if (score >= 85)
    parts.push(`A well-constructed ${vibe.avgTempo} BPM set — the flow feels intentional and the crowd will feel it.`)
  else if (score >= 70)
    parts.push(`Solid ${vibe.avgTempo} BPM set with good bones. A few rough edges to smooth out.`)
  else if (score >= 55)
    parts.push(`This ${vibe.avgTempo} BPM set has potential but needs structural work before it's ready.`)
  else
    parts.push(`This set has significant flow issues that will likely be felt on the dancefloor.`)

  if (energy.shape === 'mountain')
    parts.push(`Energy arc is solid — peaks at ${pct(energy.max)} around track ${energy.peakIdx + 1} then winds down.`)
  else if (energy.shape === 'flat')
    parts.push(`The energy is flat throughout — it lacks the tension and release a dancefloor demands.`)
  else if (energy.shape === 'peak-early')
    parts.push(`Set peaks too early at track ${energy.peakIdx + 1} and loses momentum from there.`)
  else if (energy.shape === 'plateau')
    parts.push(`Energy stays high with no resolution — it'll feel relentless with no breathing room.`)

  if (harmonic.clashes.length === 0)
    parts.push(`Harmonic transitions are clean throughout.`)
  else if (harmonic.clashes.length === 1)
    parts.push(`One harmonic clash at track ${harmonic.clashes[0].position + 1}→${harmonic.clashes[0].position + 2} needs fixing.`)
  else
    parts.push(`${harmonic.clashes.length} harmonic clashes create jarring moments that will be audible.`)

  return parts.join(' ')
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function pct(val) {
  return `${Math.round(val * 100)}%`
}
