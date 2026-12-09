import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  FileCode2,
  Fuel,
  Gauge,
  Layers,
  LogOut,
  RotateCcw,
  Send,
  Ship,
  Waves,
  Wind,
} from 'lucide-react';
import {
  CorridorPreset,
  VesselProfile,
  VoyageComparison,
  WeatherScenarioConfig,
  WeatherScenarioId,
} from '../types/maritime';
import {
  PRIMARY_SHIP_TYPES,
  VESSEL_CLASS_DEFAULTS,
  WEATHER_SCENARIO_PRESETS,
} from '../engine/maritimeData';
import { ScenarioConditionAnalysis } from '../engine/physicsEngine';
import { computePerformanceBreakdown } from '../services/pdfReport';
import { GoogleSignInButton } from './GoogleSignInButton';

interface PerformanceDashboardViewProps {
  corridor: CorridorPreset;
  vessel: VesselProfile;
  shipTypeLabel: string;
  orderedSpeedKt: number;
  scenario: WeatherScenarioConfig;
  scenarioAnalysis: ScenarioConditionAnalysis;
  comparison: VoyageComparison;
  user: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError?: string | null;
  onSelectShipType: (profileId: string) => void;
  onEditShipDefaults: (patch: {
    designSpeedKt?: number;
    typicalRpm?: number;
    typicalFuelMtDay?: number;
  }) => void;
  onResetShipDefaults: () => void;
  onSelectScenario: (scenarioId: WeatherScenarioId) => void;
  onEditScenario: (patch: Partial<WeatherScenarioConfig>) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onOpenSendReport: () => void;
  onOpenComparisonReport: () => void;
  onOpenTechnicalReport: () => void;
}

