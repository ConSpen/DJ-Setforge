/**
 * TrackCard — shared card component for both search results and the set list.
 *
 * Props:
 *   track                — the track object (see spotify.js normaliseTrack)
 *   variant              — 'search' | 'set'
 *   onAdd(track)         — called when "+" is clicked (search variant)
 *   onRemove(trackId)    — called when "×" is clicked (set variant)
 *   isAdding             — true while ReccoBeats is being fetched (search variant)
 *   isInSet              — true if the track is already in the set (search variant)
 *   compatibility        — 'perfect' | 'good' | 'clash' | null (set variant)
 *   dragHandleListeners  — dnd-kit pointer event listeners (set variant)
 *   dragHandleAttributes — dnd-kit aria attributes (set variant)
 *   isDragging           — true while this card is being dragged (set variant)
 */

import {
  getCamelotColor,
  getCompatibilityColor,
  getCompatibilityEmoji,
} from '../utils/camelot'

export default function TrackCard({
  track,
  variant = 'search',
  onAdd,
  onRemove,
  isAdding = false,
  isInSet = false,
  compatibility = null,
  dragHandleListeners = null,
  dragHandleAttributes = null,
  isDragging = false,
}) {
  const { name, artist, coverUrl, camelotCode, audioFeatures } = track

  return (
    <div
      className={[
        'bg-[#1e293b] rounded-lg p-3 flex items-center gap-3 transition-all duration-150',
        isDragging
          ? 'opacity-50 shadow-2xl ring-1 ring-green-500'
          : 'hover:bg-[#273548]',
      ].join(' ')}
    >
      {/* ── Drag handle (set variant only) ────────────────────────────── */}
      {variant === 'set' && (
        <button
          className="text-slate-600 hover:text-slate-400 cursor-grab active:cursor-grabbing px-0.5 touch-none flex-shrink-0"
          title="Drag to reorder"
          {...dragHandleListeners}
          {...dragHandleAttributes}
        >
          <DragIcon />
        </button>
      )}

      {/* ── Album art ─────────────────────────────────────────────────── */}
      {coverUrl ? (
        <img
          src={coverUrl}
          alt={`${name} cover`}
          className="w-11 h-11 rounded object-cover flex-shrink-0"
          loading="lazy"
        />
      ) : (
        <div className="w-11 h-11 rounded bg-slate-700 flex items-center justify-center flex-shrink-0 text-slate-500 text-lg">
          ♪
        </div>
      )}

      {/* ── Track info ────────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-medium truncate leading-tight">{name}</p>
        <p className="text-slate-400 text-xs truncate mt-0.5">{artist}</p>

        {/* Audio feature badges — or a "no data" note for set tracks */}
        {!audioFeatures && variant === 'set' && (
          <span className="text-[10px] text-slate-600 mt-1 block" title="This track isn't in ReccoBeats' database">
            No audio data · not in ReccoBeats
          </span>
        )}
        {audioFeatures && (
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            {/* BPM */}
            <span className="text-xs bg-slate-700/80 text-slate-300 px-2 py-0.5 rounded-full font-mono">
              {audioFeatures.tempo} BPM
            </span>

            {/* Camelot key */}
            {camelotCode && camelotCode !== '?' && (
              <span
                className="text-xs font-mono font-bold px-2 py-0.5 rounded-full text-black"
                style={{ backgroundColor: getCamelotColor(camelotCode) }}
                title={`Camelot key: ${camelotCode}`}
              >
                {camelotCode}
              </span>
            )}

            {/* Energy bar */}
            <div className="flex items-center gap-1.5" title={`Energy: ${Math.round(audioFeatures.energy * 100)}%`}>
              <div className="w-14 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.round(audioFeatures.energy * 100)}%`,
                    backgroundColor: energyColor(audioFeatures.energy),
                  }}
                />
              </div>
              <span className="text-xs text-slate-400">
                {Math.round(audioFeatures.energy * 100)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ── Compatibility badge (set variant) ─────────────────────────── */}
      {variant === 'set' && compatibility && (
        <span
          className="text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 border"
          style={{
            color: getCompatibilityColor(compatibility),
            borderColor: getCompatibilityColor(compatibility) + '55',
            backgroundColor: getCompatibilityColor(compatibility) + '15',
          }}
          title={`Key compatibility with previous track: ${compatibility}`}
        >
          {getCompatibilityEmoji(compatibility)} {compatibility}
        </span>
      )}

      {/* ── Action button ─────────────────────────────────────────────── */}
      {variant === 'search' ? (
        <button
          onClick={() => !isAdding && !isInSet && onAdd?.(track)}
          disabled={isAdding || isInSet}
          className={[
            'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-150',
            isInSet
              ? 'bg-green-900/40 text-green-500 cursor-default'
              : isAdding
              ? 'bg-slate-700 text-slate-400 cursor-wait'
              : 'bg-slate-700 hover:bg-green-500 hover:text-black text-slate-300',
          ].join(' ')}
          title={isInSet ? 'Already in set' : 'Add to set'}
        >
          {isAdding ? (
            <span className="text-xs animate-pulse">…</span>
          ) : isInSet ? (
            <span className="text-sm">✓</span>
          ) : (
            <span className="text-xl leading-none font-light">+</span>
          )}
        </button>
      ) : (
        <button
          onClick={() => onRemove?.(track.id)}
          className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-slate-600 hover:text-red-400 hover:bg-slate-700 transition-all duration-150"
          title="Remove from set"
        >
          <span className="text-lg leading-none">×</span>
        </button>
      )}
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Colour the energy bar: green at high energy, amber at mid, slate at low. */
function energyColor(energy) {
  if (energy >= 0.7) return '#22c55e'
  if (energy >= 0.4) return '#f59e0b'
  return '#64748b'
}

function DragIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="4" cy="3" r="1.2" />
      <circle cx="4" cy="7" r="1.2" />
      <circle cx="4" cy="11" r="1.2" />
      <circle cx="10" cy="3" r="1.2" />
      <circle cx="10" cy="7" r="1.2" />
      <circle cx="10" cy="11" r="1.2" />
    </svg>
  )
}
