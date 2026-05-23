/**
 * PlaylistLibrary — browse and load the user's existing Spotify playlists.
 *
 * Fetches the user's playlists on mount. Clicking a playlist loads its tracks
 * for preview (unenriched — just name/artist). "Load into Set" calls onBulkAdd
 * which enriches each track with ReccoBeats audio features in sequence.
 */

import { useState, useEffect } from 'react'
import { getMyPlaylists, getPlaylistTracks } from '../utils/spotify'

export default function PlaylistLibrary({ token, onBulkAdd }) {
  const [playlists,  setPlaylists]  = useState(null)   // null = loading
  const [fetchError, setFetchError] = useState(false)

  // Currently expanded playlist
  const [activeId,    setActiveId]    = useState(null)
  const [tracks,      setTracks]      = useState([])
  const [trackLoading, setTrackLoading] = useState(false)
  const [trackError,  setTrackError]  = useState(false)   // false | 'forbidden' | 'error'

  // Bulk-add state
  const [bulkAdding,  setBulkAdding]  = useState(false)

  // ── Fetch playlist list on mount ────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false
    getMyPlaylists(token)
      .then(data => { if (!cancelled) setPlaylists(data) })
      .catch(() => { if (!cancelled) { setPlaylists([]); setFetchError(true) } })
    return () => { cancelled = true }
  }, [token])

  // ── Load tracks when a playlist is expanded ─────────────────────────────────

  async function handleExpand(playlistId) {
    if (activeId === playlistId) {
      // Collapse
      setActiveId(null)
      setTracks([])
      return
    }

    setActiveId(playlistId)
    setTracks([])
    setTrackLoading(true)
    setTrackError(false)
    setBulkAdding(false)

    try {
      const t = await getPlaylistTracks(playlistId, token)
      setTracks(t)
    } catch (err) {
      console.error('[SetForge] Playlist tracks error:', err)
      setTrackError(err.status === 403 ? 'forbidden' : 'error')
    } finally {
      setTrackLoading(false)
    }
  }

  // ── Load all tracks into the set ────────────────────────────────────────────

  async function handleLoadIntoSet() {
    if (!tracks.length || bulkAdding) return
    setBulkAdding(true)
    try {
      await onBulkAdd(tracks)
    } finally {
      setBulkAdding(false)
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  if (playlists === null) {
    return (
      <div className="flex flex-col gap-2 p-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-14 bg-slate-800/50 rounded-lg animate-pulse" />
        ))}
      </div>
    )
  }

  if (fetchError) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center px-6">
        <p className="text-slate-400 text-sm">Could not load playlists — check your connection.</p>
      </div>
    )
  }

  if (!playlists.length) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center px-6">
        <p className="text-slate-400 text-sm">No playlists found on your Spotify account.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col overflow-y-auto h-full">
      <div className="p-4 space-y-1.5">
        {playlists.map(pl => (
          <div key={pl.id} className="rounded-lg overflow-hidden">
            {/* Playlist row */}
            <button
              className={[
                'w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors',
                activeId === pl.id
                  ? 'bg-slate-700/70'
                  : 'bg-slate-800/40 hover:bg-slate-800',
              ].join(' ')}
              onClick={() => handleExpand(pl.id)}
            >
              {/* Cover art */}
              {pl.coverUrl ? (
                <img
                  src={pl.coverUrl}
                  alt=""
                  className="w-10 h-10 rounded object-cover flex-shrink-0"
                  loading="lazy"
                />
              ) : (
                <div className="w-10 h-10 rounded bg-slate-700 flex-shrink-0" />
              )}

              {/* Name + count */}
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-medium truncate">{pl.name}</p>
                <p className="text-slate-500 text-xs">
                  {pl.trackCount > 0 ? `${pl.trackCount} tracks` : 'Click to load'}
                </p>
              </div>

              {/* Chevron */}
              <span className={[
                'text-slate-500 text-xs transition-transform flex-shrink-0',
                activeId === pl.id ? 'rotate-90' : '',
              ].join(' ')}>▶</span>
            </button>

            {/* Track preview panel */}
            {activeId === pl.id && (
              <div className="bg-slate-800/20 border-t border-slate-700/50">
                {trackLoading ? (
                  <div className="flex flex-col gap-1.5 p-3">
                    {[...Array(4)].map((_, i) => (
                      <div key={i} className="h-8 bg-slate-700/40 rounded animate-pulse" />
                    ))}
                  </div>
                ) : trackError === 'forbidden' ? (
                  <div className="px-4 py-3 space-y-1">
                    <p className="text-xs text-slate-400 font-medium">Playlist reading restricted</p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Spotify blocks playlist track access for apps in Dev Mode. This will work once the app is published with extended quota. In the meantime, use the Search tab to find and add tracks manually.
                    </p>
                  </div>
                ) : trackError ? (
                  <p className="text-xs text-slate-500 px-4 py-3">Failed to load tracks.</p>
                ) : (
                  <>
                    {tracks.length === 0 && (
                      <p className="text-xs text-slate-500 px-4 py-3">No playable tracks found in this playlist.</p>
                    )}
                    {/* Track list */}
                    {tracks.length > 0 && <div className="max-h-52 overflow-y-auto divide-y divide-slate-700/30">
                      {tracks.map((t, i) => (
                        <div key={`${t.id}-${i}`} className="flex items-center gap-2.5 px-4 py-2">
                          <span className="text-slate-600 text-[10px] font-mono w-4 flex-shrink-0 text-right">{i + 1}</span>
                          {t.coverUrl ? (
                            <img src={t.coverUrl} alt="" className="w-6 h-6 rounded object-cover flex-shrink-0" loading="lazy" />
                          ) : (
                            <div className="w-6 h-6 rounded bg-slate-700 flex-shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-white text-xs truncate">{t.name}</p>
                            <p className="text-slate-500 text-[10px] truncate">{t.artist}</p>
                          </div>
                        </div>
                      ))}
                    </div>}

                    {/* Load into Set button */}
                    {tracks.length > 0 && (
                      <div className="px-4 py-3 border-t border-slate-700/30">
                        <button
                          onClick={handleLoadIntoSet}
                          disabled={bulkAdding}
                          className="w-full bg-green-500 hover:bg-green-400 disabled:opacity-50 disabled:cursor-not-allowed text-black font-semibold text-xs py-2 rounded-lg transition-colors"
                        >
                          {bulkAdding
                            ? 'Enriching tracks…'
                            : `Load ${tracks.length} track${tracks.length !== 1 ? 's' : ''} into Set`}
                        </button>
                        {bulkAdding && (
                          <p className="text-[10px] text-slate-500 text-center mt-1.5">
                            Fetching audio data from ReccoBeats — this may take a moment
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
