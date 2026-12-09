import React, { useEffect, useMemo, useState } from 'react';
import { CheckSquare, Download, Layers, Send, Square, X } from 'lucide-react';
import {
  CorridorPreset,
  OptimizationObjective,
  ScenarioCombinationSelection,
  VesselProfile,
  WeatherScenarioConfig,
  WeatherScenarioId,
} from '../types/maritime';
import {
  PRIMARY_SHIP_TYPES,
  VESSEL_PROFILES,
  WEATHER_SCENARIO_PRESETS,
} from '../engine/maritimeData';
import { evaluateScenarioConditionAnalysis } from '../engine/physicsEngine';
import { ComparisonPdfRow, generateComparisonPdfReport } from '../services/pdfReport';

interface ComparisonReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  corridor: CorridorPreset;
  activeVessel: VesselProfile;
  activeScenario: WeatherScenarioConfig;
  allVessels: VesselProfile[];
  objective: OptimizationObjective;
  hullFoulingPct: number;
  loadingFactor: number;
  onProceedToSend: (rows: ComparisonPdfRow[]) => void;
}

const SCENARIO_IDS: WeatherScenarioId[] = ['calm', 'moderate', 'rough', 'storm'];

export const ComparisonReportModal: React.FC<ComparisonReportModalProps> = ({
  isOpen,
  onClose,
  corridor,
  activeVessel,
  activeScenario,
  allVessels,
  objective,
  hullFoulingPct,
  loadingFactor,
  onProceedToSend,
}) => {
  const [selected, setSelected] = useState<ScenarioCombinationSelection[]>([
    { vesselId: 'ulcv-14k', scenarioId: 'calm' },
    { vesselId: 'ulcv-14k', scenarioId: 'storm' },
    { vesselId: 'capesize-180k', scenarioId: 'rough' },
    { vesselId: 'pax-ferry-42k', scenarioId: 'moderate' },
    { vesselId: 'ocean-tug-85', scenarioId: 'storm' },
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const toggleCombination = (vesselId: string, scenarioId: WeatherScenarioId) => {
    setSelected((prev) => {
      const exists = prev.some(
        (c) => c.vesselId === vesselId && c.scenarioId === scenarioId
      );
      if (exists) {
        return prev.filter(
          (c) => !(c.vesselId === vesselId && c.scenarioId === scenarioId)
        );
      }
      return [...prev, { vesselId, scenarioId }];
    });
  };

  const applyQuickSelection = (preset: 'diverse' | 'activeShipAll' | 'stormFleet') => {
    if (preset === 'diverse') {
      setSelected([
        { vesselId: 'ulcv-14k', scenarioId: 'calm' },
        { vesselId: 'ulcv-14k', scenarioId: 'storm' },
        { vesselId: 'capesize-180k', scenarioId: 'rough' },
        { vesselId: 'pax-ferry-42k', scenarioId: 'moderate' },
        { vesselId: 'ocean-tug-85', scenarioId: 'storm' },
      ]);
    } else if (preset === 'activeShipAll') {
      setSelected(
        SCENARIO_IDS.map((scenarioId) => ({
          vesselId: activeVessel.id,
          scenarioId,
        }))
      );
    } else {
      setSelected(
        PRIMARY_SHIP_TYPES.map((s) => ({
          vesselId: s.profileId,
          scenarioId: 'storm',
        }))
      );
    }
  };

  const computedRows: ComparisonPdfRow[] = useMemo(() => {
    if (!isOpen) return [];
    return selected
      .map((combo) => {
        const vessel =
          combo.vesselId === activeVessel.id
            ? activeVessel
            : allVessels.find((v) => v.id === combo.vesselId) ??
              VESSEL_PROFILES.find((v) => v.id === combo.vesselId);
        if (!vessel) return null;

        const scenario =
          combo.scenarioId === activeScenario.id
            ? activeScenario
            : WEATHER_SCENARIO_PRESETS[combo.scenarioId];

        const shipTypeMeta = PRIMARY_SHIP_TYPES.find(
          (t) => t.vesselClass === vessel.vesselClass
        );
        const shipTypeLabel = shipTypeMeta?.label ?? vessel.vesselClass;

        const analysis = evaluateScenarioConditionAnalysis({
          vessel,
          corridor,
          scenario,
          orderedSpeedKt: vessel.designSpeedKt,
          objective,
          hullFoulingPct,
          loadingFactor,
          shipTypeLabel,
        });

        return { analysis, scenario, vessel };
      })
      .filter((r): r is ComparisonPdfRow => r !== null);
  }, [
    isOpen,
    selected,
    activeVessel,
    activeScenario,
    allVessels,
    corridor,
    objective,
    hullFoulingPct,
    loadingFactor,
  ]);

  if (!isOpen) return null;

  const handleDownloadComparison = () => {
    if (computedRows.length === 0) return;
    const { blob, fileName } = generateComparisonPdfReport({
      corridor,
      rows: computedRows,
      objective,
      hullFoulingPct,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comparison-report-title"
    >
      <div className="bg-[#0B111C] border border-slate-800 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#080D16]">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-cyan-400" />
            <div>
              <h2 id="comparison-report-title" className="text-sm font-semibold text-slate-100">
                Multi-Combination Comparison Report Builder
              </h2>
              <p className="text-[11px] text-slate-400">
                Select multiple Ship Type &amp; Weather Scenario combinations (Preset values are Simulated Data)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison builder"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-300 font-medium">
              01. Select Ship Type × Weather Scenario Matrix ({selected.length} selected)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applyQuickSelection('diverse')}
                className="px-2.5 py-1 text-[11px] bg-[#070B12] hover:bg-slate-800 border border-slate-800 rounded text-slate-300 cursor-pointer"
              >
                Fleet Sample (5)
              </button>
              <button
                type="button"
                onClick={() => applyQuickSelection('activeShipAll')}
                className="px-2.5 py-1 text-[11px] bg-[#070B12] hover:bg-slate-800 border border-slate-800 rounded text-slate-300 cursor-pointer"
              >
                Active Ship × All Weather (4)
              </button>
              <button
                type="button"
                onClick={() => applyQuickSelection('stormFleet')}
                className="px-2.5 py-1 text-[11px] bg-[#070B12] hover:bg-slate-800 border border-slate-800 rounded text-slate-300 cursor-pointer"
              >
                All 5 Ship Types × Storm
              </button>
            </div>
          </div>

          {/* Interactive Matrix Selector */}
          <div className="overflow-x-auto border border-slate-800 rounded-md">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#080D16] border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 px-3">Ship Type (Simulated Defaults)</th>
                  {SCENARIO_IDS.map((sid) => {
                    const sc =
                      sid === activeScenario.id
                        ? activeScenario
                        : WEATHER_SCENARIO_PRESETS[sid];
                    return (
                      <th key={sid} className="py-2 px-3 text-center">
                        <div>{sc.label}</div>
                        <div className="font-mono text-[10px] text-slate-500 font-normal">
                          {sc.windSpeedKt}kt · {sc.waveHeightM}m
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {PRIMARY_SHIP_TYPES.map((ship) => {
                  const vesselId =
                    activeVessel.vesselClass === ship.vesselClass
                      ? activeVessel.id
                      : ship.profileId;
                  const prof =
                    vesselId === activeVessel.id
                      ? activeVessel
                      : allVessels.find((v) => v.id === vesselId);

                  return (
                    <tr key={ship.vesselClass} className="hover:bg-slate-800/20">
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-200">{ship.label}</div>
                        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {prof?.designSpeedKt} kt · {prof?.typicalRpm} RPM ·{' '}
                          {prof?.typicalFuelMtDay} MT/d
                        </div>
                      </td>
                      {SCENARIO_IDS.map((sid) => {
                        const checked = selected.some(
                          (c) => c.vesselId === vesselId && c.scenarioId === sid
                        );
                        return (
                          <td key={sid} className="py-2 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => toggleCombination(vesselId, sid)}
                              className={`inline-flex items-center justify-center p-1.5 rounded border transition-colors cursor-pointer ${
                                checked
                                  ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                                  : 'bg-[#070B12] border-slate-800 text-slate-500 hover:text-slate-300'
                              }`}
                              aria-label={`Toggle ${ship.label} in ${sid} scenario`}
                            >
                              {checked ? (
                                <CheckSquare className="w-4 h-4" />
                              ) : (
                                <Square className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Live Computed Comparison Preview Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-slate-300 font-medium">
                02. Live Simulation Preview (Included in PDF · Simulated Data)
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Corridor: {corridor.originCode} → {corridor.destCode}
              </span>
            </div>

            {computedRows.length === 0 ? (
              <div className="p-6 text-center border border-slate-800 rounded text-slate-400">
                Select at least one Ship Type × Weather Scenario combination above.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-800 rounded-md">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#080D16] border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 px-3">Ship Type</th>
                      <th className="py-2 px-3">Scenario</th>
                      <th className="py-2 px-3 text-right">Eff. SOG</th>
                      <th className="py-2 px-3 text-right">Speed Loss</th>
                      <th className="py-2 px-3 text-right">RPM</th>
                      <th className="py-2 px-3 text-right">Fuel Rate</th>
                      <th className="py-2 px-3 text-right">Voyage Total</th>
                      <th className="py-2 px-3">Voyage Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {computedRows.map((r, i) => (
                      <tr key={`${r.vessel.id}-${r.scenario.id}-${i}`} className="hover:bg-slate-800/20">
                        <td className="py-2 px-3 font-sans text-slate-100 font-medium">
                          {r.analysis.shipTypeLabel}
                        </td>
                        <td className="py-2 px-3 font-sans text-slate-300">
                          {r.scenario.label}{' '}
                          <span className="font-mono text-[11px] text-slate-400">
                            ({r.scenario.windSpeedKt}kt/{r.scenario.waveHeightM}m)
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <div className="text-cyan-300">{r.analysis.effectiveSogKt.toFixed(1)} kt</div>
                          <div className="text-[10px] text-slate-400">
                            Current effect: {r.analysis.currentEffectKt >= 0 ? '+' : ''}
                            {r.analysis.currentEffectKt.toFixed(1)} kt
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right text-amber-300">
                          -{r.analysis.speedLossKt.toFixed(1)} kt ({r.analysis.speedLossPct}%)
                        </td>
                        <td className="py-2 px-3 text-right text-slate-300">
                          {r.analysis.effectiveRpm}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-200">
                          {r.analysis.fuelRateMtDay.toFixed(1)} MT/d
                        </td>
                        <td className="py-2 px-3 text-right text-slate-300">
                          {r.analysis.voyageTotalFuelMt.toLocaleString()} MT
                        </td>
                        <td className="py-2 px-3 font-sans whitespace-nowrap">
                          <span
                            className={
                              r.analysis.voyageStatusTone === 'Critical'
                                ? 'text-rose-400 font-medium'
                                : r.analysis.voyageStatusTone === 'Caution'
                                  ? 'text-amber-400 font-medium'
                                  : 'text-emerald-400 font-medium'
                            }
                          >
                            {r.analysis.voyageStatusTone === 'Critical'
                              ? '✖ Critical'
                              : r.analysis.voyageStatusTone === 'Caution'
                                ? '▲ Caution'
                                : '● Nominal'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#080D16] flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={computedRows.length === 0}
            onClick={handleDownloadComparison}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 hover:bg-slate-800 rounded border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            Download Comparison PDF
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-800/70 hover:bg-slate-800 rounded border border-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={computedRows.length === 0}
              onClick={() => onProceedToSend(computedRows)}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-500 hover:bg-cyan-400 rounded transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Send Comparison PDF to Drive &amp; Gmail
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
