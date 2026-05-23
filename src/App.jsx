/**
 * App.jsx — root component and central state manager.
 *
 * State lives here and flows down as props. No external state library needed
 * at this scale. The pattern is:
 *
 *   token / userId  ← useSpotifyAuth (localStorage, PKCE)
 *   searchResults   ← Spotify search API
 *   setTracks       ← user-assembled list, enriched with ReccoBeats data
 *
 * When the user clicks "+" on a search result:
 *   1. ReccoBeats fetches audio features for that Spotify track ID
 *   2. getCamelotCode maps key + mode → Camelot string (e.g. "8A")
 *   3. The enriched track is appended to setTracks
 *   4. SetList renders the updated list; compatibility badges update live
 */

import { useState, useCallback } from 'react'
import { useSpotifyAuth } from './hooks/useSpotifyAuth'
import { searchTracks, exportSetAsPlaylist } from './utils/spotify'
import { getAudioFeatures } from './utils/reccobeats'
import { getCamelotCode } from './utils/camelot'
import SpotifyLogin from './components/SpotifyLogin'
import SearchResults from './components/SearchResults'
import SetList from './components/SetList'
import EnergyCurve from './components/EnergyCurve'
import MixingReference from './components/MixingReference'
import SuggestionsPanel  from './components/SuggestionsPanel'
import SetAnalysisModal  from './components/SetAnalysisModal'
import PlaylistLibrary   from './components/PlaylistLibrary'

