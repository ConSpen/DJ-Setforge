/**
 * SuggestionsPanel — intelligent set assistant with three capabilities:
 *
 * 1. FLOW ANALYSIS  (always-on, no API calls)
 *    Scores the current set 0–100 and flags harmonic clashes, BPM jumps,
 *    and energy spikes between consecutive tracks.
 *
 * 2. GAP BRIDGING  (per-gap, on demand)
 *    For each detected gap, seeds ReccoBeats /recommendation with both
 *    adjacent tracks and returns scored bridge candidates.
 *
 * 3. DISCOVER  (on demand)
 *    Seeds ReccoBeats /recommendation with the whole set, runs 4 parallel
 *    Spotify genre searches (inferred from BPM/energy/key), merges and
 *    deduplicates all candidates, enriches with ReccoBeats audio features,
 *    and scores against the set's "next track" target profile.
 *    Surfaces genuinely similar but less-known tracks.
 *
 * 4. SEQUENCE OPTIMISER  (on demand, purely local)
 *    Greedy nearest-neighbour reorder. Shows before/after flow score and
 *    lets the user apply the new order with one click.
 */

import { useState, useMemo, useCallback } from 'react'
import { searchTracks, getTracksByIds }    from '../utils/spotify'
import { getRecommendationsRaw, getAudioFeaturesByRbId } from '../utils/reccobeats'
import { getCamelotCode, getCamelotColor, checkCompatibility } from '../utils/camelot'
import {
  detectGaps, scoreSetFlow, optimizeSequence,
  scoreTrack, inferGenreQueries, buildNextTarget,
} from '../utils/suggestions'

// ─── Main component ────────────────────────────────────────────────────────────

