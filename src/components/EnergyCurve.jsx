/**
 * EnergyCurve — dual-axis chart showing energy arc and BPM progression.
 *
 * Two Y-axes:
 *   Left  (green) — Energy, 0–100%
 *   Right (sky)   — BPM, auto-scaled to the set's actual tempo range
 *
 * A well-shaped set typically starts mid-energy, builds to a peak around
 * 60–70%, then winds down. The dashed reference line marks that 70% ceiling.
 * The BPM line helps spot jarring tempo jumps before you're in the booth.
 */

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from 'recharts'

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null

  const energy = payload.find(p => p.dataKey === 'energy')
  const bpm    = payload.find(p => p.dataKey === 'bpm')

  return (
    <div className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-2 text-xs shadow-xl">
      <p className="text-white font-medium truncate max-w-[200px] mb-1.5">{label}</p>
      {energy && (
        <p className="text-green-400">
          Energy <span className="font-semibold">{energy.value}%</span>
        </p>
      )}
      {bpm && (
        <p className="text-sky-400">
          BPM <span className="font-semibold">{bpm.value}</span>
        </p>
      )}
    </div>
  )
}

const CustomLegend = () => (
  <div className="flex items-center gap-4 mb-2">
    <span className="flex items-center gap-1.5 text-xs text-slate-400">
      <span className="inline-block w-4 h-0.5 bg-green-500 rounded" />
      Energy
    </span>
    <span className="flex items-center gap-1.5 text-xs text-slate-400">
      <span className="inline-block w-4 h-0.5 bg-sky-400 rounded" />
      BPM
    </span>
  </div>
)

export default function EnergyCurve({ tracks }) {
  const data = tracks.map((track, index) => ({
    label: `${index + 1}. ${track.artist}`,
    // null if audio features unavailable — Recharts skips null points cleanly
    energy: track.audioFeatures?.energy != null
      ? Math.round(track.audioFeatures.energy * 100)
      : null,
    bpm: track.audioFeatures?.tempo ?? null,
  }))

  // Calculate a sensible BPM axis range: centre on the median with ±15 padding
  const bpmValues = data.map(d => d.bpm).filter(Boolean)
  const bpmMin = bpmValues.length ? Math.min(...bpmValues) - 8 : 100
  const bpmMax = bpmValues.length ? Math.max(...bpmValues) + 8 : 160

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
          Energy &amp; BPM
        </p>
        <CustomLegend />
      </div>

      <ResponsiveContainer width="100%" height={120}>
        <LineChart
          data={data}
          margin={{ top: 4, right: 40, bottom: 0, left: -20 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />

          <XAxis
            dataKey="label"
            tick={{ fill: '#475569', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => val.split('.')[0]}
          />

          {/* Left axis — Energy % */}
          <YAxis
            yAxisId="energy"
            domain={[0, 100]}
            tick={{ fill: '#475569', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `${v}%`}
          />

          {/* Right axis — BPM */}
          <YAxis
            yAxisId="bpm"
            orientation="right"
            domain={[bpmMin, bpmMax]}
            tick={{ fill: '#475569', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => `${v}`}
          />

          <Tooltip content={<CustomTooltip />} />

          {/* Soft reference line at 70% energy — the "peak" ceiling */}
          <ReferenceLine
            yAxisId="energy"
            y={70}
            stroke="#22c55e"
            strokeDasharray="4 4"
            strokeOpacity={0.2}
          />

          {/* Energy line */}
          <Line
            yAxisId="energy"
            type="monotone"
            dataKey="energy"
            stroke="#22c55e"
            strokeWidth={2}
            dot={{ fill: '#22c55e', r: 3, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: '#22c55e', strokeWidth: 0 }}
          />

          {/* BPM line */}
          <Line
            yAxisId="bpm"
            type="monotone"
            dataKey="bpm"
            stroke="#38bdf8"
            strokeWidth={1.5}
            strokeDasharray="5 3"
            dot={{ fill: '#38bdf8', r: 2.5, strokeWidth: 0 }}
            activeDot={{ r: 4, fill: '#38bdf8', strokeWidth: 0 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
