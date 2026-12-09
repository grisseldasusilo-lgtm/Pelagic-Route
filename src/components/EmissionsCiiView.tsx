import React, { useMemo } from 'react';
import { Fuel, Gauge, Leaf, TrendingDown } from 'lucide-react';
import { CorridorPreset, VesselProfile, VoyageComparison } from '../types/maritime';

interface EmissionsCiiViewProps {
  corridor: CorridorPreset;
  vessel: VesselProfile;
  comparison: VoyageComparison;
  orderedSpeedKt: number;
  hullFoulingPct: number;
  onChangeOrderedSpeed: (spd: number) => void;
  onChangeFoulingPct: (pct: number) => void;
}

export const EmissionsCiiView: React.FC<EmissionsCiiViewProps> = ({
  corridor,
  vessel,
  comparison,
  orderedSpeedKt,
  hullFoulingPct,
  onChangeOrderedSpeed,
  onChangeFoulingPct,
}) => {
  const { greatCircle, optimized, conservative } = comparison;

  // Compute speed-vs-fuel sweep curve for JIT Slow-Steaming visualization
  const speedCurvePoints = useMemo(() => {
    const pts: { speed: number; fuelMt: number; hours: number; co2Mt: number }[] = [];
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const spd =
        vessel.minSpeedKt + ((vessel.maxSpeedKt - vessel.minSpeedKt) * i) / steps;
      const ratio = spd / Math.max(1, orderedSpeedKt);
      // Admiralty cubic scaling over voyage distance (duration scales inversely with speed)
      const estHours = optimized.durationHours / ratio;
      const estFuel = optimized.totalFuelMt * Math.pow(ratio, 2.05);
      pts.push({
        speed: Number(spd.toFixed(1)),
        fuelMt: Number(estFuel.toFixed(1)),
        hours: Number(estHours.toFixed(0)),
        co2Mt: Number((estFuel * 3.114).toFixed(1)),
      });
    }
    return pts;
  }, [vessel, orderedSpeedKt, optimized]);

  const svgW = 540;
  const svgH = 210;
  const padL = 48;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxFuelCurve = Math.max(...speedCurvePoints.map((p) => p.fuelMt), 100);
  const minFuelCurve = Math.min(...speedCurvePoints.map((p) => p.fuelMt), 0) * 0.85;

  const curvePath = speedCurvePoints
    .map((p, i) => {
      const x =
        padL +
        ((p.speed - vessel.minSpeedKt) / Math.max(1, vessel.maxSpeedKt - vessel.minSpeedKt)) *
          plotW;
      const y =
        padT +
        plotH -
        ((p.fuelMt - minFuelCurve) / Math.max(1, maxFuelCurve - minFuelCurve)) * plotH;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const currentX =
    padL +
    ((orderedSpeedKt - vessel.minSpeedKt) /
      Math.max(1, vessel.maxSpeedKt - vessel.minSpeedKt)) *
      plotW;
  const currentY =
    padT +
    plotH -
    ((optimized.totalFuelMt - minFuelCurve) / Math.max(1, maxFuelCurve - minFuelCurve)) *
      plotH;

  const ciiGrades: { grade: 'A' | 'B' | 'C' | 'D' | 'E'; threshold: number; color: string }[] = [
    { grade: 'A', threshold: 0.83, color: 'bg-emerald-500' },
    { grade: 'B', threshold: 0.94, color: 'bg-cyan-500' },
    { grade: 'C', threshold: 1.07, color: 'bg-slate-400' },
    { grade: 'D', threshold: 1.19, color: 'bg-amber-500' },
    { grade: 'E', threshold: 1.4, color: 'bg-rose-500' },
  ];

  const foulingAnnualPenaltyMt = Number(
    ((optimized.calmBaselineFuelMt * (hullFoulingPct / 100)) * 18).toFixed(0)
  );
  const foulingAnnualCostUsd = Math.round(foulingAnnualPenaltyMt * corridor.bunkerPriceVlsfo);

  return (
    <div className="p-5 max-w-[1600px] mx-auto space-y-5">
      {/* Top 4-KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Voyage Fuel Saved</span>
            <Fuel className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            {comparison.fuelSavedMt > 0 ? `+${comparison.fuelSavedMt}` : comparison.fuelSavedMt}{' '}
            <span className="text-xs text-slate-400 font-normal">MT</span>
          </div>
          <div className="text-xs font-mono text-emerald-400 tabular-nums mt-1">
            {comparison.fuelSavedPct.toFixed(1)}% vs Great Circle
          </div>
        </div>

        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>CO2 Emissions Abated</span>
            <Leaf className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            {comparison.co2SavedMt.toFixed(1)}{' '}
            <span className="text-xs text-slate-400 font-normal">MT CO2</span>
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums mt-1">
            Optimized total: {optimized.co2Mt.toLocaleString()} MT
          </div>
        </div>

        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Total Bunker + EU ETS Saved</span>
            <TrendingDown className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            ${comparison.costSavedUsd.toLocaleString()}
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums mt-1">
            ETS exposure: ${optimized.etsCostUsd.toLocaleString()}
          </div>
        </div>

        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>IMO CII Voyage Rating</span>
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            Grade {optimized.ciiGrade}{' '}
            <span className="text-xs text-slate-400 font-normal">
              ({optimized.ciiValue.toFixed(2)} g/t·nm)
            </span>
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums mt-1">
            Baseline GC: Grade {greatCircle.ciiGrade} ({greatCircle.ciiValue.toFixed(2)})
          </div>
        </div>
      </div>

      {/* Main 2-Column Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Speed-Fuel JIT Curve & Biofouling Impact (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Just-In-Time (JIT) Speed–Fuel Optimization Curve
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Explore how ordered steaming speed trades passage duration against cubic bunker consumption.
                </p>
              </div>
              <span className="text-xs font-mono text-cyan-300 tabular-nums">
                Current: {orderedSpeedKt.toFixed(1)} kt
              </span>
            </div>

            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-52 mb-3">
              {[0, 0.5, 1].map((f) => {
                const y = padT + plotH - f * plotH;
                const val = Math.round(minFuelCurve + (maxFuelCurve - minFuelCurve) * f);
                return (
                  <g key={f}>
                    <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="#1E293B" strokeWidth={0.8} />
                    <text
                      x={padL - 8}
                      y={y + 3}
                      fill="#64748B"
                      fontSize={10}
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="end"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {speedCurvePoints
                .filter((_, idx) => idx % 3 === 0 || idx === speedCurvePoints.length - 1)
                .map((p) => {
                  const x =
                    padL +
                    ((p.speed - vessel.minSpeedKt) /
                      Math.max(1, vessel.maxSpeedKt - vessel.minSpeedKt)) *
                      plotW;
                  return (
                    <text
                      key={p.speed}
                      x={x}
                      y={svgH - 8}
                      fill="#64748B"
                      fontSize={10}
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="middle"
                    >
                      {p.speed} kt
                    </text>
                  );
                })}

              <path d={curvePath} fill="none" stroke="#06B6D4" strokeWidth={2.4} />
              <line
                x1={currentX}
                y1={padT}
                x2={currentX}
                y2={padT + plotH}
                stroke="#475569"
                strokeDasharray="3 3"
              />
              <circle cx={currentX} cy={currentY} r={5} fill="#06B6D4" stroke="#070B12" strokeWidth={1.5} />
            </svg>

            <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-slate-800/80">
              <div className="flex-1 min-w-[200px]">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Adjust Ordered Speed</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {orderedSpeedKt.toFixed(1)} kt · ETA {optimized.durationHours}h
                  </span>
                </div>
                <input
                  type="range"
                  min={vessel.minSpeedKt}
                  max={vessel.maxSpeedKt}
                  step={0.2}
                  value={orderedSpeedKt}
                  onChange={(e) => onChangeOrderedSpeed(parseFloat(e.target.value))}
                  className="w-full telemetry-slider"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeOrderedSpeed(
                    Number(Math.max(vessel.minSpeedKt, vessel.designSpeedKt * 0.88).toFixed(1))
                  )
                }
                className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded border border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Apply Eco-Steaming ({(vessel.designSpeedKt * 0.88).toFixed(1)} kt)
              </button>
            </div>
          </div>

          {/* Hull Biofouling Impact */}
          <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-100">
                Hull Biofouling & Propeller Cleaning Simulator
              </h3>
              <span className="text-xs font-mono text-amber-400 tabular-nums">
                +{hullFoulingPct}% Frictional Drag
              </span>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              Marine growth increases hull skin friction across every nautical mile. Simulate hull cleaning prior to departure:
            </p>
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={hullFoulingPct}
              onChange={(e) => onChangeFoulingPct(parseInt(e.target.value, 10))}
              className="w-full telemetry-slider mb-3"
            />
            <div className="grid grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-800/80">
              <div>
                <span className="text-slate-400 block">Voyage Drag Penalty</span>
                <span className="font-mono text-slate-100 tabular-nums text-sm font-semibold">
                  +{(optimized.calmBaselineFuelMt * (hullFoulingPct / 100)).toFixed(1)} MT
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Annualized Fuel Waste</span>
                <span className="font-mono text-amber-300 tabular-nums text-sm font-semibold">
                  {foulingAnnualPenaltyMt.toLocaleString()} MT/yr
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Hull Cleaning ROI</span>
                <span className="font-mono text-emerald-400 tabular-nums text-sm font-semibold">
                  ${foulingAnnualCostUsd.toLocaleString()}/yr
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: IMO CII Calibration & ECA Fuel Switch Split (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-slate-100 mb-1">
              IMO CII Compliance Band (2026 Target: {vessel.ciiRequired2026} gCO2/dwt·nm)
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Weather routing reduces added wave resistance and keeps attained CII inside superior bands.
            </p>

            {/* CII Band Bar */}
            <div className="flex h-3 rounded overflow-hidden mb-3">
              {ciiGrades.map((b) => (
                <div key={b.grade} className={`flex-1 ${b.color} opacity-80`} title={`Band ${b.grade}`} />
              ))}
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-4">
              <span>A (Superior)</span>
              <span>B</span>
              <span>C (Required)</span>
              <span>D</span>
              <span>E (Action)</span>
            </div>

            <div className="space-y-2.5 text-xs">
              {[optimized, greatCircle, conservative].map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between py-2 border-b border-slate-800/70 last:border-b-0"
                >
                  <div>
                    <div className="font-medium text-slate-200">{r.label}</div>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {r.co2Mt.toLocaleString()} MT CO2 · {r.distanceNm.toLocaleString()} NM
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="text-sm font-semibold text-slate-100">
                      Grade {r.ciiGrade}
                    </span>
                    <div className="text-[11px] text-slate-400">{r.ciiValue.toFixed(2)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
            <h3 className="text-sm font-semibold text-slate-100 mb-1">
              ECA / SECA Fuel Switchover & Bunker Split
            </h3>
            <p className="text-xs text-slate-400 mb-3">
              Automatic fuel grade accounting inside 0.10% sulfur Emission Control Areas (MGO ${corridor.bunkerPriceMgo}/MT vs VLSFO ${corridor.bunkerPriceVlsfo}/MT).
            </p>

            <div className="space-y-3 text-xs">
              {[optimized, greatCircle].map((r) => {
                const ecaPct = r.totalFuelMt > 0 ? (r.ecaFuelMt / r.totalFuelMt) * 100 : 0;
                return (
                  <div key={r.id} className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-200 font-medium">{r.label}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        ${(r.fuelCostUsd + r.etsCostUsd).toLocaleString()} total
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-800 rounded overflow-hidden flex">
                      <div
                        style={{ width: `${ecaPct}%` }}
                        className="bg-emerald-500"
                        title={`MGO 0.1% S: ${r.ecaFuelMt} MT`}
                      />
                      <div
                        style={{ width: `${100 - ecaPct}%` }}
                        className="bg-cyan-500"
                        title={`VLSFO 0.5% S: ${r.vlsfoFuelMt} MT`}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span>MGO (ECA): {r.ecaFuelMt.toFixed(1)} MT</span>
                      <span>VLSFO (Open Sea): {r.vlsfoFuelMt.toFixed(1)} MT</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