export const PerformanceDashboardView: React.FC<PerformanceDashboardViewProps> = ({
  corridor,
  vessel,
  shipTypeLabel,
  orderedSpeedKt,
  scenario,
  scenarioAnalysis,
  comparison,
  user,
  accessToken,
  isSigningIn,
  authError,
  onSelectShipType,
  onEditShipDefaults,
  onResetShipDefaults,
  onSelectScenario,
  onEditScenario,
  onGoogleSignIn,
  onGoogleLogout,
  onOpenSendReport,
  onOpenComparisonReport,
  onOpenTechnicalReport,
}) => {
  const { optimized, greatCircle, conservative } = comparison;
  const breakdown = useMemo(() => computePerformanceBreakdown(comparison), [comparison]);

  const [hoveredStepIdx, setHoveredStepIdx] = useState<number | null>(null);
  const [powerChartRoute, setPowerChartRoute] = useState<'optimized' | 'greatCircle'>(
    'greatCircle'
  );

  // 1. Propulsion Power Attribution SVG Chart (Stacked Area)
  const activeRoute = powerChartRoute === 'greatCircle' ? greatCircle : optimized;
  const pW = 640;
  const pH = 220;
  const pPadL = 48;
  const pPadR = 16;
  const pPadT = 16;
  const pPadB = 28;
  const pPlotW = pW - pPadL - pPadR;
  const pPlotH = pH - pPadT - pPadB;

  const maxPowerKw = Math.max(vessel.mcrPowerKw, 7200);
  const maxHour = Math.max(activeRoute.durationHours, 24);

  const buildStackedArea = (
    getTopKw: (s: (typeof activeRoute.timeline)[number]) => number,
    getBottomKw: (s: (typeof activeRoute.timeline)[number]) => number
  ) => {
    const tl = activeRoute.timeline;
    if (tl.length === 0) return '';
    const topPts = tl.map((s) => {
      const x = pPadL + (s.hour / maxHour) * pPlotW;
      const y = pPadT + pPlotH - (Math.min(maxPowerKw, getTopKw(s)) / maxPowerKw) * pPlotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const botPts = [...tl].reverse().map((s) => {
      const x = pPadL + (s.hour / maxHour) * pPlotW;
      const y = pPadT + pPlotH - (Math.min(maxPowerKw, getBottomKw(s)) / maxPowerKw) * pPlotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return `M${topPts.join(' L')} L${botPts.join(' L')} Z`;
  };

  const calmArea = buildStackedArea(
    (s) => s.physics.calmPowerKw + s.physics.foulingPowerKw,
    () => 0
  );
  const waveArea = buildStackedArea(
    (s) => s.physics.calmPowerKw + s.physics.foulingPowerKw + s.physics.addedWavePowerKw,
    (s) => s.physics.calmPowerKw + s.physics.foulingPowerKw
  );
  const windArea = buildStackedArea(
    (s) => s.physics.totalPowerKw,
    (s) => s.physics.calmPowerKw + s.physics.foulingPowerKw + s.physics.addedWavePowerKw
  );

  const hoveredSnap =
    hoveredStepIdx !== null && activeRoute.timeline[hoveredStepIdx]
      ? activeRoute.timeline[hoveredStepIdx]
      : null;

  // 2. Sea-State Histogram Scaling
  const maxBinHours = Math.max(
    12,
    ...breakdown.seaStateBins.flatMap((b) => [b.optHours, b.gcHours])
  );

  // 3. Wave Hs vs Fuel Rate Correlation Scatter
  const scatterW = 520;
  const scatterH = 210;
  const sPadL = 44;
  const sPadR = 16;
  const sPadT = 16;
  const sPadB = 28;
  const sPlotW = scatterW - sPadL - sPadR;
  const sPlotH = scatterH - sPadT - sPadB;
  const maxScatterWave = Math.max(8, greatCircle.maxWaveEncounteredM + 1, scenario.waveHeightM + 1.5);
  const maxScatterFuel =
    Math.max(
      20,
      ...greatCircle.timeline.map((s) => s.physics.fuelRateMtDay),
      ...optimized.timeline.map((s) => s.physics.fuelRateMtDay)
    ) * 1.1;

  // 4. Fuel Attribution Bar Scaling
  const maxFuelBar = Math.max(
    greatCircle.totalFuelMt,
    optimized.totalFuelMt,
    conservative.totalFuelMt,
    100
  );

  const statusTextColor =
    scenarioAnalysis.voyageStatusTone === 'Critical'
      ? 'text-rose-400'
      : scenarioAnalysis.voyageStatusTone === 'Caution'
        ? 'text-amber-400'
        : 'text-emerald-400';

  const statusSymbol =
    scenarioAnalysis.voyageStatusTone === 'Critical'
      ? '✖'
      : scenarioAnalysis.voyageStatusTone === 'Caution'
        ? '▲'
        : '●';

  const handleNumberInput = (raw: string, fallback: number, min: number, max: number) => {
    const val = parseFloat(raw);
    if (Number.isNaN(val)) return fallback;
    return Math.min(max, Math.max(min, val));
  };

  return (
    <div className="p-5 max-w-[1600px] mx-auto space-y-5">
      {/* Top Action & Auth Header */}
      <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-base font-display font-semibold text-slate-100">
            Weather Impact &amp; Voyage Performance Dashboard
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
            <span>{corridor.originCode} → {corridor.destCode}</span>
            <span>·</span>
            <span>{shipTypeLabel} ({vessel.name})</span>
            <span>·</span>
            <span>{scenario.label} Scenario (Simulated Data)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {accessToken && user ? (
            <div className="flex items-center gap-2 text-xs mr-1">
              <span className="text-slate-300">{user.email}</span>
              <button
                type="button"
                onClick={onGoogleLogout}
                title="Sign out of Google"
                className="flex items-center gap-1 px-2.5 py-1.5 text-slate-300 hover:text-slate-100 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <GoogleSignInButton
              onClick={onGoogleSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
            />
          )}

          <button
            type="button"
            onClick={onOpenTechnicalReport}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800/90 hover:bg-slate-800 text-slate-100 border border-slate-700 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 text-cyan-400" />
            Send Technical Report
          </button>

          <button
            type="button"
            onClick={onOpenComparisonReport}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-800/90 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            Comparison Report
          </button>

          <button
            type="button"
            onClick={onOpenSendReport}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send Report
          </button>
        </div>
      </div>

      {authError && (
        <div className="bg-rose-500/10 border border-rose-500/40 rounded-lg px-4 py-2.5 text-xs text-rose-300">
          {authError}
        </div>
      )}

      {/* Ship Type & Weather Scenario Configuration + Direct Analysis Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Ship Type Selector & Editable Defaults */}
        <div className="lg:col-span-6 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Ship className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-semibold text-slate-100">
                Ship Type &amp; Editable Performance Defaults
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-400">
                Preset defaults: Simulated Data
              </span>
              <button
                type="button"
                onClick={onResetShipDefaults}
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRIMARY_SHIP_TYPES.map((st) => {
              const isSelected = vessel.vesselClass === st.vesselClass;
              return (
                <button
                  key={st.vesselClass}
                  type="button"
                  onClick={() => onSelectShipType(st.profileId)}
                  className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-300'
                      : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
            {!PRIMARY_SHIP_TYPES.some((s) => s.vesselClass === vessel.vesselClass) && (
              <span className="px-2.5 py-1.5 text-xs font-medium text-cyan-300">
                Active: {VESSEL_CLASS_DEFAULTS[vessel.vesselClass].label}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Service Speed (kt)
              </label>
              <input
                type="number"
                min={5}
                max={30}
                step={0.2}
                value={orderedSpeedKt}
                onChange={(e) =>
                  onEditShipDefaults({
                    designSpeedKt: handleNumberInput(e.target.value, orderedSpeedKt, 5, 30),
                  })
                }
                className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Service RPM
              </label>
              <input
                type="number"
                min={40}
                max={1600}
                step={2}
                value={vessel.typicalRpm}
                onChange={(e) =>
                  onEditShipDefaults({
                    typicalRpm: handleNumberInput(e.target.value, vessel.typicalRpm, 40, 1600),
                  })
                }
                className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Baseline Fuel (MT/day)
              </label>
              <input
                type="number"
                min={2}
                max={350}
                step={0.5}
                value={vessel.typicalFuelMtDay}
                onChange={(e) =>
                  onEditShipDefaults({
                    typicalFuelMtDay: handleNumberInput(
                      e.target.value,
                      vessel.typicalFuelMtDay,
                      2,
                      350
                    ),
                  })
                }
                className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>
        </div>

        {/* Weather Scenario Selector & Editable Environmental Parameters */}
        <div className="lg:col-span-6 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wind className="w-4 h-4 text-amber-400" />
              <h2 className="text-xs font-semibold text-slate-100">
                Weather Scenario &amp; Sea-State Controls
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">
              Scenarios: Simulated Data
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {(['calm', 'moderate', 'rough', 'storm'] as WeatherScenarioId[]).map((sid) => {
              const preset = WEATHER_SCENARIO_PRESETS[sid];
              const isSelected = scenario.id === sid;
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => onSelectScenario(sid)}
                  className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? sid === 'storm'
                        ? 'bg-rose-500/15 border-rose-500/60 text-rose-300'
                        : sid === 'rough'
                          ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                          : 'bg-cyan-500/15 border-cyan-500/60 text-cyan-300'
                      : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Wind Speed (kt)
              </label>
              <input
                type="number"
                min={0}
                max={80}
                step={1}
                value={scenario.windSpeedKt}
                onChange={(e) =>
                  onEditScenario({
                    windSpeedKt: handleNumberInput(e.target.value, scenario.windSpeedKt, 0, 80),
                  })
                }
                className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Wave Height Hs (m)
              </label>
              <input
                type="number"
                min={0.2}
                max={14}
                step={0.2}
                value={scenario.waveHeightM}
                onChange={(e) =>
                  onEditScenario({
                    waveHeightM: handleNumberInput(e.target.value, scenario.waveHeightM, 0.2, 14),
                  })
                }
                className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Current (kt, +Favorable / -Head)
              </label>
              <input
                type="number"
                min={-4.5}
                max={4.5}
                step={0.1}
                value={scenario.currentKt}
                onChange={(e) =>
                  onEditScenario({
                    currentKt: handleNumberInput(e.target.value, scenario.currentKt, -4.5, 4.5),
                  })
                }
                className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Direct Scenario Outcome Bar (Speed Loss, Fuel Consumption, Voyage Status) */}
      <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg px-4 py-3 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
        <div>
          <div className="text-[11px] text-slate-400">Active Combination (Simulated Data)</div>
          <div className="text-sm font-semibold text-slate-100 mt-0.5">
            {shipTypeLabel} · {scenario.label}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            Effective {scenarioAnalysis.effectiveSogKt.toFixed(1)} kt @ {scenarioAnalysis.effectiveRpm} RPM
          </div>
        </div>

        <div>
          <div className="text-[11px] text-slate-400">Scenario Speed Loss (Through Water)</div>
          <div className="text-lg font-mono font-semibold text-amber-300 tabular-nums mt-0.5">
            -{scenarioAnalysis.speedLossKt.toFixed(2)} kt{' '}
            <span className="text-xs font-normal text-slate-400">
              (-{scenarioAnalysis.speedLossPct.toFixed(1)}%)
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            Current effect:{' '}
            {scenarioAnalysis.currentEffectKt >= 0 ? '+' : ''}
            {scenarioAnalysis.currentEffectKt.toFixed(1)} kt
          </div>
        </div>

        <div>
          <div className="text-[11px] text-slate-400">Scenario Fuel Consumption</div>
          <div className="text-lg font-mono font-semibold text-cyan-300 tabular-nums mt-0.5">
            {scenarioAnalysis.fuelRateMtDay.toFixed(1)} MT/day{' '}
            <span className="text-xs font-normal text-slate-400">
              (+{scenarioAnalysis.fuelPenaltyPct.toFixed(1)}% vs calm)
            </span>
          </div>
        </div>

        <div>
          <div className="text-[11px] text-slate-400">Voyage Status</div>
          <div className={`text-sm font-semibold mt-0.5 ${statusTextColor}`}>
            {statusSymbol} {scenarioAnalysis.voyageStatus}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            Opt. Voyage Fuel: {comparison.optimized.totalFuelMt.toLocaleString()} MT ·{' '}
            {comparison.optimized.durationHours}h
          </div>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Weather Fuel Penalty (GC vs Opt)</span>
            <Fuel className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            +{breakdown.optWeatherFuelMt}{' '}
            <span className="text-xs text-slate-400 font-normal">MT</span>
          </div>
          <div className="text-xs font-mono text-amber-400 tabular-nums mt-1">
            Great Circle penalty: +{breakdown.gcWeatherFuelMt} MT
          </div>
        </div>

        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Avg Weather Speed Loss</span>
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            -{breakdown.optAvgSpeedLossKt.toFixed(2)}{' '}
            <span className="text-xs text-slate-400 font-normal">kt</span>
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums mt-1">
            Great Circle loss: -{breakdown.gcAvgSpeedLossKt.toFixed(2)} kt
          </div>
        </div>

        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Rough Sea Exposure (&ge;4m Hs)</span>
            <Waves className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            {breakdown.optRoughHours}{' '}
            <span className="text-xs text-slate-400 font-normal">hrs</span>
          </div>
          <div className="text-xs font-mono text-emerald-400 tabular-nums mt-1">
            vs {breakdown.gcRoughHours} hrs on Great Circle
          </div>
        </div>

        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Net Weather Optimization Gain</span>
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-semibold text-slate-100 tabular-nums mt-1">
            {comparison.fuelSavedMt >= 0 ? '+' : ''}
            {comparison.fuelSavedMt}{' '}
            <span className="text-xs text-slate-400 font-normal">MT</span>
          </div>
          <div className="text-xs font-mono text-emerald-400 tabular-nums mt-1">
            ${comparison.costSavedUsd.toLocaleString()} · {comparison.co2SavedMt.toFixed(1)} MT CO2
          </div>
        </div>
      </div>

      {/* Charts Row 1: Propulsion Power Attribution + Fuel Weather Decomposition */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chart 1: Stacked Propulsion Power Attribution */}
        <div className="lg:col-span-7 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Propulsion Power Attribution Over Voyage
              </h3>
              <p className="text-xs text-slate-400">
                Calm hull power vs. added wave resistance and wind drag (kW)
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#070B12] border border-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setPowerChartRoute('greatCircle')}
                className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer ${
                  powerChartRoute === 'greatCircle'
                    ? 'bg-slate-800 text-amber-300 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Great Circle
              </button>
              <button
                type="button"
                onClick={() => setPowerChartRoute('optimized')}
                className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer ${
                  powerChartRoute === 'optimized'
                    ? 'bg-slate-800 text-cyan-300 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Optimized
              </button>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${pW} ${pH}`}
            className="w-full h-56"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const xRel = ((e.clientX - rect.left) / rect.width) * pW;
              const frac = Math.max(0, Math.min(1, (xRel - pPadL) / pPlotW));
              const idx = Math.min(
                activeRoute.timeline.length - 1,
                Math.round(frac * (activeRoute.timeline.length - 1))
              );
              setHoveredStepIdx(idx);
            }}
            onMouseLeave={() => setHoveredStepIdx(null)}
          >
            {[0, 0.5, 1].map((f) => {
              const y = pPadT + pPlotH - f * pPlotH;
              const mw = ((maxPowerKw * f) / 1000).toFixed(1);
              return (
                <g key={f}>
                  <line x1={pPadL} y1={y} x2={pW - pPadR} y2={y} stroke="#1E293B" strokeWidth={0.8} />
                  <text
                    x={pPadL - 8}
                    y={y + 3}
                    fill="#64748B"
                    fontSize={10}
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="end"
                  >
                    {mw} MW
                  </text>
                </g>
              );
            })}

            <path d={calmArea} fill="rgba(6, 182, 212, 0.35)" stroke="#06B6D4" strokeWidth={1} />
            <path d={waveArea} fill="rgba(245, 158, 11, 0.45)" stroke="#F59E0B" strokeWidth={1} />
            <path d={windArea} fill="rgba(244, 63, 94, 0.45)" stroke="#F43F5E" strokeWidth={1} />

            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const x = pPadL + f * pPlotW;
              return (
                <text
                  key={f}
                  x={x}
                  y={pH - 8}
                  fill="#64748B"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  textAnchor="middle"
                >
                  T+{Math.round(maxHour * f)}h
                </text>
              );
            })}

            {hoveredSnap && (
              <line
                x1={pPadL + (hoveredSnap.hour / maxHour) * pPlotW}
                y1={pPadT}
                x2={pPadL + (hoveredSnap.hour / maxHour) * pPlotW}
                y2={pPadT + pPlotH}
                stroke="#E2E8F0"
                strokeDasharray="3 3"
              />
            )}
          </svg>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-[11px]">
            <div className="flex items-center gap-4 text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500/60 inline-block" />
                Calm + Fouling
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/60 inline-block" />
                Added Wave Drag
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/60 inline-block" />
                Wind Drag
              </span>
            </div>
            {hoveredSnap && (
              <div className="font-mono tabular-nums text-cyan-300">
                T+{hoveredSnap.hour}h · Total {(hoveredSnap.physics.totalPowerKw / 1000).toFixed(1)} MW (Wave +
                {(hoveredSnap.physics.addedWavePowerKw / 1000).toFixed(1)} MW)
              </div>
            )}
          </div>
        </div>

        {/* Chart 2: Calm vs Weather Fuel Attribution Bars */}
        <div className="lg:col-span-5 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Calm-Water vs. Weather-Added Fuel Burn
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              How much bunker tonnage is consumed purely by waves &amp; wind per strategy
            </p>

            <div className="space-y-4">
              {[optimized, greatCircle, conservative].map((r) => {
                const weatherAdded = Math.max(0, r.totalFuelMt - r.calmBaselineFuelMt);
                const calmPct = (r.calmBaselineFuelMt / maxFuelBar) * 100;
                const weatherPct = (weatherAdded / maxFuelBar) * 100;
                const penaltyRatio =
                  r.calmBaselineFuelMt > 0
                    ? (weatherAdded / r.calmBaselineFuelMt) * 100
                    : 0;

                return (
                  <div key={r.id} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-200">{r.label}</span>
                      <span className="font-mono tabular-nums text-slate-200">
                        {r.totalFuelMt.toLocaleString()} MT{' '}
                        <span className="text-amber-400">(+{penaltyRatio.toFixed(1)}% weather)</span>
                      </span>
                    </div>
                    <div className="h-5 bg-[#070B12] border border-slate-800 rounded overflow-hidden flex">
                      <div
                        style={{ width: `${calmPct}%` }}
                        className="bg-cyan-500/75"
                        title={`Calm baseline: ${r.calmBaselineFuelMt.toFixed(1)} MT`}
                      />
                      <div
                        style={{ width: `${weatherPct}%` }}
                        className="bg-amber-500/85"
                        title={`Weather penalty: +${weatherAdded.toFixed(1)} MT`}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span>Calm Base: {r.calmBaselineFuelMt.toFixed(1)} MT</span>
                      <span>Weather Added: +{weatherAdded.toFixed(1)} MT</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-300 leading-relaxed">
            In the <span className="text-slate-100 font-medium">{scenario.label}</span> scenario, optimized routing shifts average added wave resistance from{' '}
            <span className="font-mono text-amber-300">
              {(breakdown.gcAvgWavePowerKw / 1000).toFixed(2)} MW
            </span>{' '}
            to{' '}
            <span className="font-mono text-cyan-300">
              {(breakdown.optAvgWavePowerKw / 1000).toFixed(2)} MW
            </span>
            .
          </div>
        </div>
      </div>

      {/* Charts Row 2: Sea-State Histogram + Wave Hs vs Fuel Correlation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chart 3: Sea-State Exposure Distribution */}
        <div className="lg:col-span-6 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Sea-State Intensity Exposure (Hours)
              </h3>
              <p className="text-xs text-slate-400">
                Passage hours grouped by Significant Wave Height (Hs)
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-cyan-400 inline-block" />
                Optimized
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" />
                Great Circle
              </span>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            {breakdown.seaStateBins.map((b) => (
              <div key={b.label} className="space-y-1 text-xs">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="font-sans text-slate-300">{b.label}</span>
                  <span className="text-slate-400">
                    Opt {b.optHours}h · GC {b.gcHours}h
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="h-2.5 bg-[#070B12] rounded overflow-hidden">
                    <div
                      style={{ width: `${(b.optHours / maxBinHours) * 100}%` }}
                      className="h-full bg-cyan-500/85 rounded-r"
                    />
                  </div>
                  <div className="h-2.5 bg-[#070B12] rounded overflow-hidden">
                    <div
                      style={{ width: `${(b.gcHours / maxBinHours) * 100}%` }}
                      className="h-full bg-amber-500/80 rounded-r"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Chart 4: Wave Height vs Fuel Rate Scatter Correlation */}
        <div className="lg:col-span-6 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Wave Height vs. Daily Fuel Surge Correlation
              </h3>
              <p className="text-xs text-slate-400">
                Every 3-hour voyage interval plotted by Wave Hs (m) and Fuel Rate (MT/day)
              </p>
            </div>
          </div>

          <svg viewBox={`0 0 ${scatterW} ${scatterH}`} className="w-full h-52">
            {[0, 0.5, 1].map((f) => {
              const y = sPadT + sPlotH - f * sPlotH;
              const val = Math.round(maxScatterFuel * f);
              return (
                <g key={f}>
                  <line x1={sPadL} y1={y} x2={scatterW - sPadR} y2={y} stroke="#1E293B" strokeWidth={0.8} />
                  <text
                    x={sPadL - 6}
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

            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const x = sPadL + f * sPlotW;
              return (
                <text
                  key={f}
                  x={x}
                  y={scatterH - 8}
                  fill="#64748B"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  textAnchor="middle"
                >
                  {(maxScatterWave * f).toFixed(1)}m
                </text>
              );
            })}

            {greatCircle.timeline.map((s, idx) => {
              const cx = sPadL + (s.weather.waveHeightM / maxScatterWave) * sPlotW;
              const cy = sPadT + sPlotH - (s.physics.fuelRateMtDay / maxScatterFuel) * sPlotH;
              return (
                <circle
                  key={`gc-pt-${idx}`}
                  cx={cx}
                  cy={cy}
                  r={3}
                  fill="#F59E0B"
                  fillOpacity={0.55}
                />
              );
            })}

            {optimized.timeline.map((s, idx) => {
              const cx = sPadL + (s.weather.waveHeightM / maxScatterWave) * sPlotW;
              const cy = sPadT + sPlotH - (s.physics.fuelRateMtDay / maxScatterFuel) * sPlotH;
              return (
                <circle
                  key={`opt-pt-${idx}`}
                  cx={cx}
                  cy={cy}
                  r={3}
                  fill="#06B6D4"
                  fillOpacity={0.75}
                />
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
};
