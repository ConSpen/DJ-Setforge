/**
 * suggestions.js — set intelligence: gap detection, flow scoring, sequence
 * optimisation, candidate scoring, and discovery query generation.
 *
 * No API calls here — pure computation on track data.
 * API orchestration lives in SuggestionsPanel.
 */

import { checkCompatibility } from './camelot'

// ─── Gap detection ────────────────────────────────────────────────────────────

/**
 * Scan consecutive track pairs for harmonic clashes, BPM jumps, and
 * energy spikes/drops. Returns an array of gap objects, one per problem pair.
 *
 * Each gap has:
 *   position   {number}  — index of the first track in the pair
 *   trackA     {object}  — the outgoing track
 *   trackB     {object}  — the incoming track
 *   issues     {array}   — [{type, severity, label}]
 *   target     {object}  — ideal bridge track profile (BPM/energy/key midpoint)
 */
export function detectGaps(tracks) {
  const gaps = []

  for (let i = 0; i < tracks.length - 1; i++) {
    const a = tracks[i]
    const b = tracks[i + 1]
    if (!a.audioFeatures || !b.audioFeatures) continue

    const issues = []

    // Harmonic compatibility
    const compat = checkCompatibility(a.camelotCode, b.camelotCode)
    if (compat === 'clash') {
      issues.push({
        type:     'clash',
        severity: 'high',
        label:    `Harmonic clash — ${a.camelotCode} → ${b.camelotCode}`,
      })
    }

    // BPM jump
    const bpmDelta = Math.abs(b.audioFeatures.tempo - a.audioFeatures.tempo)
    if (bpmDelta > 14) {
      issues.push({
        type:     'bpm',
        severity: bpmDelta > 25 ? 'high' : 'medium',
        label:    `BPM jump — ${Math.round(a.audioFeatures.tempo)} → ${Math.round(b.audioFeatures.tempo)} (Δ${Math.round(bpmDelta)})`,
      })
    }

    // Energy spike or drop
    const energyDelta = b.audioFeatures.energy - a.audioFeatures.energy
    if (Math.abs(energyDelta) > 0.22) {
      const dir = energyDelta > 0 ? 'spike' : 'drop'
      issues.push({
        type:     dir,
        severity: Math.abs(energyDelta) > 0.38 ? 'high' : 'medium',
        label:    `Energy ${dir} — ${Math.round(a.audioFeatures.energy * 100)}% → ${Math.round(b.audioFeatures.energy * 100)}%`,
      })
    }

    if (issues.length > 0) {
      gaps.push({
        position: i,
        trackA:   a,
        trackB:   b,
        issues,
        // Bridge target: midpoint values, keyed off the outgoing track
        target: {
          targetBpm:    (a.audioFeatures.tempo + b.audioFeatures.tempo) / 2,
          targetEnergy: (a.audioFeatures.energy + b.audioFeatures.energy) / 2,
          targetKey:    a.camelotCode ?? null,
          seedIds:      [a.id, b.id],
        },
      })
    }
  }

  return gaps
}

// ─── Set flow score ───────────────────────────────────────────────────────────

/**
 * Score the overall flow of the set from 0–100.
 * Penalises harmonic clashes, large BPM jumps, and abrupt energy changes.
 */
export function scoreSetFlow(tracks) {
  const enriched = tracks.filter(t => t.audioFeatures)
  if (enriched.length < 2) return enriched.length === 1 ? 85 : 100

  let penalty = 0
  const maxPenalty = (enriched.length - 1) * 55

  for (let i = 0; i < enriched.length - 1; i++) {
    const a = enriched[i]
    const b = enriched[i + 1]

    const compat = checkCompatibility(a.camelotCode, b.camelotCode)
    if (compat === 'clash')       penalty += 30
    else if (compat === 'good')   penalty += 5

    const bpmDelta = Math.abs(b.audioFeatures.tempo - a.audioFeatures.tempo)
    if (bpmDelta > 25)      penalty += 20
    else if (bpmDelta > 15) penalty += 10
    else if (bpmDelta > 8)  penalty += 3

    const eDelta = Math.abs(b.audioFeatures.energy - a.audioFeatures.energy)
    if (eDelta > 0.4)       penalty += 15
    else if (eDelta > 0.25) penalty += 8
    else if (eDelta > 0.15) penalty += 3
  }

  return Math.max(0, Math.round(100 - (penalty / maxPenalty) * 100))
}

// ─── Sequence optimiser ───────────────────────────────────────────────────────

/**
 * Greedy nearest-neighbour sequence optimiser.
 * Tries every track as a starting point, keeps the ordering with the highest
 * flow score. O(N²) — fast enough for any realistic DJ set size.
 *
 * Returns { reordered, score, originalScore } or null if no improvement found.
 */
export function optimizeSequence(tracks) {
  if (tracks.length < 3) return null

  const originalScore = scoreSetFlow(tracks)
  let bestOrder = tracks
  let bestScore  = originalScore

  for (let start = 0; start < tracks.length; start++) {
    const remaining = [...tracks]
    const order     = [remaining.splice(start, 1)[0]]

    while (remaining.length > 0) {
      const last = order[order.length - 1]
      let bestIdx = 0, bestPair = -Infinity

      for (let j = 0; j < remaining.length; j++) {
        const s = _pairScore(last, remaining[j])
        if (s > bestPair) { bestPair = s; bestIdx = j }
      }
      order.push(remaining.splice(bestIdx, 1)[0])
    }

    const s = scoreSetFlow(order)
    if (s > bestScore) { bestScore = s; bestOrder = order }
  }

  if (bestScore <= originalScore + 3) return null  // negligible improvement
  return { reordered: bestOrder, score: bestScore, originalScore }
}

