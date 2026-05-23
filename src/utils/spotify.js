/**
 * Spotify Web API — helper functions.
 *
 * Updated for February 2026 Dev Mode API changes:
 *   - Search limit max reduced to 10
 *   - POST /users/{id}/playlists → POST /me/playlists
 *   - POST /playlists/{id}/tracks → POST /playlists/{id}/items
 *
 * Endpoints used:
 *   GET  /v1/search          — track search
 *   GET  /v1/me              — get authenticated user's ID
 *   POST /v1/me/playlists    — create a new playlist
 *   POST /v1/playlists/{id}/items — add tracks to a playlist
 */

const BASE = 'https://api.spotify.com/v1'

/**
 * Search Spotify for tracks matching a query string.
 * Returns an array of lightweight track objects.
 * Note: Dev Mode limit is max 10 results per request (Feb 2026 change).
 */
export async function searchTracks(query, token) {
  const params = new URLSearchParams({ q: query, type: 'track', limit: 10 })
  const res = await fetch(`${BASE}/search?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Spotify search failed (${res.status})`)

  const data = await res.json()
  return data.tracks.items.map(normaliseTrack)
}

/**
 * Fetch the authenticated user's Spotify ID.
 */
export async function getCurrentUserId(token) {
  const res = await fetch(`${BASE}/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Failed to fetch user profile (${res.status})`)
  const data = await res.json()
  return data.id
}

/**
 * Create a new private playlist for the current user.
 * Uses /me/playlists (POST /users/{id}/playlists removed in Feb 2026).
 * Returns the new playlist's ID.
 */
export async function createPlaylist(name, token) {
  const res = await fetch(`${BASE}/me/playlists`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      public: false,
      description: 'Created with SetForge',
    }),
  })
  if (!res.ok) throw new Error(`Failed to create playlist (${res.status})`)
  const data = await res.json()
  return data.id
}

/**
 * Add an array of Spotify track URIs to an existing playlist.
 * Uses /items endpoint (POST /playlists/{id}/tracks removed in Feb 2026).
 * Handles batching (Spotify limit is 100 URIs per request).
 */
export async function addTracksToPlaylist(playlistId, uris, token) {
  for (let i = 0; i < uris.length; i += 100) {
    const batch = uris.slice(i, i + 100)
    const res = await fetch(`${BASE}/playlists/${playlistId}/items`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uris: batch }),
    })
    if (!res.ok) throw new Error(`Failed to add tracks (${res.status})`)
  }
}

/**
 * Batch-fetch Spotify track details by IDs (up to 50 per request).
 * Used to hydrate ReccoBeats recommendation results with album art + metadata.
 */
export async function getTracksByIds(ids, token) {
  if (!ids.length) return []
  const results = []
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const res = await fetch(`${BASE}/tracks?ids=${batch.join(',')}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) throw new Error(`Spotify tracks fetch failed (${res.status})`)
    const data = await res.json()
    results.push(...(data.tracks ?? []).filter(Boolean).map(normaliseTrack))
  }
  return results
}

/**
 * Fetch the current user's playlists (all pages, up to 200).
 * Returns lightweight objects: { id, name, trackCount, coverUrl }
 */
export async function getMyPlaylists(token) {
  const playlists = []
  let url = `${BASE}/me/playlists?limit=10`

  while (url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) throw new Error(`Failed to fetch playlists (${res.status})`)
    const data = await res.json()
    for (const p of data.items ?? []) {
      if (!p?.id) continue
      playlists.push({
        id:         p.id,
        name:       p.name ?? 'Untitled',
        trackCount: p.tracks?.total ?? 0,
        coverUrl:   p.images?.[0]?.url ?? null,
      })
    }
    url = data.next ?? null
  }

  return playlists
}

/**
 * Fetch all tracks from a playlist, handling Spotify's pagination.
 * Returns normalised track objects (no audio features — enrich separately).
 */
export async function getPlaylistTracks(playlistId, token) {
  const tracks = []
  let url = `${BASE}/playlists/${playlistId}/items?limit=10`

  while (url) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      const err = new Error(`Failed to fetch playlist tracks (${res.status}): ${body}`)
      err.status = res.status
      throw err
    }
    const data = await res.json()
    if (data.items?.length > 0) {
      console.log('[SetForge] first raw item:', JSON.stringify(data.items[0]))
    } else {
      console.log('[SetForge] items array empty or missing. data keys:', Object.keys(data))
    }
    for (const item of data.items ?? []) {
      // item.track can be null for local files, unavailable tracks, or episodes
      // Some Dev Mode responses may flatten the structure — try both shapes
      const t = item.track ?? item
      if (!t?.id) continue
      try {
        tracks.push(normaliseTrack(t))
      } catch (e) {
        console.warn('[SetForge] normaliseTrack failed:', item, e)
      }
    }
    url = data.next ?? null
  }

  console.log('[SetForge] playlist tracks total parsed:', tracks.length)
  return tracks
}

/**
 * Full export flow: create a dated playlist and populate it with the set.
 * Returns { playlistId, name }.
 */
export async function exportSetAsPlaylist(tracks, token) {
  const date = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  const name = `SetForge — ${date}`
  const playlistId = await createPlaylist(name, token)
  const uris = tracks.map(t => t.uri)
  await addTracksToPlaylist(playlistId, uris, token)
  return { playlistId, name }
}

// ─── Internal helpers ────────────────────────────────────────────────────────

function normaliseTrack(track) {
  const images = track.album?.images ?? []
  const coverUrl = images[1]?.url ?? images[0]?.url ?? null

  return {
    id:           track.id,
    uri:          track.uri,
    name:         track.name,
    artist:       track.artists.map(a => a.name).join(', '),
    album:        track.album?.name ?? '',
    coverUrl,
    previewUrl:   track.preview_url ?? null,
    audioFeatures: null,
    camelotCode:   null,
  }
}
