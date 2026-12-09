import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Compass,
  Download,
  Pause,
  Play,
  RotateCcw,
  Route,
  Ship,
  Sliders,
} from 'lucide-react';
import {
  CORRIDOR_PRESETS,
  PORT_DIRECTORY,
  PRIMARY_SHIP_TYPES,
  VESSEL_CLASS_DEFAULTS,
  VESSEL_PROFILES,
  WEATHER_SCENARIO_PRESETS,
  buildCustomCorridorFromPorts,
} from './engine/maritimeData';
import {
  evaluateScenarioConditionAnalysis,
  getSnapshotAtHour,
  runFullVoyageOptimization,
} from './engine/physicsEngine';
import {
  AppTab,
  CorridorPreset,
  OptimizationObjective,
  ReportKind,
  VesselProfile,
  WeatherScenarioConfig,
  WeatherScenarioId,
} from './types/maritime';
import {
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './services/googleWorkspace';
import { ComparisonPdfRow } from './services/pdfReport';
import { NauticalChart } from './components/NauticalChart';
import { TimeSeriesStrip } from './components/TimeSeriesStrip';
import { ShipSimulatorView } from './components/ShipSimulatorView';
import { PerformanceDashboardView } from './components/PerformanceDashboardView';
import { EmissionsCiiView } from './components/EmissionsCiiView';
import { OperationsRiskView } from './components/OperationsRiskView';
import { VesselCustomizerModal } from './components/VesselCustomizerModal';
import { RouteEditorModal } from './components/RouteEditorModal';
import { SendReportModal } from './components/SendReportModal';
import { ComparisonReportModal } from './components/ComparisonReportModal';

const CUSTOM_VESSELS_STORAGE_KEY = 'pelagic_route_custom_vessels_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('chart');
  const [corridorId, setCorridorId] = useState<string>(CORRIDOR_PRESETS[0].id);

  const [vessels, setVessels] = useState<VesselProfile[]>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_VESSELS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as VesselProfile[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map((v) => {
            const clsDefaults = VESSEL_CLASS_DEFAULTS[v.vesselClass] ?? VESSEL_CLASS_DEFAULTS.Container;
            return {
              ...v,
              typicalRpm: v.typicalRpm ?? clsDefaults.typicalRpm,
              typicalFuelMtDay: v.typicalFuelMtDay ?? clsDefaults.typicalFuelMtDay,
            };
          });
          return [...VESSEL_PROFILES, ...normalized];
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return VESSEL_PROFILES;
  });

  const [vesselId, setVesselId] = useState<string>(VESSEL_PROFILES[0].id);
  const [weatherScenario, setWeatherScenario] = useState<WeatherScenarioConfig>(() => ({
    ...WEATHER_SCENARIO_PRESETS.rough,
  }));
  const [isVesselModalOpen, setIsVesselModalOpen] = useState<boolean>(false);
  const [isRouteModalOpen, setIsRouteModalOpen] = useState<boolean>(false);
  const [isSendReportModalOpen, setIsSendReportModalOpen] = useState<boolean>(false);
  const [isComparisonModalOpen, setIsComparisonModalOpen] = useState<boolean>(false);
  const [reportKind, setReportKind] = useState<ReportKind>('voyage');
  const [comparisonRows, setComparisonRows] = useState<ComparisonPdfRow[]>([]);
  const [recipientEmail, setRecipientEmail] = useState<string>('');
  const [isEditRouteMode, setIsEditRouteMode] = useState<boolean>(false);
  const [customCorridor, setCustomCorridor] = useState<CorridorPreset | null>(null);
  const [customOptimizedWaypoints, setCustomOptimizedWaypoints] = useState<
    [number, number][] | null
  >(null);
  const [objective, setObjective] = useState<OptimizationObjective>('balanced');

  // Google Workspace OAuth state (token kept strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(() => getAccessToken());
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
        setAuthError(null);
        if (user?.email) {
          setRecipientEmail((prev) => prev || user.email || '');
        }
      },
      (user) => {
        setGoogleUser(user);
        setGoogleToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn();
      setGoogleUser(res.user);
      setGoogleToken(res.accessToken);
      if (res.user?.email) {
        setRecipientEmail((prev) => prev || res.user.email || '');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await logoutGoogle();
    setGoogleUser(null);
    setGoogleToken(null);
    setAuthError(null);
  };

  const corridor = useMemo(
    () =>
      customCorridor ??
      CORRIDOR_PRESETS.find((c) => c.id === corridorId) ??
      CORRIDOR_PRESETS[0],
    [customCorridor, corridorId]
  );
  const vessel = useMemo(
    () => vessels.find((v) => v.id === vesselId) ?? vessels[0],
    [vessels, vesselId]
  );

  // Persist custom vessels when fleet changes
  useEffect(() => {
    try {
      const customs = vessels.filter((v) => v.isCustom);
      localStorage.setItem(CUSTOM_VESSELS_STORAGE_KEY, JSON.stringify(customs));
    } catch {
      // Ignore storage write errors
    }
  }, [vessels]);

  const handleApplyVesselUpdate = (updated: VesselProfile) => {
    setVessels((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    setOrderedSpeedKt(updated.designSpeedKt);
  };

  const handleSaveNewCustomVessel = (created: VesselProfile) => {
    setVessels((prev) => [...prev, created]);
    setVesselId(created.id);
    setOrderedSpeedKt(created.designSpeedKt);
  };

  const handleDeleteCustomVessel = (id: string) => {
    setVessels((prev) => prev.filter((v) => v.id !== id));
    if (vesselId === id) {
      setVesselId(VESSEL_PROFILES[0].id);
    }
  };

  const [orderedSpeedKt, setOrderedSpeedKt] = useState<number>(vessel.designSpeedKt);
  const [stormIntensity, setStormIntensity] = useState<number>(1.0);
  const [stormLatOffsetDeg, setStormLatOffsetDeg] = useState<number>(0);
  const [customWaypointOffsetDeg, setCustomWaypointOffsetDeg] = useState<number>(0);
  const [hullFoulingPct, setHullFoulingPct] = useState<number>(6);
  const [loadingFactor, setLoadingFactor] = useState<number>(1.0);

  const [currentHour, setCurrentHour] = useState<number>(84);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(4);
  const [activeRouteHighlight, setActiveRouteHighlight] = useState<
    'optimized' | 'greatCircle' | 'conservative'
  >('optimized');

  // Sync ordered speed when vessel selection or design speed changes
  useEffect(() => {
    setOrderedSpeedKt(vessel.designSpeedKt);
  }, [vessel.id, vessel.designSpeedKt]);

  const handleSelectShipType = (profileId: string) => {
    setVesselId(profileId);
    const target = vessels.find((v) => v.id === profileId);
    if (target) {
      setOrderedSpeedKt(target.designSpeedKt);
    }
  };

  const handleEditShipDefaults = (patch: {
    designSpeedKt?: number;
    typicalRpm?: number;
    typicalFuelMtDay?: number;
  }) => {
    setVessels((prev) =>
      prev.map((v) => (v.id === vessel.id ? { ...v, ...patch } : v))
    );
    if (patch.designSpeedKt !== undefined) {
      setOrderedSpeedKt(patch.designSpeedKt);
    }
  };

  const handleResetShipDefaults = () => {
    const basePreset = VESSEL_PROFILES.find((v) => v.id === vessel.id);
    const clsDefaults = VESSEL_CLASS_DEFAULTS[vessel.vesselClass];
    const nextSpeed = basePreset?.designSpeedKt ?? vessel.designSpeedKt;
    const nextRpm = basePreset?.typicalRpm ?? clsDefaults.typicalRpm;
    const nextFuel = basePreset?.typicalFuelMtDay ?? clsDefaults.typicalFuelMtDay;
    setVessels((prev) =>
      prev.map((v) =>
        v.id === vessel.id
          ? {
              ...v,
              designSpeedKt: nextSpeed,
              typicalRpm: nextRpm,
              typicalFuelMtDay: nextFuel,
            }
          : v
      )
    );
    setOrderedSpeedKt(nextSpeed);
  };

  const handleSelectScenario = (scenarioId: WeatherScenarioId) => {
    setWeatherScenario({ ...WEATHER_SCENARIO_PRESETS[scenarioId] });
  };

  const handleEditScenario = (patch: Partial<WeatherScenarioConfig>) => {
    setWeatherScenario((prev) => ({ ...prev, ...patch }));
  };

  const shipTypeLabel = useMemo(
    () =>
      PRIMARY_SHIP_TYPES.find((t) => t.vesselClass === vessel.vesselClass)?.label ??
      VESSEL_CLASS_DEFAULTS[vessel.vesselClass].label,
    [vessel.vesselClass]
  );

  // Compute full voyage simulation
  const comparison = useMemo(
    () =>
      runFullVoyageOptimization({
        corridor,
        vessel,
        orderedSpeedKt,
        objective,
        stormIntensityMultiplier: stormIntensity,
        stormLatOffsetDeg,
        hullFoulingPct,
        loadingFactor,
        customWaypointOffsetDeg,
        customOptimizedWaypoints,
        weatherScenario,
      }),
    [
      corridor,
      vessel,
      orderedSpeedKt,
      objective,
      stormIntensity,
      stormLatOffsetDeg,
      hullFoulingPct,
      loadingFactor,
      customWaypointOffsetDeg,
      customOptimizedWaypoints,
      weatherScenario,
    ]
  );

  const scenarioAnalysis = useMemo(
    () =>
      evaluateScenarioConditionAnalysis({
        vessel,
        corridor,
        scenario: weatherScenario,
        orderedSpeedKt,
        objective,
        hullFoulingPct,
        loadingFactor,
        shipTypeLabel,
      }),
    [
      vessel,
      corridor,
      weatherScenario,
      orderedSpeedKt,
      objective,
      hullFoulingPct,
      loadingFactor,
      shipTypeLabel,
    ]
  );

  const maxVoyageHour = Math.max(
    comparison.greatCircle.durationHours,
    comparison.optimized.durationHours,
    comparison.conservative.durationHours
  );

  // Clamp currentHour when corridor changes
  useEffect(() => {
    setCurrentHour((prev) => {
      if (prev > maxVoyageHour) return Math.round(maxVoyageHour * 0.45);
      return prev;
    });
  }, [maxVoyageHour]);

  // Reset to interesting mid-storm hour when switching corridor
  const handleSelectCorridor = (id: string) => {
    setCustomCorridor(null);
    setCustomOptimizedWaypoints(null);
    setCorridorId(id);
    const nextCorridor = CORRIDOR_PRESETS.find((c) => c.id === id);
    if (nextCorridor && nextCorridor.storms.length > 0) {
      setCurrentHour(nextCorridor.storms[0].peakHour);
    } else {
      setCurrentHour(48);
    }
    setStormLatOffsetDeg(0);
    setCustomWaypointOffsetDeg(0);
    setIsPlaying(false);
  };

  const handleSelectCustomPorts = (originCode: string, destCode: string) => {
    const originPort = PORT_DIRECTORY.find((p) => p.code === originCode);
    const destPort = PORT_DIRECTORY.find((p) => p.code === destCode);
    if (!originPort || !destPort) return;
    const built = buildCustomCorridorFromPorts(originPort, destPort, corridor);
    setCustomCorridor(built);
    setCustomOptimizedWaypoints(null);
    setStormLatOffsetDeg(0);
    setCustomWaypointOffsetDeg(0);
    setCurrentHour(built.storms[0]?.peakHour ?? 48);
    setIsPlaying(false);
  };

  // Playback timer
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setCurrentHour((h) => {
        const next = h + playbackSpeed;
        if (next >= maxVoyageHour) {
          setIsPlaying(false);
          return maxVoyageHour;
        }
        return next;
      });
    }, 180);
    return () => clearInterval(interval);
  }, [isPlaying, playbackSpeed, maxVoyageHour]);

  const optSnap = useMemo(
    () => getSnapshotAtHour(comparison.optimized, currentHour),
    [comparison.optimized, currentHour]
  );
  const gcSnap = useMemo(
    () => getSnapshotAtHour(comparison.greatCircle, currentHour),
    [comparison.greatCircle, currentHour]
  );

  const handleExportPassagePlan = () => {
    const headers = [
      'Hour_Offset',
      'Latitude',
      'Longitude',
      'Heading_Deg',
      'Effective_SOG_Kt',
      'Wind_Speed_Kt',
      'Beaufort',
      'Wave_Hs_M',
      'Wave_Period_S',
      'Roll_Amp_Deg',
      'Pitch_Amp_Deg',
      'Bow_Accel_G',
      'Slamming_Prob_Pct',
      'Fuel_Rate_MT_Day',
      'Cumulative_Fuel_MT',
      'ECA_Zone',
      'Safety_State',
    ];
    const rows = comparison.optimized.timeline.map((s) =>
      [
        s.hour,
        s.lat.toFixed(3),
        s.lon.toFixed(3),
        s.headingDeg,
        s.physics.effectiveSogKt,
        s.weather.windSpeedKt,
        s.weather.beaufortScale,
        s.weather.waveHeightM,
        s.weather.wavePeriodS,
        s.physics.rollAmplitudeDeg,
        s.physics.pitchAmplitudeDeg,
        s.physics.bowAccelG,
        s.physics.slammingProbPct,
        s.physics.fuelRateMtDay,
        s.cumulativeFuelMt,
        s.weather.inEcaZone ? `"${s.weather.inEcaZone}"` : 'Open_Ocean',
        s.physics.overallSafetyState,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pelagic-route_${corridor.originCode}-${corridor.destCode}_${vessel.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#070B12] text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="h-14 border-b border-slate-800/90 bg-[#070B12] px-6 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('chart')}
          className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Pelagic Route
        </button>

        {/* Zone 2: 5 Clean Single-Line Nav Links */}
        <nav className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              ['chart', 'Voyage Chart'],
              ['simulator', 'Ship Simulator'],
              ['performance', 'Performance'],
              ['emissions', 'Fuel & CII'],
              ['operations', 'Passage & Risk'],
            ] as [AppTab, string][]
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab
                  ? 'border-cyan-400 text-slate-50'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleExportPassagePlan}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Passage
          </button>
        </div>
      </header>

      {/* Main Workspace Viewports */}
      {activeTab === 'chart' && (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left Control & Parameter Column */}
          <aside className="w-full lg:w-[340px] xl:w-[360px] shrink-0 bg-[#0B111C] border-b lg:border-b-0 lg:border-r border-slate-800/90 flex flex-col justify-between overflow-y-auto">
            <div className="p-4 space-y-5">
              {/* Voyage Corridor & Vessel */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-400">
                      Voyage Corridor
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsRouteModalOpen(true)}
                      className="flex items-center gap-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                    >
                      <Route className="w-3 h-3" />
                      Edit Route / Ports
                    </button>
                  </div>
                  <select
                    value={customCorridor ? customCorridor.id : corridorId}
                    onChange={(e) => {
                      if (customCorridor && e.target.value === customCorridor.id) return;
                      handleSelectCorridor(e.target.value);
                    }}
                    className="w-full bg-[#070B12] border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {customCorridor && (
                      <option value={customCorridor.id}>
                        Custom: {customCorridor.originCode} → {customCorridor.destCode} · {customCorridor.name}
                      </option>
                    )}
                    {CORRIDOR_PRESETS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.originCode} → {c.destCode} · {c.name}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>
                      {comparison.optimized.waypoints.length} waypoints · {comparison.optimized.distanceNm.toLocaleString()} NM
                    </span>
                    {customOptimizedWaypoints && (
                      <button
                        type="button"
                        onClick={() => setCustomOptimizedWaypoints(null)}
                        className="font-sans text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                      >
                        Reset Track
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-400">
                      Vessel Profile
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsVesselModalOpen(true)}
                      className="flex items-center gap-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                    >
                      <Sliders className="w-3 h-3" />
                      Customize Ship
                    </button>
                  </div>
                  <select
                    value={vesselId}
                    onChange={(e) => setVesselId(e.target.value)}
                    className="w-full bg-[#070B12] border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                  >
                    {vessels.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} · {v.vesselClass} ({(v.dwtMt / 1000).toFixed(0)}k DWT)
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>LOA {vessel.loaM}m</span>
                    <span>·</span>
                    <span>LPP {vessel.lppM}m</span>
                    <span>·</span>
                    <span>B {vessel.beamM}m</span>
                    <span>·</span>
                    <span>T {vessel.designDraftM}m</span>
                  </div>
                </div>
              </div>

              {/* Optimization Objective */}
              <div className="pt-4 border-t border-slate-800/80">
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Routing Objective
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['balanced', 'Balanced'],
                      ['min_fuel', 'Min Fuel & CII'],
                      ['fastest_eta', 'Fastest ETA'],
                      ['min_risk', 'Min Hull Risk'],
                    ] as [OptimizationObjective, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setObjective(id)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        objective === id
                          ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-300'
                          : 'bg-[#070B12] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Weather & Voyage Calibration Sliders */}
              <div className="pt-4 border-t border-slate-800/80 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">
                    Voyage & Weather Parameters
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderedSpeedKt(vessel.designSpeedKt);
                      setStormIntensity(1.0);
                      setStormLatOffsetDeg(0);
                      setCustomWaypointOffsetDeg(0);
                      setHullFoulingPct(6);
                      setLoadingFactor(1.0);
                    }}
                    className="text-[11px] text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">Ordered Steaming Speed</span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {orderedSpeedKt.toFixed(1)} kt
                    </span>
                  </div>
                  <input
                    type="range"
                    min={vessel.minSpeedKt}
                    max={vessel.maxSpeedKt}
                    step={0.2}
                    value={orderedSpeedKt}
                    onChange={(e) => setOrderedSpeedKt(parseFloat(e.target.value))}
                    className="w-full telemetry-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">Storm System Intensity</span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {Math.round(stormIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.5}
                    step={0.05}
                    value={stormIntensity}
                    onChange={(e) => setStormIntensity(parseFloat(e.target.value))}
                    className="w-full telemetry-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">Storm Track Shift (Lat)</span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {stormLatOffsetDeg > 0 ? `+${stormLatOffsetDeg}°` : `${stormLatOffsetDeg}°`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-6}
                    max={6}
                    step={0.5}
                    value={stormLatOffsetDeg}
                    onChange={(e) => setStormLatOffsetDeg(parseFloat(e.target.value))}
                    className="w-full telemetry-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">Route Waypoint Bias</span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {customWaypointOffsetDeg > 0
                        ? `+${customWaypointOffsetDeg}° N`
                        : customWaypointOffsetDeg < 0
                          ? `${customWaypointOffsetDeg}° S`
                          : 'Auto'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={0.5}
                    value={customWaypointOffsetDeg}
                    onChange={(e) => setCustomWaypointOffsetDeg(parseFloat(e.target.value))}
                    className="w-full telemetry-slider"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-400">Vessel Displacement / Load</span>
                    <span className="font-mono tabular-nums text-slate-100">
                      {Math.round(loadingFactor * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.68}
                    max={1.08}
                    step={0.02}
                    value={loadingFactor}
                    onChange={(e) => setLoadingFactor(parseFloat(e.target.value))}
                    className="w-full telemetry-slider"
                  />
                </div>
              </div>

              {/* Live Vessel Weather Effect Snapshot at T+currentHour */}
              <div className="pt-4 border-t border-slate-800/80">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Ship className="w-3.5 h-3.5 text-cyan-400" />
                    Ship Weather Impact at T+{currentHour}h
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums mb-3">
                  <div className="bg-[#070B12] border border-slate-800/90 rounded p-2.5">
                    <div className="font-sans text-[11px] text-cyan-400 font-medium mb-1">
                      Optimized Route
                    </div>
                    <div className="text-slate-100">Hs {optSnap.weather.waveHeightM.toFixed(1)} m</div>
                    <div className="text-slate-300">SOG {optSnap.physics.effectiveSogKt.toFixed(1)} kt</div>
                    <div className="text-slate-400">Roll ±{optSnap.physics.rollAmplitudeDeg.toFixed(1)}°</div>
                    <div
                      className={`font-sans text-[11px] mt-1 font-medium ${
                        optSnap.physics.overallSafetyState === 'Critical'
                          ? 'text-rose-400'
                          : optSnap.physics.overallSafetyState === 'Caution'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {optSnap.physics.overallSafetyState === 'Critical'
                        ? '✖ Critical'
                        : optSnap.physics.overallSafetyState === 'Caution'
                          ? '▲ Caution'
                          : '● Nominal'}
                    </div>
                  </div>

                  <div className="bg-[#070B12] border border-slate-800/90 rounded p-2.5">
                    <div className="font-sans text-[11px] text-amber-400 font-medium mb-1">
                      Great Circle
                    </div>
                    <div className="text-slate-100">Hs {gcSnap.weather.waveHeightM.toFixed(1)} m</div>
                    <div className="text-slate-300">SOG {gcSnap.physics.effectiveSogKt.toFixed(1)} kt</div>
                    <div className="text-slate-400">Roll ±{gcSnap.physics.rollAmplitudeDeg.toFixed(1)}°</div>
                    <div
                      className={`font-sans text-[11px] mt-1 font-medium ${
                        gcSnap.physics.overallSafetyState === 'Critical'
                          ? 'text-rose-400'
                          : gcSnap.physics.overallSafetyState === 'Caution'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {gcSnap.physics.overallSafetyState === 'Critical'
                        ? '✖ Critical'
                        : gcSnap.physics.overallSafetyState === 'Caution'
                          ? '▲ Caution'
                          : '● Nominal'}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('simulator')}
                  className="w-full py-2 px-3 bg-[#070B12] hover:bg-slate-800 border border-slate-800 rounded-md text-xs font-medium text-cyan-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  Open Hydrodynamic Ship Simulator
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </aside>

          {/* Main Chart + Telemetry Stage */}
          <section className="flex-1 flex flex-col min-w-0">
            {/* Top Voyage Playback & Delta Ribbon */}
            <div className="bg-[#0B111C] border-b border-slate-800/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-[260px]">
                <button
                  type="button"
                  onClick={() => {
                    if (currentHour >= maxVoyageHour) setCurrentHour(0);
                    setIsPlaying((p) => !p);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5 text-cyan-400" /> : <Play className="w-3.5 h-3.5 text-cyan-400" />}
                  {isPlaying ? 'Pause' : 'Play Voyage'}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPlaybackSpeed((s) => (s === 4 ? 12 : s === 12 ? 1 : 4))
                  }
                  className="px-2 py-1.5 text-xs font-mono tabular-nums bg-[#070B12] border border-slate-800 rounded text-slate-300 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Playback speed"
                >
                  {playbackSpeed}x
                </button>

                <div className="flex items-center gap-2.5 flex-1 max-w-md">
                  <span className="text-xs font-mono tabular-nums text-cyan-300 whitespace-nowrap">
                    T+{String(currentHour).padStart(3, '0')}h
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={maxVoyageHour}
                    step={1}
                    value={currentHour}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setCurrentHour(parseInt(e.target.value, 10));
                    }}
                    className="w-full telemetry-slider"
                  />
                  <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {maxVoyageHour}h
                  </span>
                </div>
              </div>

              {/* Quantified Optimization Summary (No pill badges) */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-mono tabular-nums">
                <div>
                  <span className="font-sans text-slate-400 mr-1.5">Fuel Saved:</span>
                  <span className={comparison.fuelSavedMt >= 0 ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                    {comparison.fuelSavedMt >= 0 ? '+' : ''}
                    {comparison.fuelSavedMt} MT ({comparison.fuelSavedPct}%)
                  </span>
                </div>
                <div>
                  <span className="font-sans text-slate-400 mr-1.5">Peak Wave Delta:</span>
                  <span className="text-cyan-300 font-semibold">
                    {comparison.maxWaveReductionM >= 0 ? `-${comparison.maxWaveReductionM}m` : `+${Math.abs(comparison.maxWaveReductionM)}m`}
                  </span>
                </div>
                <div>
                  <span className="font-sans text-slate-400 mr-1.5">Cost Delta:</span>
                  <span className="text-slate-100 font-semibold">
                    ${comparison.costSavedUsd.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Nautical Weather Routing Chart */}
            <div className="flex-1 min-h-[420px] relative">
              <NauticalChart
                corridor={corridor}
                comparison={comparison}
                currentHour={currentHour}
                stormIntensityMultiplier={stormIntensity}
                stormLatOffsetDeg={stormLatOffsetDeg}
                activeRouteHighlight={activeRouteHighlight}
                onSelectRouteHighlight={setActiveRouteHighlight}
                isEditRouteMode={isEditRouteMode}
                onToggleEditRouteMode={() => setIsEditRouteMode((m) => !m)}
                hasCustomWaypoints={customOptimizedWaypoints !== null}
                onUpdateOptimizedWaypoints={(wps) => setCustomOptimizedWaypoints(wps)}
                onResetCustomWaypoints={() => setCustomOptimizedWaypoints(null)}
              />
            </div>

            {/* Bottom Time-Series Comparison Strip */}
            <TimeSeriesStrip
              comparison={comparison}
              currentHour={currentHour}
              onScrubHour={(h) => {
                setIsPlaying(false);
                setCurrentHour(h);
              }}
            />

            {/* Compact Route Strategy Matrix */}
            <div className="bg-[#080D16] border-t border-slate-800/90 px-4 py-3 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[11px] text-slate-400 border-b border-slate-800/80">
                    <th className="py-1.5 pr-4 font-medium">Route Strategy</th>
                    <th className="py-1.5 px-3 text-right font-medium">Distance</th>
                    <th className="py-1.5 px-3 text-right font-medium">Passage</th>
                    <th className="py-1.5 px-3 text-right font-medium">Avg SOG</th>
                    <th className="py-1.5 px-3 text-right font-medium">Max Hs</th>
                    <th className="py-1.5 px-3 text-right font-medium">Max Roll</th>
                    <th className="py-1.5 px-3 text-right font-medium">Total Fuel</th>
                    <th className="py-1.5 px-3 text-right font-medium">CII</th>
                    <th className="py-1.5 pl-3 text-right font-medium">Voyage Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50 font-mono tabular-nums">
                  {[comparison.optimized, comparison.greatCircle, comparison.conservative].map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setActiveRouteHighlight(r.id)}
                      className={`cursor-pointer transition-colors ${
                        activeRouteHighlight === r.id ? 'bg-slate-800/50' : 'hover:bg-slate-800/25'
                      }`}
                    >
                      <td className="py-2 pr-4 font-sans font-medium text-slate-100 whitespace-nowrap flex items-center gap-2">
                        <Compass
                          className={`w-3.5 h-3.5 ${
                            r.id === 'optimized'
                              ? 'text-cyan-400'
                              : r.id === 'greatCircle'
                                ? 'text-amber-400'
                                : 'text-slate-400'
                          }`}
                        />
                        {r.label}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-300">
                        {r.distanceNm.toLocaleString()} NM
                      </td>
                      <td className="py-2 px-3 text-right text-slate-300">{r.durationHours}h</td>
                      <td className="py-2 px-3 text-right text-slate-300">{r.avgSpeedKt} kt</td>
                      <td
                        className={`py-2 px-3 text-right ${
                          r.maxWaveEncounteredM > 7 ? 'text-rose-400' : 'text-slate-200'
                        }`}
                      >
                        {r.maxWaveEncounteredM.toFixed(1)} m
                      </td>
                      <td
                        className={`py-2 px-3 text-right ${
                          r.maxRollDeg > vessel.maxSafeRollDeg ? 'text-rose-400' : 'text-slate-200'
                        }`}
                      >
                        ±{r.maxRollDeg.toFixed(1)}°
                      </td>
                      <td className="py-2 px-3 text-right text-slate-100 font-semibold">
                        {r.totalFuelMt.toLocaleString()} MT
                      </td>
                      <td className="py-2 px-3 text-right text-cyan-300">{r.ciiGrade}</td>
                      <td className="py-2 pl-3 text-right text-slate-200">
                        ${(r.fuelCostUsd + r.etsCostUsd).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      )}

      {activeTab === 'simulator' && (
        <main className="flex-1 overflow-y-auto">
          <ShipSimulatorView
            vessel={vessel}
            comparison={comparison}
            currentHour={currentHour}
            orderedSpeedKt={orderedSpeedKt}
            hullFoulingPct={hullFoulingPct}
            loadingFactor={loadingFactor}
            onOpenCustomizer={() => setIsVesselModalOpen(true)}
          />
        </main>
      )}

      {activeTab === 'performance' && (
        <main className="flex-1 overflow-y-auto">
          <PerformanceDashboardView
            corridor={corridor}
            vessel={vessel}
            shipTypeLabel={shipTypeLabel}
            orderedSpeedKt={orderedSpeedKt}
            scenario={weatherScenario}
            scenarioAnalysis={scenarioAnalysis}
            comparison={comparison}
            user={googleUser}
            accessToken={googleToken}
            isSigningIn={isSigningIn}
            authError={authError}
            onSelectShipType={handleSelectShipType}
            onEditShipDefaults={handleEditShipDefaults}
            onResetShipDefaults={handleResetShipDefaults}
            onSelectScenario={handleSelectScenario}
            onEditScenario={handleEditScenario}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleLogout={handleGoogleLogout}
            onOpenSendReport={() => {
              setReportKind('voyage');
              setIsSendReportModalOpen(true);
            }}
            onOpenComparisonReport={() => setIsComparisonModalOpen(true)}
            onOpenTechnicalReport={() => {
              setReportKind('technical');
              setIsSendReportModalOpen(true);
            }}
          />
        </main>
      )}

      {activeTab === 'emissions' && (
        <main className="flex-1 overflow-y-auto">
          <EmissionsCiiView
            corridor={corridor}
            vessel={vessel}
            comparison={comparison}
            orderedSpeedKt={orderedSpeedKt}
            hullFoulingPct={hullFoulingPct}
            onChangeOrderedSpeed={setOrderedSpeedKt}
            onChangeFoulingPct={setHullFoulingPct}
          />
        </main>
      )}

      {activeTab === 'operations' && (
        <main className="flex-1 overflow-y-auto">
          <OperationsRiskView
            corridor={corridor}
            vessel={vessel}
            comparison={comparison}
            onExportCsv={handleExportPassagePlan}
          />
        </main>
      )}

      <VesselCustomizerModal
        isOpen={isVesselModalOpen}
        initialVessel={vessel}
        onClose={() => setIsVesselModalOpen(false)}
        onApplyToCurrent={handleApplyVesselUpdate}
        onSaveAsNewCustom={handleSaveNewCustomVessel}
        onDeleteCustom={handleDeleteCustomVessel}
      />

      <RouteEditorModal
        isOpen={isRouteModalOpen}
        corridor={corridor}
        currentWaypoints={comparison.optimized.waypoints}
        onClose={() => setIsRouteModalOpen(false)}
        onSelectPorts={handleSelectCustomPorts}
        onApplyWaypoints={(wps) => setCustomOptimizedWaypoints(wps)}
        onResetToAuto={() => {
          setCustomOptimizedWaypoints(null);
          setCustomWaypointOffsetDeg(0);
        }}
      />

      <ComparisonReportModal
        isOpen={isComparisonModalOpen}
        onClose={() => setIsComparisonModalOpen(false)}
        corridor={corridor}
        activeVessel={vessel}
        activeScenario={weatherScenario}
        allVessels={vessels}
        objective={objective}
        hullFoulingPct={hullFoulingPct}
        loadingFactor={loadingFactor}
        onProceedToSend={(rows) => {
          setComparisonRows(rows);
          setIsComparisonModalOpen(false);
          setReportKind('comparison');
          setIsSendReportModalOpen(true);
        }}
      />

      <SendReportModal
        isOpen={isSendReportModalOpen}
        reportKind={reportKind}
        onClose={() => setIsSendReportModalOpen(false)}
        corridor={corridor}
        vessel={vessel}
        shipTypeLabel={shipTypeLabel}
        scenario={weatherScenario}
        scenarioAnalysis={scenarioAnalysis}
        comparison={comparison}
        comparisonRows={comparisonRows}
        objective={objective}
        stormIntensity={stormIntensity}
        hullFoulingPct={hullFoulingPct}
        recipientEmail={recipientEmail}
        onChangeRecipientEmail={setRecipientEmail}
        user={googleUser}
        accessToken={googleToken}
        isSigningIn={isSigningIn}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
      />
    </div>
  );
}
