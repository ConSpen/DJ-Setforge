/**
 * SetAnalysisModal — full DJ set analysis report.
 *
 * Triggered by "Analyse Set" button. Runs the analysis engine synchronously
 * (pure computation, no API calls) and displays:
 *
 *   • Overall score + grade + narrative summary
 *   • Four dimension cards: Energy Arc, Harmonic Flow, BPM Flow, Vibe
 *   • Prioritised recommendations — each auto-fetches real track suggestions
 *   • Strengths (what's working)
 */

import { useMemo, useState, useEffect, useCallback } from 'react'
import { analyseSet }                 from '../utils/analyser'
import { getEnrichedRecommendations } from '../utils/reccobeats'
import { scoreTrack }                 from '../utils/suggestions'

// ─── Modal shell ──────────────────────────────────────────────────────────────

export default function SetAnalysisModal({ tracks, onClose, onReorder, token, onAdd, addingTrackId }) {
  const report = useMemo(() => analyseSet(tracks), [tracks])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-[#0f172a] border border-slate-800 rounded-2xl shadow-2xl">

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#0f172a] border-b border-slate-800">
          <h2 className="text-base font-bold tracking-tight text-white">Set Analysis</h2>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-white transition-colors text-xl leading-none"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-6">

          {!report.canAnalyse ? (
            <p className="text-slate-400 text-sm">{report.reason}</p>
          ) : (
            <>
              {/* Score + summary */}
              <ScoreBlock report={report} />

              {/* Dimension cards */}
              <div className="grid grid-cols-2 gap-3">
                <DimensionCard
                  label="Energy Arc"
                  score={report.energy.score}
                  detail={report.energy.shapeLabel}
                  issues={report.energy.issues}
                />
                <DimensionCard
                  label="Harmonic Flow"
                  score={report.harmonic.score}
                  detail={`${report.harmonic.uniqueKeys} keys · ${report.harmonic.tonal} · ${report.harmonic.dominantKey ?? '—'} dominant`}
                  issues={report.harmonic.issues}
                />
                <DimensionCard
                  label="BPM Flow"
                  score={report.bpm.score}
                  detail={`${report.bpm.min}–${report.bpm.max} BPM · avg ${report.bpm.avg}`}
                  issues={report.bpm.issues}
                />
                <DimensionCard
                  label={`Vibe — ${report.vibe.character}`}
                  score={null}
                  detail={report.vibe.description}
                  issues={[]}
                  isVibe
                  avgEnergy={report.vibe.avgEnergy}
                  avgValence={report.vibe.avgValence}
                />
              </div>

              {/* Sequence optimiser */}
              {report.optimized && (
                <section>
                  <SectionLabel>Better Sequence Found</SectionLabel>
                  <div className="bg-slate-800/50 rounded-lg px-4 py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-white text-sm font-medium">
                        Reordering improves flow score
                      </p>
                      <p className="text-slate-400 text-xs mt-0.5">
                        {report.optimized.originalScore}% → {report.optimized.score}% — greedy harmonic nearest-neighbour
                      </p>
                    </div>
                    <button
                      onClick={() => { onReorder(report.optimized.reordered); onClose() }}
                      className="flex-shrink-0 bg-green-500 hover:bg-green-400 text-black text-xs font-bold px-4 py-2 rounded-lg transition-colors"
                    >
                      Apply order
                    </button>
                  </div>
                </section>
              )}

              {/* Recommendations */}
              {report.recommendations.length > 0 && (
                <section>
                  <SectionLabel>Recommendations</SectionLabel>
                  <div className="space-y-2.5">
                    {report.recommendations.map((rec, i) => (
                      <RecommendationCard
                        key={i}
                        rec={rec}
                        token={token}
                        onAdd={onAdd}
                        addingTrackId={addingTrackId}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Strengths */}
              {report.strengths.length > 0 && (
                <section>
                  <SectionLabel>Strengths</SectionLabel>
                  <ul className="space-y-1.5">
                    {report.strengths.map((s, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
                        <span className="text-green-500 mt-px flex-shrink-0">●</span>
                        {s}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Coverage note */}
              {report.enrichedCount < report.totalTracks && (
                <p className="text-[11px] text-slate-600">
                  Analysis based on {report.enrichedCount} of {report.totalTracks} tracks —
                  {report.totalTracks - report.enrichedCount} track{report.totalTracks - report.enrichedCount > 1 ? 's' : ''} without audio data (not in ReccoBeats).
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Score block ──────────────────────────────────────────────────────────────

function ScoreBlock({ report }) {
  const { overallScore, grade, summary } = report

  const gradeColor =
    grade === 'A' ? 'text-green-400 border-green-800 bg-green-950/40' :
    grade === 'B' ? 'text-sky-400 border-sky-800 bg-sky-950/40' :
    grade === 'C' ? 'text-yellow-400 border-yellow-800 bg-yellow-950/40' :
    grade === 'D' ? 'text-orange-400 border-orange-800 bg-orange-950/40' :
                    'text-red-400 border-red-800 bg-red-950/40'

  const barColor =
    overallScore >= 80 ? 'bg-green-500' :
    overallScore >= 65 ? 'bg-sky-500' :
    overallScore >= 50 ? 'bg-yellow-500' : 'bg-red-500'

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        {/* Grade badge */}
        <div className={`flex-shrink-0 w-14 h-14 rounded-xl border-2 flex items-center justify-center text-2xl font-black ${gradeColor}`}>
          {grade}
        </div>

        {/* Score bar */}
        <div className="flex-1 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 font-medium">Overall flow score</span>
            <span className="text-sm font-bold text-white">{overallScore} / 100</span>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${barColor}`}
              style={{ width: `${overallScore}%` }}
            />
          </div>
        </div>
      </div>

      {/* Summary */}
      <p className="text-sm text-slate-300 leading-relaxed">{summary}</p>
    </div>
  )
}

// ─── Dimension card ───────────────────────────────────────────────────────────

function DimensionCard({ label, score, detail, issues, isVibe, avgEnergy, avgValence }) {
  const scoreColor =
    score === null    ? 'text-slate-400' :
    score >= 80       ? 'text-green-400' :
    score >= 60       ? 'text-yellow-400' : 'text-red-400'

  return (
    <div className="bg-slate-800/40 rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-400">{label}</p>
        {score !== null ? (
          <span className={`text-sm font-bold ${scoreColor}`}>{score}%</span>
        ) : isVibe ? (
          <span className="text-xs text-slate-600">
            E {Math.round(avgEnergy * 100)}% · V {Math.round(avgValence * 100)}%
          </span>
        ) : null}
      </div>

      <p className="text-xs text-slate-300 leading-snug">{detail}</p>

      {issues.length > 0 && (
        <ul className="space-y-1 mt-1">
          {issues.slice(0, 3).map((issue, i) => (
            <li key={i} className="text-[11px] text-red-400/80 leading-snug">
              · {issue}
            </li>
          ))}
          {issues.length > 3 && (
            <li className="text-[11px] text-slate-600">+{issues.length - 3} more</li>
          )}
        </ul>
      )}
    </div>
  )
}

// ─── Recommendation card ──────────────────────────────────────────────────────

function RecommendationCard({ rec, token, onAdd, addingTrackId }) {
  const [suggestions, setSuggestions] = useState(null)  // null = loading, [] = done/empty
  const [fetchError,  setFetchError]  = useState(false)

  // Auto-fetch suggestions for actionable recommendation types (bridge/search).
  // Reorder recommendations don't need track suggestions.
  useEffect(() => {
    if (!token || !rec.action?.seedIds || rec.action.type === 'reorder') {
      setSuggestions([])
      return
    }

    let cancelled = false
    setSuggestions(null)
    setFetchError(false)

    getEnrichedRecommendations(rec.action.seedIds, 12, token)
      .then(candidates => {
        if (cancelled) return
        // Score and sort candidates against the recommendation's target profile
        const target = rec.action.target
        const scored = candidates
          .filter(c => c.audioFeatures)  // only show tracks with full data
          .sort((a, b) => scoreTrack(b, target) - scoreTrack(a, target))
        setSuggestions(scored.slice(0, 3))
      })
      .catch(() => {
        if (!cancelled) { setSuggestions([]); setFetchError(true) }
      })

    return () => { cancelled = true }
  }, [rec.action, token])

  const badgeStyle = {
    high:   'bg-red-900/50 text-red-400 border-red-800/50',
    medium: 'bg-amber-900/50 text-amber-400 border-amber-800/50',
    low:    'bg-slate-800 text-slate-500 border-slate-700',
  }[rec.priority]

  return (
    <div className="bg-slate-800/30 rounded-xl p-4 space-y-3">
      {/* Header row */}
      <div className="flex items-start gap-2.5">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <p className="text-white text-sm font-medium leading-snug">{rec.title}</p>
            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border uppercase ${badgeStyle}`}>
              {rec.priority}
            </span>
          </div>
          <p className="text-slate-400 text-xs leading-relaxed">{rec.detail}</p>
        </div>
      </div>

      {/* Inline track suggestions */}
      {rec.action?.type !== 'reorder' && (
        <div className="space-y-1.5">
          {suggestions === null ? (
            // Loading skeleton
            <div className="space-y-1.5">
              {[0, 1, 2].map(i => (
                <div key={i} className="h-10 bg-slate-700/40 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : fetchError ? (
            <p className="text-[11px] text-slate-600">Could not load suggestions — check your connection.</p>
          ) : suggestions.length === 0 ? (
            <p className="text-[11px] text-slate-600">No matching tracks found in ReccoBeats.</p>
          ) : (
            suggestions.map(track => (
              <CandidateCard
                key={track.id}
                track={track}
                onAdd={onAdd}
                isAdding={addingTrackId === track.id}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}

// ─── Candidate card ───────────────────────────────────────────────────────────

function CandidateCard({ track, onAdd, isAdding }) {
  return (
    <div className="flex items-center gap-2.5 bg-slate-800/60 rounded-lg px-3 py-2">
      {/* Album art */}
      {track.coverUrl ? (
        <img
          src={track.coverUrl}
          alt=""
          className="w-8 h-8 rounded object-cover flex-shrink-0"
          loading="lazy"
        />
      ) : (
        <div className="w-8 h-8 rounded bg-slate-700 flex-shrink-0" />
      )}

      {/* Track info */}
      <div className="flex-1 min-w-0">
        <p className="text-white text-xs font-medium truncate leading-tight">{track.name}</p>
        <p className="text-slate-400 text-[11px] truncate">{track.artist}</p>
      </div>

      {/* Audio feature chips */}
      {track.audioFeatures && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="text-[10px] font-mono text-slate-400 bg-slate-700/60 px-1.5 py-0.5 rounded-full">
            {track.audioFeatures.tempo} BPM
          </span>
          {track.camelotCode && track.camelotCode !== '?' && (
            <span
              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full text-black"
              style={{ backgroundColor: camelotColor(track.camelotCode) }}
            >
              {track.camelotCode}
            </span>
          )}
        </div>
      )}

      {/* Add button */}
      <button
        onClick={() => !isAdding && onAdd?.(track)}
        disabled={isAdding}
        className={[
          'flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-all duration-150 text-sm',
          isAdding
            ? 'bg-slate-700 text-slate-400 cursor-wait'
            : 'bg-slate-700 hover:bg-green-500 hover:text-black text-slate-300',
        ].join(' ')}
        title="Add to set"
      >
        {isAdding ? <span className="text-xs animate-pulse">…</span> : '+'}
      </button>
    </div>
  )
}

// Minimal Camelot colour lookup — avoid importing the full util to keep this
// component self-contained. Mirrors the getCamelotColor palette.
function camelotColor(code) {
  const n = parseInt(code, 10)
  const hues = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]
  if (isNaN(n) || n < 1 || n > 12) return '#94a3b8'
  const [h, s, l] = [hues[n - 1], 70, 60]
  return `hsl(${h},${s}%,${l}%)`
}

// ─── Section label ────────────────────────────────────────────────────────────

function SectionLabel({ children }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-3">
      {children}
    </p>
  )
}
