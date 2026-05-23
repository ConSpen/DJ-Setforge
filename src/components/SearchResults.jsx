/**
 * SearchResults — renders the list of Spotify search results.
 *
 * Each result is a TrackCard in 'search' variant. The "+" button triggers
 * the ReccoBeats fetch + set addition in App.jsx via onAdd.
 */

import TrackCard from './TrackCard'

export default function SearchResults({
  results,
  onAdd,
  addingTrackId,
  setTracks,
}) {
  if (results.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-600 text-sm p-6 text-center select-none">
        Search for tracks to add to your set
      </div>
    )
  }

  const setTrackIds = new Set(setTracks.map(t => t.id))

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-2">
      {results.map(track => (
        <TrackCard
          key={track.id}
          track={track}
          variant="search"
          onAdd={onAdd}
          isAdding={addingTrackId === track.id}
          isInSet={setTrackIds.has(track.id)}
        />
      ))}
    </div>
  )
}
