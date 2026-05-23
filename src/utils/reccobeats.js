/**
 * ReccoBeats API — audio feature enrichment + similarity recommendations.
 *
 * ReccoBeats is a drop-in replacement for Spotify's deprecated
 * /v1/audio-features endpoint, which was closed to new apps in Nov 2024.
 * It also provides a /recommendation endpoint — a direct replacement for
 * Spotify's deprecated /v1/recommendations.
 *
 * Auth: None — free, open API, no key required.
 *
 * ID note: single-track endpoints require a ReccoBeats UUID, not a Spotify ID.
 * The multi-track lookup and /recommendation accept both.
 * When a recommendation returns a ReccoBeats UUID directly, we skip resolution.
 */

import { getTracksByIds } from './spotify'
import { getCamelotCode } from './camelot'

const BASE = 'https://api.reccobeats.com/v1'

/**
 * Resolve a Spotify track ID to a ReccoBeats UUID.
 */
async function resolveReccoBeatsId(spotifyTrackId) {
  const res = await fetch(`${BASE}/track?ids=${spotifyTrackId}`)
  if (!res.ok) {
    throw new Error(`ReccoBeats track lookup failed (${res.status}) for Spotify ID ${spotifyTrackId}`)
  }
  const data = await res.json()
  // Response shape: { content: [{ id: "<uuid>", ... }] }
  // Response is an array; each item has an `id` field (ReccoBeats UUID)
  const track = Array.isArray(data) ? data[0] : data?.content?.[0]
  if (!track?.id) {
    throw new Error(`ReccoBeats: no track found for Spotify ID ${spotifyTrackId}`)
  }
  return track.id
}

/**
 * Fetch audio features for a Spotify track ID.
 *
 * Primary source: ReccoBeats API (free, no auth required).
 * Fallback: browser-side analysis of the Spotify preview clip via audioAnalyser.js
 *           — activated automatically when ReccoBeats doesn't have the track.
 *
 * Returns a normalised object with the fields the app needs:
 *   tempo        {number}  — BPM, rounded to integer
 *   key          {number}  — Pitch Class (0–11), same scale as Spotify
 *   mode         {number}  — 0 = minor, 1 = major
 *   energy       {number}  — 0.0–1.0
 *   danceability {number}  — 0.0–1.0
 *   valence      {number}  — 0.0–1.0 (musical positiveness)
 *
 * @param {string}      spotifyTrackId
 * @param {string|null} previewUrl — Spotify 30s preview URL (enables fallback analysis)
 */
export async function getAudioFeatures(spotifyTrackId, previewUrl = null) {
  try {
    const rbId = await resolveReccoBeatsId(spotifyTrackId)
    return await _fetchFeaturesByRbId(rbId)
  } catch (err) {
    if (!previewUrl) throw err
    // ReccoBeats doesn't have this track — analyse the preview clip locally
    console.info(`[SetForge] ReccoBeats miss for ${spotifyTrackId} — falling back to browser analysis`)
    const { analysePreview } = await import('./audioAnalyser')
    return analysePreview(previewUrl)
  }
}

/**
 * Fetch audio features directly by a ReccoBeats UUID (no resolution step).
 * Used when we already have the ReccoBeats ID from a recommendation response.
 */
export async function getAudioFeaturesByRbId(rbId) {
  return _fetchFeaturesByRbId(rbId)
}

async function _fetchFeaturesByRbId(rbId) {
  const res = await fetch(`${BASE}/track/${rbId}/audio-features`)
  if (!res.ok) {
    throw new Error(`ReccoBeats audio-features error (${res.status}) for ${rbId}`)
  }
  const data = await res.json()
  return {
    tempo:        Math.round(data.tempo),
    key:          data.key,
    mode:         data.mode,
    energy:       data.energy,
    danceability: data.danceability,
    valence:      data.valence,
  }
}

/**
 * Get track recommendations seeded by Spotify IDs.
 * Returns raw ReccoBeats track objects (with `id` = ReccoBeats UUID and
 * `href` = Spotify track URL from which we can extract the Spotify ID).
 *
 * @param {string[]} spotifyIds  — up to 5 seed tracks
 * @param {number}   size        — number of recommendations (default 20)
 */
export async function getRecommendationsRaw(spotifyIds, size = 20) {
  const params = new URLSearchParams({ size: String(size) })
  for (const id of spotifyIds.slice(0, 5)) {
    params.append('seeds', id)
  }
  const res = await fetch(`${BASE}/track/recommendation?${params}`)
  if (!res.ok) throw new Error(`ReccoBeats recommendations failed (${res.status})`)
  const data = await res.json()
  // Response shape mirrors multi-track: { content: [...] } or plain array
  return Array.isArray(data) ? data : (data?.content ?? [])
}

/**
 * Fetch fully enriched recommendations: raw ReccoBeats recs → Spotify metadata
 * hydration → audio feature enrichment → normalised track objects ready for display.
 *
 * @param {string[]} seedIds  — Spotify track IDs to seed with (up to 5 used)
 * @param {number}   size     — number of candidates to request from ReccoBeats
 * @param {string}   token    — Spotify auth token (needed to fetch track metadata)
 * @returns {Promise<object[]>} — array of normalised track objects with audioFeatures + camelotCode
 */
export async function getEnrichedRecommendations(seedIds, size = 10, token) {
  // 1. Fetch raw ReccoBeats recommendations
  const raw = await getRecommendationsRaw(seedIds, size)
  if (!raw.length) return []

  // 2. Extract Spotify IDs from each result's href field
  //    href format: "https://open.spotify.com/track/<spotifyId>"
  const rbIdBySpotifyId = {}
  const spotifyIds = []
  for (const r of raw) {
    const parts = (r.href ?? '').split('/')
    const spotifyId = parts[parts.length - 1] || null
    if (spotifyId) {
      spotifyIds.push(spotifyId)
      rbIdBySpotifyId[spotifyId] = r.id  // map Spotify ID → ReccoBeats UUID
    }
  }
  if (!spotifyIds.length) return []

  // 3. Hydrate with Spotify metadata (name, artist, album art, URI)
  const spotifyTracks = await getTracksByIds(spotifyIds, token)

  // 4. Enrich each track with audio features and Camelot code.
  //    We already have the ReccoBeats UUID from the recommendation response,
  //    so we skip the resolution step and go straight to _fetchFeaturesByRbId.
  const enriched = await Promise.all(
    spotifyTracks.map(async (track) => {
      const rbId = rbIdBySpotifyId[track.id]
      if (!rbId) return track
      try {
        const features = await getAudioFeaturesByRbId(rbId)
        const camelotCode = getCamelotCode(features.key, features.mode)
        return { ...track, audioFeatures: features, camelotCode }
      } catch {
        return track  // audio features unavailable — return track without them
      }
    })
  )

  return enriched
}
