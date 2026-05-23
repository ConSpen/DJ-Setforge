/**
 * MixingReference — Camelot Wheel + concise mixing guidelines.
 *
 * Shown in the "Reference" tab of the right panel. Gives the DJ:
 *   1. An interactive Camelot Wheel to check key compatibility on the fly
 *   2. BPM matching rules
 *   3. Energy flow guidelines
 *   4. A quick transition-type cheat sheet
 */

import CamelotWheel from './CamelotWheel'

export default function MixingReference() {
  return (
    <div className="overflow-y-auto h-full px-5 py-5 space-y-8">

      {/* ── Camelot Wheel ──────────────────────────────────────────────── */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-4">
          Key Wheel
        </h3>
        <CamelotWheel />
        <p className="text-xs text-slate-500 mt-3 text-center">
          Inner ring = minor (A) · Outer ring = major (B)
          <br />
          Tap any segment to highlight compatible keys.
        </p>
      </section>

      {/* ── BPM Rules ──────────────────────────────────────────────────── */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-3">
          BPM Matching
        </h3>
        <div className="space-y-2">
          <Rule
            label="Seamless"
            badge="±2 BPM"
            badgeColor="green"
            text="Virtually undetectable tempo shift. Standard for technical mixing — use pitch-lock if needed."
          />
          <Rule
            label="Smooth"
            badge="±4–6 BPM"
            badgeColor="amber"
            text="Noticeable but workable. Suits energetic builds where the crowd expects the tempo to climb."
          />
          <Rule
            label="Double / Half"
            badge="×2 / ÷2"
            badgeColor="sky"
            text="Halve or double the BPM for genre switches (e.g. 140 → 70). Sounds intentional, not lazy."
          />
          <Rule
            label="Big jump"
            badge=">10 BPM"
            badgeColor="red"
            text="Use a full break, drum fill, or acapella to mask the shift. Never mix straight into a big jump."
          />
        </div>
      </section>

      {/* ── Energy Flow ────────────────────────────────────────────────── */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-3">
          Energy Flow
        </h3>
        <div className="space-y-2">
          <Rule
            label="Build"
            badge="+5–15%"
            badgeColor="green"
            text="Steady upward steps keep the floor engaged. Avoid jumping more than 15% at once or it feels abrupt."
          />
          <Rule
            label="Peak"
            badge="70–90%"
            badgeColor="amber"
            text="Save your highest-energy tracks for the peak window. Don't blow your best weapon in the first hour."
          />
          <Rule
            label="Drop"
            badge="−10–20%"
            badgeColor="sky"
            text="After a peak, a controlled drop re-engages the crowd for the next build. More than −20% risks losing momentum."
          />
          <Rule
            label="Danger zone"
            badge="rapid swing"
            badgeColor="red"
            text="Alternating high/low energy tracks without a shape confuses the floor. The energy curve should have an arc, not spikes."
          />
        </div>
      </section>

      {/* ── Transition types ───────────────────────────────────────────── */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-3">
          Transition Types
        </h3>
        <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
          <TransitionRow type="Long blend" when="Same key or perfect" desc="Slowly bring in the new track over 16–32 bars. Works best when BPM and key are locked." />
          <TransitionRow type="Cut"         when="Any key"           desc="Hard cut on the beat, typically at a breakdown or drop. Hides key clashes better than a blend." />
          <TransitionRow type="Acapella"    when="Key clash"          desc="Drop the new track's acapella over the current instrumental. Melody masks the key conflict." />
          <TransitionRow type="FX mask"     when="BPM jump"           desc="Reverb throw, filter sweep, or white noise roll covers a tempo shift. Keep it under 2 bars." />
          <TransitionRow type="Beatmatch fade" when="±2 BPM"          desc="Classic DJ technique — mix the bass drums precisely and crossfade over 4–8 bars." />
        </div>
      </section>

      {/* ── Quick reference ────────────────────────────────────────────── */}
      <section className="pb-4">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-3">
          Camelot Quick Rules
        </h3>
        <div className="bg-[#1e293b] rounded-lg p-4 text-xs text-slate-300 space-y-2 leading-relaxed">
          <p>
            <span className="text-green-400 font-semibold">Same code</span> — identical key. Absolutely safe, but can sound monotonous over time.
          </p>
          <p>
            <span className="text-green-400 font-semibold">±1 (same letter)</span> — adjacent position on the wheel. e.g. 8A → 9A or 7A. The most common move.
          </p>
          <p>
            <span className="text-amber-400 font-semibold">Same number (A ↔ B)</span> — minor/major swap. e.g. 8A → 8B. Adds colour and lift. Can sound dramatic.
          </p>
          <p>
            <span className="text-sky-400 font-semibold">+7 positions</span> — energy boost. e.g. 8A → 3A. Creates tension; the crowd feels the shift but it works harmonically.
          </p>
          <p>
            <span className="text-red-400 font-semibold">Everything else</span> — clash. Use a cut, breakdown, or FX to mask it — or embrace it as a moment of intentional disruption.
          </p>
        </div>
      </section>
    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function Rule({ label, badge, badgeColor, text }) {
  const colors = {
    green: 'bg-green-900/40 text-green-400',
    amber: 'bg-amber-900/40 text-amber-400',
    sky:   'bg-sky-900/40 text-sky-400',
    red:   'bg-red-900/40 text-red-400',
  }

  return (
    <div className="bg-[#1e293b] rounded-lg px-3 py-2.5 flex items-start gap-3">
      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0 mt-0.5 ${colors[badgeColor]}`}>
        {badge}
      </span>
      <div>
        <span className="text-xs font-semibold text-white">{label} — </span>
        <span className="text-xs text-slate-400">{text}</span>
      </div>
    </div>
  )
}

function TransitionRow({ type, when, desc }) {
  return (
    <div className="bg-[#1e293b] rounded-lg px-3 py-2.5">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-white font-semibold">{type}</span>
        <span className="text-slate-600">·</span>
        <span className="text-slate-500 italic">{when}</span>
      </div>
      <p className="text-slate-400">{desc}</p>
    </div>
  )
}
