/**
 * useSpotifyAuth — Spotify OAuth 2.0 PKCE flow.
 *
 * Why PKCE? Browser apps can't securely store a client secret, so we use
 * Proof Key for Code Exchange (PKCE). Instead of a secret, we generate a
 * random "code verifier", hash it into a "code challenge", and send the
 * challenge to Spotify during authorisation. When we exchange the auth code
 * for a token, we prove we're the same client by sending the original verifier.
 * Spotify verifies the hash matches — no secret needed.
 *
 * Flow:
 *   1. login()     → generate verifier + challenge, redirect to Spotify
 *   2. (callback)  → Spotify redirects back with ?code=...
 *   3. (effect)    → detect code in URL, exchange for access token
 *   4. token       → stored in localStorage, returned as state
 */

import { useState, useEffect, useCallback } from 'react'

const CLIENT_ID   = import.meta.env.VITE_SPOTIFY_CLIENT_ID
const REDIRECT_URI = import.meta.env.VITE_SPOTIFY_REDIRECT_URI
const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-read-private',
  'user-read-email',
].join(' ')

// ─── PKCE helpers ────────────────────────────────────────────────────────────

/** Generate a cryptographically random code verifier string (128 chars). */
function generateCodeVerifier() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
  const random = crypto.getRandomValues(new Uint8Array(128))
  return Array.from(random, byte => chars[byte % chars.length]).join('')
}

/**
 * Hash the verifier with SHA-256, then base64url-encode it.
 * This is the "code challenge" we send to Spotify.
 */
async function generateCodeChallenge(verifier) {
  const data = new TextEncoder().encode(verifier)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useSpotifyAuth() {
  const [token, setToken]   = useState(() => localStorage.getItem('sf_token'))
  const [userId, setUserId] = useState(() => localStorage.getItem('sf_user_id'))

  // On mount: expire stale tokens
  useEffect(() => {
    const expiry = localStorage.getItem('sf_token_expiry')
    if (expiry && Date.now() > Number(expiry)) {
      clearStorage()
      setToken(null)
      setUserId(null)
    }
  }, [])

  // On mount: handle the OAuth callback (?code=... in URL)
  useEffect(() => {
    const params   = new URLSearchParams(window.location.search)
    const code     = params.get('code')
    const verifier = localStorage.getItem('sf_code_verifier')

    if (code && verifier) {
      // Remove code from URL immediately so a page refresh doesn't replay it
      window.history.replaceState({}, '', window.location.pathname)
      exchangeCodeForToken(code, verifier)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** Redirect the user to Spotify's authorisation page. */
  const login = useCallback(async () => {
    const verifier   = generateCodeVerifier()
    const challenge  = await generateCodeChallenge(verifier)
    localStorage.setItem('sf_code_verifier', verifier)

    const params = new URLSearchParams({
      client_id:             CLIENT_ID,
      response_type:         'code',
      redirect_uri:          REDIRECT_URI,
      scope:                 SCOPES,
      code_challenge_method: 'S256',
      code_challenge:        challenge,
    })

    window.location.href = `https://accounts.spotify.com/authorize?${params}`
  }, [])

  /** Exchange the auth code for an access token. */
  async function exchangeCodeForToken(code, verifier) {
    try {
      const res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id:     CLIENT_ID,
          grant_type:    'authorization_code',
          code,
          redirect_uri:  REDIRECT_URI,
          code_verifier: verifier,
        }),
      })

      if (!res.ok) throw new Error(`Token exchange failed (${res.status})`)

      const data = await res.json()
      const expiry = Date.now() + data.expires_in * 1000

      localStorage.setItem('sf_token',        data.access_token)
      localStorage.setItem('sf_token_expiry', String(expiry))
      localStorage.removeItem('sf_code_verifier')
      setToken(data.access_token)

      // Fetch and cache the user's Spotify ID (needed for playlist creation)
      await fetchAndCacheUserId(data.access_token)
    } catch (err) {
      console.error('[SetForge] Token exchange error:', err)
    }
  }

  async function fetchAndCacheUserId(accessToken) {
    try {
      const res  = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      const data = await res.json()
      if (data.id) {
        localStorage.setItem('sf_user_id', data.id)
        setUserId(data.id)
      }
    } catch (err) {
      console.error('[SetForge] Failed to fetch user ID:', err)
    }
  }

  /** Clear all auth data and return to the login screen. */
  const logout = useCallback(() => {
    clearStorage()
    setToken(null)
    setUserId(null)
  }, [])

  return { token, userId, login, logout }
}

function clearStorage() {
  ['sf_token', 'sf_token_expiry', 'sf_user_id', 'sf_code_verifier'].forEach(k =>
    localStorage.removeItem(k)
  )
}
