# SetForge

A DJ set planning tool. Search Spotify for tracks, analyse BPM, key, and energy, build your set with drag-and-drop, get AI-style harmonic flow analysis, and export the finished set directly to Spotify.

---

## Features

- **Track search** — powered by the Spotify Web API
- **Audio analysis** — BPM, musical key (Camelot notation), and energy via [ReccoBeats](https://reccobeats.com). Falls back to browser-side audio analysis (Web Audio API) for tracks not in the ReccoBeats database
- **Harmonic compatibility** — Camelot Wheel system flags whether adjacent tracks will mix cleanly
- **Drag-and-drop set building** — reorder tracks freely; compatibility badges update live
- **Energy curve** — dual-axis chart showing energy arc and BPM across the set
- **Smart suggestions** — gap detection for harmonic clashes and BPM jumps, with real track suggestions to bridge them; sequence optimiser finds a better running order automatically
- **Set analysis** — overall flow score (A–F grade), energy arc shape analysis, harmonic journey breakdown, vibe characterisation
- **Mixing reference** — interactive Camelot Wheel and key/BPM compatibility guide
- **Playlist library** — browse your existing Spotify playlists (requires extended quota; see notes)
- **One-click Spotify export** — creates a private playlist in your Spotify account

---

## Tech stack

| Layer | Tool |
|---|---|
| Frontend | React 18 + Vite |
| Styling | Tailwind CSS |
| Drag & Drop | [@dnd-kit](https://dndkit.com) |
| Charts | [Recharts](https://recharts.org) |
| Track search + export | [Spotify Web API](https://developer.spotify.com/documentation/web-api) |
| Audio features (primary) | [ReccoBeats API](https://reccobeats.com) — free, no auth required |
| Audio features (fallback) | Web Audio API — analyses Spotify preview clips in-browser |
| Auth | Spotify OAuth 2.0 (PKCE — no backend required) |
| Deployment | Vercel |

---

## Local setup

### 1. Clone and install

```bash
git clone https://github.com/your-username/setforge.git
cd setforge
npm install
```

### 2. Create a Spotify app

1. Go to [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)
2. Click **Create App** and fill in:
   - **App name:** SetForge (or anything)
   - **Redirect URI:** `http://127.0.0.1:5173/callback`
   - **APIs used:** Web API
3. Copy the **Client ID** from the app settings

> **Note:** Use `127.0.0.1`, not `localhost` — Spotify banned `localhost` redirect URIs in April 2025.

### 3. Set up environment variables

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
VITE_SPOTIFY_CLIENT_ID=your_spotify_client_id
VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173/callback
```

ReccoBeats requires no API key — it's a free, open API.

### 4. Run the dev server

```bash
npm run dev
```

Open `http://127.0.0.1:5173`.

---

## Deployment (Vercel)

1. Push the repo to GitHub
2. Create a new project at [vercel.com](https://vercel.com) and connect the repo
3. Add environment variables in **Project Settings → Environment Variables**:
   ```
   VITE_SPOTIFY_CLIENT_ID      → your client ID
   VITE_SPOTIFY_REDIRECT_URI   → https://your-app.vercel.app/callback
   ```
4. Deploy — note the production URL
5. Add the production redirect URI to your Spotify app settings

---

## Notes

- **Spotify Dev Mode** limits apps to 25 users. For personal or portfolio use this is more than sufficient. To make it public, apply for extended quota in the Spotify developer portal.
- **Playlist library** — browsing and loading existing Spotify playlists requires extended quota access. The feature is fully implemented; it's gated by Spotify's Dev Mode restrictions.
- **Audio feature fallback** — if a track isn't in the ReccoBeats database, the app automatically analyses the Spotify 30-second preview clip in-browser using the Web Audio API (Goertzel chromagram + onset autocorrelation). No additional API needed.
- **Rekordbox sync** — exported playlists appear in Rekordbox automatically. Requires Spotify Premium.
- Never commit `.env.local` — it's in `.gitignore`.

---

## Project structure

```
setforge/
├── src/
│   ├── components/
│   │   ├── SpotifyLogin.jsx      — login landing screen
│   │   ├── TrackCard.jsx         — shared card (search results + set list)
│   │   ├── SearchResults.jsx     — search results panel
│   │   ├── SetList.jsx           — drag-and-drop set list (dnd-kit)
│   │   ├── EnergyCurve.jsx       — dual-axis energy + BPM chart (recharts)
│   │   ├── SuggestionsPanel.jsx  — smart gap detection + track suggestions
│   │   ├── SetAnalysisModal.jsx  — full set analysis report with inline suggestions
│   │   ├── PlaylistLibrary.jsx   — Spotify playlist browser
│   │   ├── MixingReference.jsx   — key/BPM mixing guide
│   │   └── CamelotWheel.jsx      — interactive SVG Camelot Wheel
│   ├── hooks/
│   │   └── useSpotifyAuth.js     — PKCE OAuth token management
│   ├── utils/
│   │   ├── camelot.js            — Camelot Wheel mapping + compatibility logic
│   │   ├── spotify.js            — Spotify API calls
│   │   ├── reccobeats.js         — ReccoBeats audio feature fetch + enriched recs
│   │   ├── audioAnalyser.js      — browser-side BPM/key/energy from preview audio
│   │   ├── analyser.js           — set analysis engine (pure computation)
│   │   └── suggestions.js        — gap detection, flow scoring, sequence optimiser
│   ├── App.jsx                   — root component + state management
│   ├── main.jsx                  — React entry point
│   └── index.css                 — Tailwind directives
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── tailwind.config.js
├── postcss.config.js
└── vite.config.js
```
