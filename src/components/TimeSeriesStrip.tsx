import React, { useMemo, useState } from 'react';
import { VoyageComparison } from '../types/maritime';

interface TimeSeriesStripProps {
  comparison: VoyageComparison;
  currentHour: number;
  onScrubHour: (hour: number) => void;
}

type TelemetryMetric = 'wave' | 'speed' | 'fuel' | 'roll';

export const TimeSeriesStrip: React.FC<TimeSeriesStripProps> = ({
  comparison,
  currentHour,
  onScrubHour,
}) => {
  const [metric, setMetric] = useState<TelemetryMetric>('wave');

  const maxHour = Math.max(
    comparison.greatCircle.durationHours,
    comparison.optimized.durationHours,
    comparison.conservative.durationHours,
    24
  );

  const width = 920;
  const height = 148;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const metricConfig = useMemo(() => {
    switch (metric) {
      case 'wave':
        return {
          label: 'Significant Wave Height (m)',
          unit: 'm',
          maxY: 12,
          getValue: (s: VoyageComparison['optimized']['timeline'][number]) => s.weather.waveHeightM,
        };
      case 'speed':
        return {
          label: 'Speed Over Ground (kt)',
          unit: 'kt',
          maxY: 24,
          getValue: (s: VoyageComparison['optimized']['timeline'][number]) => s.physics.effectiveSogKt,
        };
      case 'fuel':
        return {
          label: 'Fuel Consumption Rate (MT/day)',
          unit: 'MT/d',
          maxY: 180,
          getValue: (s: VoyageComparison['optimized']['timeline'][number]) => s.physics.fuelRateMtDay,
        };
      case 'roll':
        return {
          label: 'Predicted Roll Amplitude (deg)',
          unit: '°',
          maxY: 28,
          getValue: (s: VoyageComparison['optimized']['timeline'][number]) => s.physics.rollAmplitudeDeg,
        };
    }
  }, [metric]);

  const dynamicMaxY = useMemo(() => {
    let peak = 0;
    for (const r of [comparison.greatCircle, comparison.optimized]) {
      for (const s of r.timeline) {
        peak = Math.max(peak, metricConfig.getValue(s));
      }
    }
    if (metric === 'wave') return Math.max(6, Math.ceil(peak + 1));
    if (metric === 'speed') return Math.max(18, Math.ceil(peak + 2));
    if (metric === 'roll') return Math.max(12, Math.ceil(peak + 3));
    return Math.max(60, Math.ceil((peak * 1.15) / 10) * 10);
  }, [comparison, metric, metricConfig]);

  const toPath = (timeline: VoyageComparison['optimized']['timeline']) => {
    return timeline
      .map((s, idx) => {
        const x = padL + (s.hour / maxHour) * plotW;
        const y = padT + plotH - (metricConfig.getValue(s) / dynamicMaxY) * plotH;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const gcPath = useMemo(
    () => toPath(comparison.greatCircle.timeline),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [comparison.greatCircle, metric, dynamicMaxY, maxHour]
  );
  const optPath = useMemo(
    () => toPath(comparison.optimized.timeline),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [comparison.optimized, metric, dynamicMaxY, maxHour]
  );

  const cursorX = padL + (Math.min(currentHour, maxHour) / maxHour) * plotW;

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padL, Math.min(width - padR, relX));
    const hour = Math.round(((clampedX - padL) / plotW) * maxHour);
    onScrubHour(hour);
  };

  const yTicks = [0, 0.5, 1].map((f) => ({
    val: Math.round(dynamicMaxY * f),
    y: padT + plotH - f * plotH,
  }));

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    hour: Math.round(maxHour * f),
    x: padL + f * plotW,
  }));

  return (
    <div className="bg-[#0B111C] border-t border-slate-800/90 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-4">
          <h3 className="text-xs font-semibold text-slate-200 tracking-wide">
            Voyage Profile · {metricConfig.label}
          </h3>
          <div className="flex items-center gap-4 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-cyan-400 inline-block" />
              Weather-Optimized
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-400 inline-block" />
              Great Circle
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#070B12] p-0.5 rounded-md border border-slate-800">
          {(
            [
              ['wave', 'Wave Hs'],
              ['speed', 'SOG'],
              ['fuel', 'Fuel Rate'],
              ['roll', 'Roll Angle'],
            ] as [TelemetryMetric, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMetric(id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                metric === id
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        onClick={handleSvgClick}
        className="w-full h-36 cursor-pointer overflow-visible"
      >
        {/* Horizontal Gridlines */}
        {yTicks.map((t) => (
          <g key={t.val}>
            <line
              x1={padL}
              y1={t.y}
              x2={width - padR}
              y2={t.y}
              stroke="#1E293B"
              strokeWidth={0.8}
            />
            <text
              x={padL - 8}
              y={t.y + 3}
              fill="#64748B"
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
              textAnchor="end"
            >
              {t.val}
            </text>
          </g>
        ))}

        {/* X Axis Ticks */}
        {xTicks.map((t) => (
          <text
            key={t.hour}
            x={t.x}
            y={height - 6}
            fill="#64748B"
            fontSize={10}
            fontFamily="JetBrains Mono, monospace"
            textAnchor="middle"
          >
            T+{t.hour}h
          </text>
        ))}

        {/* Great Circle Baseline Curve */}
        <path
          d={gcPath}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={1.6}
          strokeDasharray="5 4"
          strokeOpacity={0.85}
        />

        {/* Optimized Route Curve */}
        <path d={optPath} fill="none" stroke="#06B6D4" strokeWidth={2.2} />

        {/* Interactive Time Scrubber Line */}
        <line
          x1={cursorX}
          y1={padT}
          x2={cursorX}
          y2={padT + plotH}
          stroke="#E2E8F0"
          strokeWidth={1.2}
          strokeDasharray="2 2"
        />
        <circle cx={cursorX} cy={padT} r={3.5} fill="#06B6D4" />
      </svg>
    </div>
  );
};