export default function SuggestionsPanel({
  tracks, token, onAdd, onReorder, addingTrackId, setTracks,
}) {
  const existingIds = useMemo(() => new Set(setTracks.map(t => t.id)), [setTracks])

  // Computed locally — no loading state needed
  const gaps         = useMemo(() => detectGaps(tracks), [tracks])
  const flowScore    = useMemo(() => scoreSetFlow(tracks), [tracks])
  const optimized    = useMemo(() => optimizeSequence(tracks), [tracks])
  const enrichedCount = useMemo(() => tracks.filter(t => t.audioFeatures).length, [tracks])

  // Discover section
  const [discoverStatus, setDiscoverStatus] = useState('idle')
  const [suggestions,    setSuggestions]    = useState([])

  // Bridge sections — keyed by gap position
  const [bridgeStatus, setBridgeStatus] = useState({})  // { [pos]: 'idle'|'loading'|'done'|'error' }
  const [bridges,      setBridges]      = useState({})  // { [pos]: Track[] }

  // ── Discover handler ────────────────────────────────────────────────────────

  const handleDiscover = useCallback(async () => {
    setDiscoverStatus('loading')
    setSuggestions([])

    try {
      const target  = buildNextTarget(tracks)
      const seedIds = tracks.map(t => t.id).slice(0, 5)

      // Run in parallel: ReccoBeats similarity recs + 4 genre Spotify searches
      const genreQueries = inferGenreQueries(tracks)

      const [rbRaw, ...genreResults] = await Promise.allSettled([
        getRecommendationsRaw(seedIds, 20),
        ...genreQueries.map(q => searchTracks(q, token)),
      ])

      // Merge all candidates, filter already-in-set
      const candidateMap = new Map()

      // ReccoBeats recommendations: extract Spotify ID from href
      if (rbRaw.status === 'fulfilled') {
        for (const rec of rbRaw.value) {
          const spotifyId = rec.href?.split('/').pop()
          if (spotifyId && !existingIds.has(spotifyId) && !candidateMap.has(spotifyId)) {
            candidateMap.set(spotifyId, { _rbRec: rec, id: spotifyId })
          }
        }
      }

      // Genre Spotify searches
      for (const result of genreResults) {
        if (result.status !== 'fulfilled') continue
        for (const t of result.value) {
          if (!existingIds.has(t.id) && !candidateMap.has(t.id)) {
            candidateMap.set(t.id, t)
          }
        }
      }

      // Hydrate ReccoBeats recs with Spotify metadata (album art etc.)
      const rbOnlyIds = [...candidateMap.values()]
        .filter(t => t._rbRec && !t.coverUrl)
        .map(t => t.id)

      let spotifyMeta = {}
      if (rbOnlyIds.length) {
        try {
          const sp = await getTracksByIds(rbOnlyIds, token)
          for (const t of sp) spotifyMeta[t.id] = t
        } catch { /* album art is optional */ }
      }

      // Take up to 20 candidates and enrich with audio features
      const candidates = [...candidateMap.values()].slice(0, 20)

      const enriched = await Promise.allSettled(
        candidates.map(async (c) => {
          const spData = spotifyMeta[c.id] ?? c

          let audioFeatures = c.audioFeatures ?? null
          let camelotCode   = c.camelotCode   ?? null

          if (!audioFeatures) {
            try {
              // If we have a ReccoBeats UUID from the rec, use the fast path
              const rbId = c._rbRec?.id
              const features = rbId
                ? await getAudioFeaturesByRbId(rbId)
                : null
              if (features) {
                audioFeatures = features
                camelotCode   = getCamelotCode(features.key, features.mode)
              }
            } catch { /* no features — still show the track */ }
          }

          return {
            id:           c.id,
            uri:          c.uri ?? `spotify:track:${c.id}`,
            name:         spData.name  ?? c._rbRec?.trackTitle ?? 'Unknown',
            artist:       spData.artist ?? c._rbRec?.artists?.map(a => a.name).join(', ') ?? '',
            album:        spData.album  ?? '',
            coverUrl:     spData.coverUrl ?? null,
            audioFeatures,
            camelotCode,
          }
        })
      )

      const results = enriched
        .filter(r => r.status === 'fulfilled')
        .map(r => r.value)

      // Score and sort
      const scored = results
        .map(t => ({ ...t, _score: scoreTrack(t, target) }))
        .sort((a, b) => b._score - a._score)
        .slice(0, 10)

      setSuggestions(scored)
      setDiscoverStatus('done')
    } catch (err) {
      console.error('[SetForge] Discover error:', err)
      setDiscoverStatus('error')
    }
  }, [tracks, token, existingIds])

  // ── Bridge handler ──────────────────────────────────────────────────────────

  const handleFindBridge = useCallback(async (gap) => {
    const pos = gap.position
    setBridgeStatus(prev => ({ ...prev, [pos]: 'loading' }))

    try {
      const seeds  = [gap.trackA.id, gap.trackB.id].filter(Boolean)
      const rbRaw  = await getRecommendationsRaw(seeds, 15)

      // Hydrate with Spotify metadata
      const spotifyIds = rbRaw.map(r => r.href?.split('/').pop()).filter(Boolean)
      let spotifyMeta  = {}
      try {
        const sp = await getTracksByIds(spotifyIds, token)
        for (const t of sp) spotifyMeta[t.id] = t
      } catch {}

      // Enrich with features
      const enriched = await Promise.allSettled(
        rbRaw.map(async (rec) => {
          const spotifyId = rec.href?.split('/').pop()
          if (!spotifyId || existingIds.has(spotifyId)) return null

          let audioFeatures = null, camelotCode = null
          try {
            const features = await getAudioFeaturesByRbId(rec.id)
            audioFeatures  = features
            camelotCode    = getCamelotCode(features.key, features.mode)
          } catch {}

          const sp = spotifyMeta[spotifyId]
          return {
            id:           spotifyId,
            uri:          `spotify:track:${spotifyId}`,
            name:         sp?.name   ?? rec.trackTitle ?? 'Unknown',
            artist:       sp?.artist ?? rec.artists?.map(a => a.name).join(', ') ?? '',
            album:        sp?.album  ?? '',
            coverUrl:     sp?.coverUrl ?? null,
            audioFeatures,
            camelotCode,
          }
        })
      )

      const results = enriched
        .filter(r => r.status === 'fulfilled' && r.value)
        .map(r => r.value)
        .map(t => ({ ...t, _score: scoreTrack(t, gap.target) }))
        .sort((a, b) => b._score - a._score)
        .slice(0, 5)

      setBridges(prev => ({ ...prev, [pos]: results }))
      setBridgeStatus(prev => ({ ...prev, [pos]: 'done' }))
    } catch (err) {
      console.error('[SetForge] Bridge error:', err)
      setBridgeStatus(prev => ({ ...prev, [pos]: 'error' }))
    }
  }, [token, existingIds])

  // ── Render ──────────────────────────────────────────────────────────────────

  const scoreColor =
    flowScore >= 80 ? 'text-green-400' :
    flowScore >= 60 ? 'text-yellow-400' :
    'text-red-400'

  return (
    <div className="mt-5 space-y-5">

      {/* ── Flow Analysis ──────────────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            Set Analysis
          </p>
          <span className={`text-xs font-bold ${scoreColor}`}>
            Flow {flowScore}%
          </span>
        </div>

        {enrichedCount < 2 ? (
          <p className="text-xs text-slate-600">
            Add 2+ tracks with audio data to see flow analysis.
          </p>
        ) : gaps.length === 0 ? (
          <p className="text-xs text-green-500/70">
            ✓ Clean transitions — no major clashes detected.
          </p>
        ) : (
          <div className="space-y-3">
            {gaps.map((gap) => (
              <GapCard
                key={gap.position}
                gap={gap}
                bridgeStatus={bridgeStatus[gap.position] ?? 'idle'}
                bridgeTracks={bridges[gap.position] ?? []}
                onFindBridge={() => handleFindBridge(gap)}
                onAdd={onAdd}
                addingTrackId={addingTrackId}
                existingIds={existingIds}
              />
            ))}
          </div>
        )}

        {/* Sequence optimiser */}
        {optimized && (
          <div className="mt-3 bg-slate-800/50 rounded-lg px-4 py-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-white">Better order found</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Flow {optimized.originalScore}% → {optimized.score}%
                </p>
              </div>
              <button
                onClick={() => onReorder(optimized.reordered)}
                className="text-xs bg-green-500 hover:bg-green-400 text-black font-semibold px-3 py-1.5 rounded-lg transition-colors"
              >
                Apply order
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ── Discover ──────────────────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            Discover
          </p>
          <button
            onClick={handleDiscover}
            disabled={discoverStatus === 'loading'}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white disabled:opacity-50 transition-colors"
          >
            {discoverStatus === 'loading' ? (
              <span className="animate-pulse text-green-500">Searching…</span>
            ) : (
              <>
                <span className="text-green-500 text-sm">✦</span>
                {discoverStatus === 'idle' ? 'Find tracks' : 'Refresh'}
              </>
            )}
          </button>
        </div>

        {discoverStatus === 'idle' && (
          <p className="text-xs text-slate-600">
            Similarity search + genre discovery based on your set's BPM, energy & key
          </p>
        )}
        {discoverStatus === 'error' && (
          <p className="text-xs text-red-400">Discovery failed — check your connection.</p>
        )}
        {discoverStatus === 'done' && suggestions.length === 0 && (
          <p className="text-xs text-slate-600">No new tracks found.</p>
        )}
        {suggestions.length > 0 && (
          <div className="space-y-1.5">
            {suggestions.map(track => (
              <CandidateCard
                key={track.id}
                track={track}
                score={track._score}
                onAdd={onAdd}
                isAdding={addingTrackId === track.id}
                isInSet={existingIds.has(track.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

// ─── Gap card ─────────────────────────────────────────────────────────────────

function GapCard({ gap, bridgeStatus, bridgeTracks, onFindBridge, onAdd, addingTrackId, existingIds }) {
  const severityColor = gap.issues.some(i => i.severity === 'high')
    ? 'border-red-900/60 bg-red-950/20'
    : 'border-amber-900/60 bg-amber-950/20'

  return (
    <div className={`rounded-lg border p-3 ${severityColor}`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-slate-300 font-medium truncate">
            Track {gap.position + 1} → {gap.position + 2}
          </p>
          <div className="flex flex-wrap gap-1 mt-1">
            {gap.issues.map((issue, i) => (
              <span
                key={i}
                className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                  issue.severity === 'high'
                    ? 'bg-red-900/50 text-red-400'
                    : 'bg-amber-900/50 text-amber-400'
                }`}
              >
                {issue.label}
              </span>
            ))}
          </div>
        </div>

        <button
          onClick={onFindBridge}
          disabled={bridgeStatus === 'loading'}
          className="flex-shrink-0 text-[11px] text-slate-400 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {bridgeStatus === 'loading'
            ? <span className="animate-pulse">Searching…</span>
            : bridgeStatus === 'done'
            ? 'Refresh'
            : 'Find bridge ↓'}
        </button>
      </div>

      {/* Bridge tracks */}
      {bridgeStatus === 'done' && bridgeTracks.length === 0 && (
        <p className="text-[11px] text-slate-600 mt-1">No bridge candidates found.</p>
      )}
      {bridgeTracks.length > 0 && (
        <div className="space-y-1 mt-2">
          {bridgeTracks.map(track => (
            <CandidateCard
              key={track.id}
              track={track}
              score={track._score}
              compact
              onAdd={onAdd}
              isAdding={addingTrackId === track.id}
              isInSet={existingIds.has(track.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Candidate card ───────────────────────────────────────────────────────────

function CandidateCard({ track, score, compact = false, onAdd, isAdding, isInSet }) {
  const scoreColor =
    score >= 75 ? 'text-green-400' :
    score >= 50 ? 'text-yellow-400' :
    'text-slate-500'

  return (
    <div className={`flex items-center gap-2.5 rounded-lg px-3 transition-colors group
      ${compact ? 'py-1.5 bg-slate-900/50' : 'py-2 bg-slate-800/40 hover:bg-slate-800/70'}`}
    >
      {/* Album art */}
      {!compact && (
        <div className="flex-shrink-0 w-9 h-9 rounded overflow-hidden bg-slate-700">
          {track.coverUrl
            ? <img src={track.coverUrl} alt="" className="w-full h-full object-cover" />
            : <div className="w-full h-full flex items-center justify-center text-slate-600 text-xs">♪</div>
          }
        </div>
      )}

      {/* Name + artist */}
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-medium truncate leading-tight">{track.name}</p>
        <p className="text-slate-500 text-xs truncate">{track.artist}</p>
      </div>

      {/* BPM */}
      {track.audioFeatures?.tempo && (
        <span className="flex-shrink-0 text-xs text-slate-400 font-mono">
          {Math.round(track.audioFeatures.tempo)}
        </span>
      )}

      {/* Camelot key */}
      {track.camelotCode && (
        <span
          className="flex-shrink-0 text-xs font-bold px-1.5 py-0.5 rounded"
          style={{
            color: getCamelotColor(track.camelotCode),
            backgroundColor: getCamelotColor(track.camelotCode) + '22',
          }}
        >
          {track.camelotCode}
        </span>
      )}

      {/* Score */}
      <span className={`flex-shrink-0 text-xs font-semibold w-8 text-right ${scoreColor}`}>
        {score}%
      </span>

      {/* Add */}
      <button
        onClick={() => onAdd(track)}
        disabled={isAdding || isInSet}
        className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm transition-all
          bg-slate-700 hover:bg-green-500 disabled:opacity-40 disabled:cursor-not-allowed
          text-slate-300 hover:text-black"
      >
        {isInSet ? '✓' : isAdding ? '…' : '+'}
      </button>
    </div>
  )
}