export default function App() {
  const { token, userId, login, logout } = useSpotifyAuth()

  // Left-panel tab: 'search' | 'library'
  const [leftTab,  setLeftTab]  = useState('search')

  // Right-panel tab: 'set' | 'reference'
  const [rightTab, setRightTab] = useState('set')

  // Search
  const [searchQuery,   setSearchQuery]   = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError,   setSearchError]   = useState(null)

  // Set
  const [setTracks,     setSetTracks]     = useState([])
  const [addingTrackId, setAddingTrackId] = useState(null) // track being enriched

  // Export
  const [exportStatus,  setExportStatus]  = useState(null)  // null | 'loading' | 'success' | 'error'
  const [exportMessage, setExportMessage] = useState('')

  // Analysis modal
  const [analysisOpen, setAnalysisOpen] = useState(false)

  // ── Search ────────────────────────────────────────────────────────────────

  const handleSearch = useCallback(async (e) => {
    e?.preventDefault()
    const q = searchQuery.trim()
    if (!q || !token) return

    setSearchLoading(true)
    setSearchError(null)

    try {
      const results = await searchTracks(q, token)
      setSearchResults(results)
    } catch (err) {
      console.error('[SetForge] Search error:', err)
      setSearchError('Search failed — check your connection.')
    } finally {
      setSearchLoading(false)
    }
  }, [searchQuery, token])

  // ── Add track ─────────────────────────────────────────────────────────────

  const handleAddTrack = useCallback(async (track) => {
    // Prevent duplicates
    if (setTracks.some(t => t.id === track.id)) return

    setAddingTrackId(track.id)

    try {
      const features = await getAudioFeatures(track.id, track.previewUrl ?? null)
      const camelotCode = getCamelotCode(features.key, features.mode)
      const enriched = { ...track, audioFeatures: features, camelotCode }
      setSetTracks(prev => [...prev, enriched])
    } catch (err) {
      console.error('[SetForge] Audio features error:', err)
      // Add without audio features rather than failing silently
      setSetTracks(prev => [...prev, track])
    } finally {
      setAddingTrackId(null)
    }
  }, [setTracks])

  // ── Remove / reorder ──────────────────────────────────────────────────────

  const handleRemoveTrack = useCallback((trackId) => {
    setSetTracks(prev => prev.filter(t => t.id !== trackId))
  }, [])

  const handleReorderTracks = useCallback((newOrder) => {
    setSetTracks(newOrder)
  }, [])

  // ── Bulk add (from playlist library) ──────────────────────────────────────
  // Processes tracks sequentially so each gets ReccoBeats enrichment without
  // hammering the API. Skips duplicates against the set at call time.

  const handleAddManyTracks = useCallback(async (tracks) => {
    const existingIds = new Set(setTracks.map(t => t.id))
    const toAdd = tracks.filter(t => !existingIds.has(t.id))
    for (const track of toAdd) {
      try {
        const features = await getAudioFeatures(track.id, track.previewUrl ?? null)
        const camelotCode = getCamelotCode(features.key, features.mode)
        const enriched = { ...track, audioFeatures: features, camelotCode }
        setSetTracks(prev => [...prev, enriched])
      } catch {
        setSetTracks(prev => [...prev, track])
      }
    }
  }, [setTracks])

  // ── Export ────────────────────────────────────────────────────────────────

  const handleExport = useCallback(async () => {
    if (!setTracks.length || !userId || !token) return
    setExportStatus('loading')
    setExportMessage('')

    try {
      const { name } = await exportSetAsPlaylist(setTracks, token)
      setExportStatus('success')
      setExportMessage(`Saved "${name}" to Spotify ✓`)
    } catch (err) {
      console.error('[SetForge] Export error:', err)
      setExportStatus('error')
      setExportMessage('Export failed — see console for details.')
    } finally {
      setTimeout(() => {
        setExportStatus(null)
        setExportMessage('')
      }, 5000)
    }
  }, [setTracks, userId, token])

  // ── Render ────────────────────────────────────────────────────────────────

  if (!token) {
    return <SpotifyLogin onLogin={login} />
  }

  const totalBPM  = setTracks.reduce((sum, t) => sum + (t.audioFeatures?.tempo ?? 0), 0)
  const avgBPM    = setTracks.length ? Math.round(totalBPM / setTracks.length) : null

  return (
    <div className="h-screen bg-[#0f172a] text-white flex flex-col overflow-hidden">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <header className="flex-shrink-0 border-b border-slate-800 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="text-lg font-bold tracking-tight">SetForge</span>
        </div>

        <div className="flex items-center gap-4">
          {avgBPM && (
            <span className="text-xs text-slate-500 font-mono">
              avg {avgBPM} BPM
            </span>
          )}
          <button
            onClick={logout}
            className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
          >
            Disconnect
          </button>
        </div>
      </header>

      {/* ── Two-column main ─────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left column — search / library */}
        <aside className="w-[380px] flex-shrink-0 border-r border-slate-800 flex flex-col overflow-hidden">

          {/* Left-panel tab bar */}
          <div className="flex-shrink-0 border-b border-slate-800 flex items-center gap-1 px-2 pt-0">
            <TabButton active={leftTab === 'search'} onClick={() => setLeftTab('search')}>
              Search
            </TabButton>
            <TabButton active={leftTab === 'library'} onClick={() => setLeftTab('library')}>
              My Playlists
            </TabButton>
          </div>

          {/* Search tab */}
          {leftTab === 'search' && (
            <>
              <div className="flex-shrink-0 p-4 border-b border-slate-800">
                <form onSubmit={handleSearch} className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search for a track…"
                    className="flex-1 bg-slate-800 text-white placeholder-slate-500 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 transition-shadow"
                  />
                  <button
                    type="submit"
                    disabled={searchLoading || !searchQuery.trim()}
                    className="bg-green-500 hover:bg-green-400 disabled:opacity-40 disabled:cursor-not-allowed text-black font-semibold px-4 py-2.5 rounded-lg text-sm transition-colors"
                  >
                    {searchLoading ? '…' : 'Search'}
                  </button>
                </form>
                {searchError && (
                  <p className="text-red-400 text-xs mt-2">{searchError}</p>
                )}
              </div>
              <SearchResults
                results={searchResults}
                onAdd={handleAddTrack}
                addingTrackId={addingTrackId}
                setTracks={setTracks}
              />
            </>
          )}

          {/* Library tab */}
          {leftTab === 'library' && (
            <div className="flex-1 overflow-hidden">
              <PlaylistLibrary
                token={token}
                onBulkAdd={handleAddManyTracks}
              />
            </div>
          )}
        </aside>

        {/* Right column — set */}
        <main className="flex-1 flex flex-col overflow-hidden">

          {/* Right panel header — tabs + export button */}
          <div className="flex-shrink-0 border-b border-slate-800 px-5 py-0 flex items-center justify-between">
            {/* Tabs */}
            <div className="flex items-center gap-1">
              <TabButton active={rightTab === 'set'} onClick={() => setRightTab('set')}>
                My Set
                {setTracks.length > 0 && (
                  <span className="ml-1.5 text-xs font-normal opacity-60">
                    {setTracks.length}
                  </span>
                )}
              </TabButton>
              <TabButton active={rightTab === 'reference'} onClick={() => setRightTab('reference')}>
                Reference
              </TabButton>
            </div>

            {/* Analyse + Export — only visible on Set tab */}
            {rightTab === 'set' && (
              <div className="flex items-center gap-2 my-2">
                <button
                  onClick={() => setAnalysisOpen(true)}
                  disabled={setTracks.length < 2}
                  className="inline-flex items-center gap-1.5 border border-slate-700 hover:border-slate-500 disabled:opacity-30 disabled:cursor-not-allowed text-slate-300 hover:text-white px-3 py-2 rounded-lg text-sm transition-all"
                >
                  Analyse
                </button>
                <button
                  onClick={handleExport}
                  disabled={setTracks.length === 0 || exportStatus === 'loading'}
                  className="inline-flex items-center gap-2 bg-[#1db954] hover:bg-[#1ed760] disabled:opacity-30 disabled:cursor-not-allowed text-black font-semibold px-4 py-2 rounded-lg text-sm transition-all"
                >
                  <SpotifyIcon className="w-4 h-4" />
                  {exportStatus === 'loading' ? 'Saving…' : 'Export to Spotify'}
                </button>
              </div>
            )}
          </div>

          {/* Export status banner */}
          {exportMessage && rightTab === 'set' && (
            <div
              className={`flex-shrink-0 mx-4 mt-3 px-4 py-2 rounded-lg text-xs font-medium ${
                exportStatus === 'success'
                  ? 'bg-green-900/40 text-green-400 border border-green-800/50'
                  : 'bg-red-900/40 text-red-400 border border-red-800/50'
              }`}
            >
              {exportMessage}
            </div>
          )}

          {/* ── Set tab ─────────────────────────────────────────────── */}
          {rightTab === 'set' && (
            <>
              <div className="flex-1 overflow-y-auto px-4 py-4">
                <SetList
                  tracks={setTracks}
                  onRemove={handleRemoveTrack}
                  onReorder={handleReorderTracks}
                />
                {setTracks.length >= 1 && (
                  <SuggestionsPanel
                    tracks={setTracks}
                    token={token}
                    onAdd={handleAddTrack}
                    onReorder={handleReorderTracks}
                    addingTrackId={addingTrackId}
                    setTracks={setTracks}
                  />
                )}
              </div>

              {setTracks.length > 1 && (
                <div className="flex-shrink-0 border-t border-slate-800 px-5 py-4">
                  <EnergyCurve tracks={setTracks} />
                </div>
              )}
            </>
          )}

          {/* ── Reference tab ────────────────────────────────────────── */}
          {rightTab === 'reference' && (
            <div className="flex-1 overflow-hidden">
              <MixingReference />
            </div>
          )}
        </main>
      </div>

      {/* Analysis modal */}
      {analysisOpen && (
        <SetAnalysisModal
          tracks={setTracks}
          onClose={() => setAnalysisOpen(false)}
          onReorder={(newOrder) => {
            handleReorderTracks(newOrder)
            setAnalysisOpen(false)
          }}
          token={token}
          onAdd={handleAddTrack}
          addingTrackId={addingTrackId}
        />
      )}
    </div>
  )
}

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={[
        'px-4 py-3 text-sm font-medium border-b-2 transition-colors',
        active
          ? 'border-green-500 text-white'
          : 'border-transparent text-slate-500 hover:text-slate-300',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

function SpotifyIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
    </svg>
  )
}