function _pairScore(a, b) {
  if (!a.audioFeatures || !b.audioFeatures) return 30
  const compat = checkCompatibility(a.camelotCode, b.camelotCode)
  const keyScore    = compat === 'perfect' ? 50 : compat === 'good' ? 35 : compat === null ? 20 : 0
  const bpmScore    = Math.max(0, 30 - Math.abs(a.audioFeatures.tempo - b.audioFeatures.tempo) * 1.2)
  const energyScore = Math.max(0, 20 - Math.abs(a.audioFeatures.energy - b.audioFeatures.energy) * 80)
  return keyScore + bpmScore + energyScore
}

// ─── Candidate scoring ────────────────────────────────────────────────────────

/**
 * Score a candidate track against a target profile (0–100).
 * BPM fit 40% / energy fit 40% / key compatibility 20%.
 */
export function scoreTrack(track, target) {
  if (!track.audioFeatures) return 40

  const bpmScore    = Math.max(0, 1 - Math.abs(track.audioFeatures.tempo - target.targetBpm) / 25) * 40
  const energyScore = Math.max(0, 1 - Math.abs(track.audioFeatures.energy - target.targetEnergy) / 0.3) * 40

  let keyScore = 10
  if (target.targetKey && track.camelotCode) {
    const compat = checkCompatibility(track.camelotCode, target.targetKey)
    if (compat === 'perfect')   keyScore = 20
    else if (compat === 'good') keyScore = 14
    else                        keyScore = 4
  }

  return Math.round(bpmScore + energyScore + keyScore)
}

// ─── Discovery query builder ──────────────────────────────────────────────────

/**
 * Infer Spotify genre search terms from the set's audio characteristics.
 * Returns an array of query strings to search in parallel.
 *
 * This is how we break out of the "same artist" bubble — by searching for
 * the genre and energy level directly, which surfaces less-known tracks.
 */
export function inferGenreQueries(tracks) {
  const enriched = tracks.filter(t => t.audioFeatures)
  if (!enriched.length) return ['electronic', 'dance music']

  const avgBpm    = enriched.reduce((s, t) => s + t.audioFeatures.tempo, 0) / enriched.length
  const avgEnergy = enriched.reduce((s, t) => s + t.audioFeatures.energy, 0) / enriched.length
  const avgVal    = enriched.reduce((s, t) => s + t.audioFeatures.valence, 0) / enriched.length
  const avgDance  = enriched.reduce((s, t) => s + t.audioFeatures.danceability, 0) / enriched.length

  // Infer a primary and secondary genre label
  let primary, secondary, tertiary

  if (avgBpm >= 155) {
    primary = 'drum and bass'; secondary = 'liquid dnb'; tertiary = 'neurofunk'
  } else if (avgBpm >= 145) {
    primary = avgEnergy > 0.75 ? 'hard techno' : 'trance'
    secondary = 'psytrance'; tertiary = 'schranz'
  } else if (avgBpm >= 135) {
    primary = avgEnergy > 0.72 ? 'techno' : 'melodic techno'
    secondary = 'dark techno'; tertiary = 'industrial techno'
  } else if (avgBpm >= 128) {
    primary = avgEnergy > 0.65 ? 'tech house' : 'progressive house'
    secondary = avgDance > 0.7 ? 'afro house' : 'deep techno'
    tertiary  = 'minimal techno'
  } else if (avgBpm >= 122) {
    primary = avgVal > 0.5 ? 'tropical house' : 'deep house'
    secondary = 'melodic house'; tertiary = 'organic house'
  } else if (avgBpm >= 110) {
    primary = avgVal > 0.55 ? 'nu disco' : 'downtempo'
    secondary = 'electronica'; tertiary = 'indie dance'
  } else if (avgBpm >= 90) {
    primary = 'lo-fi hip hop'; secondary = 'trip hop'; tertiary = 'future beats'
  } else {
    primary = 'ambient'; secondary = 'chillout'; tertiary = 'drone'
  }

  // Add a key-tonal qualifier for the primary search to surface harmonically
  // similar tracks (e.g. "melodic techno minor" or "deep house major")
  const dominantMode = enriched
    .map(t => t.camelotCode?.slice(-1))
    .filter(Boolean)
    .reduce((acc, m) => { acc[m] = (acc[m] ?? 0) + 1; return acc }, {})

  const tonal = (dominantMode['A'] ?? 0) > (dominantMode['B'] ?? 0) ? 'minor' : 'major'

  return [
    `${primary} ${tonal}`,   // genre + tonal feel — often surfaces deep cuts
    secondary,
    tertiary,
    `${primary} underground`,  // "underground" shifts results toward less popular tracks
  ]
}

/**
 * Build the "next track" target profile from the current set state.
 */
export function buildNextTarget(tracks) {
  const enriched = tracks.filter(t => t.audioFeatures)
  const avgBpm    = enriched.length
    ? Math.round(enriched.reduce((s, t) => s + t.audioFeatures.tempo, 0) / enriched.length)
    : 128
  const avgEnergy = enriched.length
    ? enriched.reduce((s, t) => s + t.audioFeatures.energy, 0) / enriched.length
    : 0.6

  const last = [...enriched].pop()
  return {
    targetBpm:    last?.audioFeatures?.tempo   ?? avgBpm,
    targetEnergy: last?.audioFeatures?.energy  ?? avgEnergy,
    targetKey:    tracks[tracks.length - 1]?.camelotCode ?? null,
    seedIds:      tracks.slice(-3).map(t => t.id),
    avgBpm,
    avgEnergy,
  }
}
