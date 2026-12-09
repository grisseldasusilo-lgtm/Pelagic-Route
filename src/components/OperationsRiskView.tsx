import React, { useMemo, useState } from 'react';
import { Anchor, CalendarClock, Download, ShieldCheck } from 'lucide-react';
import { CorridorPreset, VesselProfile, VoyageComparison } from '../types/maritime';

interface OperationsRiskViewProps {
  corridor: CorridorPreset;
  vessel: VesselProfile;
  comparison: VoyageComparison;
  onExportCsv: () => void;
}

type LogFilter = 'all' | 'alerts' | 'eca';

export const OperationsRiskView: React.FC<OperationsRiskViewProps> = ({
  corridor,
  vessel,
  comparison,
  onExportCsv,
}) => {
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const { optimized, greatCircle, conservative } = comparison;

  const sampledLogs = useMemo(() => {
    const tl = optimized.timeline;
    const base = tl.filter(
      (step, idx) => step.hour % 12 === 0 || idx === tl.length - 1
    );
    if (logFilter === 'alerts') {
      return base.filter((s) => s.physics.overallSafetyState !== 'Nominal');
    }
    if (logFilter === 'eca') {
      return base.filter((s) => s.weather.inEcaZone !== null);
    }
    return base;
  }, [optimized.timeline, logFilter]);

  const formatDateFromHour = (hour: number) => {
    const dep = new Date('2026-12-02T08:00:00Z');
    const target = new Date(dep.getTime() + hour * 3600 * 1000);
    return target.toISOString().slice(5, 16).replace('T', ' ') + 'Z';
  };

  return (
    <div className="p-5 max-w-[1600px] mx-auto space-y-5">
      {/* Top Row: Laycan Schedule Risk + Port Berth Intelligence */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-cyan-400" />
              Laycan Arrival Window & Weather Delay Risk
            </h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Target Laycan: T+{corridor.laycanWindowHours}h ({formatDateFromHour(corridor.laycanWindowHours)})
            </span>
          </div>

          <div className="space-y-3">
            {[optimized, greatCircle, conservative].map((r) => {
              const maxSpan = Math.max(
                corridor.laycanWindowHours * 1.15,
                conservative.durationHours + corridor.portCongestionHours + 24
              );
              const seaPct = (r.durationHours / maxSpan) * 100;
              const waitPct = (corridor.portCongestionHours / maxSpan) * 100;
              const deadlinePct = (corridor.laycanWindowHours / maxSpan) * 100;
              const isLate = r.durationHours > corridor.laycanWindowHours;

              return (
                <div key={r.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">{r.label}</span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-slate-300">
                        Sea ETA: T+{r.durationHours}h ({formatDateFromHour(r.durationHours)})
                      </span>
                      <span
                        className={
                          r.laycanMissProbPct > 45
                            ? 'text-rose-400'
                            : r.laycanMissProbPct > 25
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }
                      >
                        Miss Risk {r.laycanMissProbPct}%
                      </span>
                    </div>
                  </div>
                  <div className="relative h-4 bg-[#070B12] border border-slate-800 rounded overflow-hidden flex">
                    <div
                      style={{ width: `${seaPct}%` }}
                      className={
                        r.id === 'optimized'
                          ? 'bg-cyan-500/80'
                          : r.id === 'greatCircle'
                            ? 'bg-amber-500/75'
                            : 'bg-slate-500/70'
                      }
                    />
                    <div
                      style={{ width: `${waitPct}%` }}
                      className="bg-slate-700/80 border-l border-slate-900"
                      title={`Est. Berth Wait: +${corridor.portCongestionHours}h`}
                    />
                    {/* Laycan deadline marker */}
                    <div
                      style={{ left: `${deadlinePct}%` }}
                      className="absolute top-0 bottom-0 w-0.5 bg-rose-400"
                      title="Contractual Laycan Deadline"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>
                      High-risk storm exposure: {r.highRiskHours}h · Max Hs {r.maxWaveEncounteredM.toFixed(1)}m
                    </span>
                    <span className={isLate ? 'text-rose-400' : 'text-emerald-400'}>
                      {isLate
                        ? `+${r.durationHours - corridor.laycanWindowHours}h past laycan`
                        : `${corridor.laycanWindowHours - r.durationHours}h margin before laycan`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Port Terminal & Berth Advisory */}
        <div className="lg:col-span-5 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2 mb-3">
              <Anchor className="w-4 h-4 text-cyan-400" />
              Port Terminal & Charterparty Summary
            </h3>
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
              <div>
                <span className="text-slate-400 block">Destination Port</span>
                <span className="text-slate-100 font-medium">
                  {corridor.destName} ({corridor.destCode})
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Est. Anchorage Wait</span>
                <span className="font-mono text-amber-300 tabular-nums">
                  +{corridor.portCongestionHours} hrs congestion
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Vessel Draft / Class</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {vessel.designDraftM}m · {vessel.vesselClass}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Cargo Profile</span>
                <span className="text-slate-200 truncate block">{vessel.cargoDescription}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-start gap-2.5 text-xs text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Just-In-Time arrival coordination recommends absorbing the{' '}
              <span className="font-mono text-cyan-300">{corridor.portCongestionHours}h</span>{' '}
              berth queue via slow-steaming rather than waiting at anchor outside{' '}
              {corridor.destCode}.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Row: Master's Passage Plan Waypoint Table */}
      <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800/80">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Master&apos;s Passage Plan & Weather Log (Optimized Route)
            </h3>
            <p className="text-xs text-slate-400">
              12-hour synoptic intervals · {sampledLogs.length} entries shown
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-[#070B12] border border-slate-800 rounded-md">
              {(
                [
                  ['all', 'All Legs'],
                  ['alerts', 'Rough Weather'],
                  ['eca', 'ECA Zones'],
                ] as [LogFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLogFilter(id)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                    logFilter === id
                      ? 'bg-slate-800 text-cyan-300 font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onExportCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              Download CSV
            </button>
          </div>
        </div>

        {sampledLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No passage intervals match the current filter. Switch to &ldquo;All Legs&rdquo; to inspect the full passage plan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 bg-[#080D16]">
                  <th className="py-2.5 px-4">UTC Time</th>
                  <th className="py-2.5 px-3">Position</th>
                  <th className="py-2.5 px-3 text-right">Hdg</th>
                  <th className="py-2.5 px-3 text-right">SOG</th>
                  <th className="py-2.5 px-3 text-right">Wind</th>
                  <th className="py-2.5 px-3 text-right">Wave Hs</th>
                  <th className="py-2.5 px-3 text-right">Roll</th>
                  <th className="py-2.5 px-3 text-right">Fuel Cum.</th>
                  <th className="py-2.5 px-3">Fuel Zone</th>
                  <th className="py-2.5 px-4">Seakeeping State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs font-mono tabular-nums">
                {sampledLogs.map((s) => (
                  <tr key={s.hour} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                      T+{String(s.hour).padStart(3, '0')}h · {formatDateFromHour(s.hour)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                      {Math.abs(s.lat).toFixed(2)}°{s.lat >= 0 ? 'N' : 'S'}{' '}
                      {Math.abs(s.lon).toFixed(2)}°{s.lon >= 0 ? 'E' : 'W'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300">{s.headingDeg}°</td>
                    <td className="py-2.5 px-3 text-right text-cyan-300">
                      {s.physics.effectiveSogKt.toFixed(1)} kt
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300">
                      {s.weather.windSpeedKt.toFixed(0)} kt (B{s.weather.beaufortScale})
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-200">
                      {s.weather.waveHeightM.toFixed(1)} m
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300">
                      ±{s.physics.rollAmplitudeDeg.toFixed(1)}°
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-200">
                      {s.cumulativeFuelMt.toFixed(1)} MT
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-300 whitespace-nowrap">
                      {s.weather.inEcaZone ? 'MGO 0.1% (ECA)' : 'VLSFO 0.5%'}
                    </td>
                    <td className="py-2.5 px-4 font-sans whitespace-nowrap">
                      {s.physics.overallSafetyState === 'Critical' ? (
                        <span className="text-rose-400 font-medium">✖ Critical</span>
                      ) : s.physics.overallSafetyState === 'Caution' ? (
                        <span className="text-amber-400 font-medium">▲ Caution</span>
                      ) : (
                        <span className="text-emerald-400 font-medium">● Nominal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
