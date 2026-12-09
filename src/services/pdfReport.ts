import { jsPDF } from 'jspdf';
import {
  CorridorPreset,
  OptimizationObjective,
  SimulatedRouteResult,
  VesselProfile,
  VoyageComparison,
  WeatherScenarioConfig,
} from '../types/maritime';
import { ScenarioConditionAnalysis } from '../engine/physicsEngine';

export interface PerformanceBreakdown {
  optWeatherFuelMt: number;
  gcWeatherFuelMt: number;
  optAvgSpeedLossKt: number;
  gcAvgSpeedLossKt: number;
  optAvgWavePowerKw: number;
  gcAvgWavePowerKw: number;
  optAvgWindPowerKw: number;
  gcAvgWindPowerKw: number;
  optRoughHours: number;
  gcRoughHours: number;
  seaStateBins: {
    label: string;
    optHours: number;
    gcHours: number;
  }[];
}

export function slugifyToken(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Report';
}

export function computePerformanceBreakdown(
  comparison: VoyageComparison
): PerformanceBreakdown {
  const summarize = (route: SimulatedRouteResult) => {
    const tl = route.timeline;
    const n = Math.max(1, tl.length);
    let speedLossSum = 0;
    let waveKwSum = 0;
    let windKwSum = 0;
    let roughHours = 0;

    for (const s of tl) {
      speedLossSum += s.physics.speedLossTotalKt;
      waveKwSum += s.physics.addedWavePowerKw;
      windKwSum += Math.max(0, s.physics.addedWindPowerKw);
      if (s.weather.waveHeightM >= 4.0 || s.weather.beaufortScale >= 7) {
        roughHours += 3;
      }
    }

    return {
      weatherFuelMt: Number(Math.max(0, route.totalFuelMt - route.calmBaselineFuelMt).toFixed(1)),
      avgSpeedLossKt: Number((speedLossSum / n).toFixed(2)),
      avgWavePowerKw: Math.round(waveKwSum / n),
      avgWindPowerKw: Math.round(windKwSum / n),
      roughHours,
    };
  };

  const opt = summarize(comparison.optimized);
  const gc = summarize(comparison.greatCircle);

  const countBins = (route: SimulatedRouteResult) => {
    let calm = 0;
    let moderate = 0;
    let rough = 0;
    let severe = 0;
    for (let i = 0; i < route.timeline.length - 1; i++) {
      const hs = route.timeline[i].weather.waveHeightM;
      if (hs < 2.0) calm += 3;
      else if (hs < 4.0) moderate += 3;
      else if (hs < 6.5) rough += 3;
      else severe += 3;
    }
    return [calm, moderate, rough, severe];
  };

  const optBins = countBins(comparison.optimized);
  const gcBins = countBins(comparison.greatCircle);

  return {
    optWeatherFuelMt: opt.weatherFuelMt,
    gcWeatherFuelMt: gc.weatherFuelMt,
    optAvgSpeedLossKt: opt.avgSpeedLossKt,
    gcAvgSpeedLossKt: gc.avgSpeedLossKt,
    optAvgWavePowerKw: opt.avgWavePowerKw,
    gcAvgWavePowerKw: gc.avgWavePowerKw,
    optAvgWindPowerKw: opt.avgWindPowerKw,
    gcAvgWindPowerKw: gc.avgWindPowerKw,
    optRoughHours: opt.roughHours,
    gcRoughHours: gc.roughHours,
    seaStateBins: [
      { label: 'Calm (<2.0m)', optHours: optBins[0], gcHours: gcBins[0] },
      { label: 'Moderate (2.0-4.0m)', optHours: optBins[1], gcHours: gcBins[1] },
      { label: 'Rough (4.0-6.5m)', optHours: optBins[2], gcHours: gcBins[2] },
      { label: 'Severe (6.5m+)', optHours: optBins[3], gcHours: gcBins[3] },
    ],
  };
}

export function generateVoyagePdfReport(params: {
  corridor: CorridorPreset;
  vessel: VesselProfile;
  shipTypeLabel: string;
  scenario: WeatherScenarioConfig;
  scenarioAnalysis: ScenarioConditionAnalysis;
  comparison: VoyageComparison;
  objective: OptimizationObjective;
  stormIntensity: number;
  hullFoulingPct: number;
}): { blob: Blob; bytes: Uint8Array; fileName: string } {
  const {
    corridor,
    vessel,
    shipTypeLabel,
    scenario,
    scenarioAnalysis,
    comparison,
    objective,
    stormIntensity,
    hullFoulingPct,
  } = params;
  const breakdown = computePerformanceBreakdown(comparison);
  const { optimized, greatCircle, conservative } = comparison;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 16;

  // Header Banner
  doc.setFillColor(11, 17, 28);
  doc.rect(0, 0, pageW, 38, 'F');
  doc.setTextColor(6, 182, 212);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PELAGIC ROUTE · WEATHER PERFORMANCE REPORT (SIMULATED DATA)', margin, 11);

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(14.5);
  doc.text(
    `${shipTypeLabel} · ${scenario.label} Scenario (${corridor.originCode} -> ${corridor.destCode})`,
    margin,
    20
  );

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Objective: ${objective.toUpperCase()}  |  Status: ${scenarioAnalysis.voyageStatus}`,
    margin,
    27.5
  );
  doc.text(
    'Note: Preset ship defaults and weather scenarios represent simulated hydrodynamic modeling data.',
    margin,
    33.5
  );

  y = 46;

  // Section 1: Vessel & Weather Scenario Configuration
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Ship Type, Editable Defaults & Weather Scenario (Simulated Data)', margin, y);
  y += 4.5;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 25, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Ship Type: ${shipTypeLabel} (${vessel.name}, ${vessel.imo})  |  DWT: ${vessel.dwtMt.toLocaleString()} MT  |  LOA ${vessel.loaM}m / LPP ${vessel.lppM}m / Beam ${vessel.beamM}m`,
    margin + 4,
    y + 6
  );
  doc.text(
    `Ship Defaults (Simulated): Service Speed ${vessel.designSpeedKt} kt  |  RPM ${vessel.typicalRpm}  |  Calm Fuel ${vessel.typicalFuelMtDay.toFixed(1)} MT/day  |  MCR ${(vessel.mcrPowerKw / 1000).toFixed(1)} MW`,
    margin + 4,
    y + 11.8
  );
  doc.text(
    `Weather Scenario: ${scenario.label}  |  Wind ${scenario.windSpeedKt} kt  |  Wave Hs ${scenario.waveHeightM} m (Tp ${scenario.wavePeriodS}s)  |  Current ${scenario.currentKt >= 0 ? `+${scenario.currentKt}` : scenario.currentKt} kt`,
    margin + 4,
    y + 17.6
  );
  const currentEffectStr = `${scenarioAnalysis.currentEffectKt >= 0 ? '+' : ''}${scenarioAnalysis.currentEffectKt.toFixed(1)} kt`;
  doc.text(
    `Through-Water Loss: -${scenarioAnalysis.speedLossKt} kt (-${scenarioAnalysis.speedLossPct}%)  |  Current effect: ${currentEffectStr}  |  SOG ${scenarioAnalysis.effectiveSogKt} kt @ ${scenarioAnalysis.effectiveRpm} RPM  |  ${scenarioAnalysis.voyageStatus}`,
    margin + 4,
    y + 23.2
  );

  y += 32;

  // Section 2: Executive KPI Summary
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Executive Voyage Optimization Impact', margin, y);
  y += 4.5;

  const kpis = [
    {
      label: 'Fuel Saved',
      value: `${comparison.fuelSavedMt >= 0 ? '+' : ''}${comparison.fuelSavedMt} MT`,
      sub: `${comparison.fuelSavedPct.toFixed(1)}% vs Great Circle`,
    },
    {
      label: 'Scenario Fuel Rate',
      value: `${scenarioAnalysis.fuelRateMtDay.toFixed(1)} MT/d`,
      sub: `+${scenarioAnalysis.fuelPenaltyPct.toFixed(1)}% vs calm baseline`,
    },
    {
      label: 'Speed Loss (Water)',
      value: `-${scenarioAnalysis.speedLossKt} kt`,
      sub: `Current effect: ${currentEffectStr}`,
    },
    {
      label: 'Voyage Status',
      value: scenarioAnalysis.voyageStatusTone.toUpperCase(),
      sub: `SOG ${scenarioAnalysis.effectiveSogKt} kt | Hs ${optimized.maxWaveEncounteredM.toFixed(1)}m`,
    },
  ];

  const boxW = (contentW - 9) / 4;
  kpis.forEach((k, idx) => {
    const bx = margin + idx * (boxW + 3);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(bx, y, boxW, 19, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label.toUpperCase(), bx + 3, y + 5.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(k.value, bx + 3, y + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(14, 116, 144);
    doc.text(k.sub, bx + 3, y + 16.8);
  });

  y += 26;

  // Section 3: Route Strategy Matrix
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('3. Route Strategy Comparison', margin, y);
  y += 4;

  const cols = [48, 22, 20, 20, 20, 20, 14, 16];
  const headers = ['Strategy', 'Distance', 'Duration', 'Max Hs', 'Max Roll', 'Fuel (MT)', 'CII', 'Cost ($)'];

  doc.setFillColor(15, 23, 42);
  doc.rect(margin, y, contentW, 7, 'F');
  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);

  let cx = margin + 2;
  headers.forEach((h, i) => {
    doc.text(h, cx, y + 4.8);
    cx += cols[i];
  });
  y += 7;

  [optimized, greatCircle, conservative].forEach((r, rowIdx) => {
    doc.setFillColor(rowIdx % 2 === 0 ? 255 : 248, rowIdx % 2 === 0 ? 255 : 250, rowIdx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, 7, 'FD');
    doc.setFont('helvetica', rowIdx === 0 ? 'bold' : 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);

    const vals = [
      r.label,
      `${r.distanceNm.toLocaleString()} NM`,
      `${r.durationHours}h`,
      `${r.maxWaveEncounteredM.toFixed(1)} m`,
      `±${r.maxRollDeg.toFixed(1)}°`,
      `${r.totalFuelMt.toLocaleString()}`,
      r.ciiGrade,
      `${(r.fuelCostUsd + r.etsCostUsd).toLocaleString()}`,
    ];
    let rx = margin + 2;
    vals.forEach((v, i) => {
      doc.text(v, rx, y + 4.8);
      rx += cols[i];
    });
    y += 7;
  });

  y += 8;

  // Section 4: Weather Impact Decomposition & Embedded Chart
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('4. Weather Impact Analysis & Wave Height Profile', margin, y);
  y += 4.5;

  const leftW = 82;
  const chartX = margin + leftW + 6;
  const chartW = contentW - leftW - 6;
  const chartH = 42;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, leftW, chartH, 'FD');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Weather Penalty Breakdown (Opt vs GC)', margin + 3, y + 5.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(51, 65, 85);
  const lines = [
    `Added Weather Fuel: ${breakdown.optWeatherFuelMt} vs ${breakdown.gcWeatherFuelMt} MT`,
    `Avg Speed Loss: -${breakdown.optAvgSpeedLossKt} vs -${breakdown.gcAvgSpeedLossKt} kt`,
    `Avg Added Wave Power: ${breakdown.optAvgWavePowerKw.toLocaleString()} vs ${breakdown.gcAvgWavePowerKw.toLocaleString()} kW`,
    `Avg Wind Drag Power: ${breakdown.optAvgWindPowerKw.toLocaleString()} vs ${breakdown.gcAvgWindPowerKw.toLocaleString()} kW`,
    `Rough Sea Exposure (>=4m): ${breakdown.optRoughHours}h vs ${breakdown.gcRoughHours}h`,
    `Hull Fouling +${hullFoulingPct}% | Storm Scale ${Math.round(stormIntensity * 100)}%`,
  ];
  lines.forEach((line, i) => {
    doc.text(line, margin + 3, y + 12 + i * 5.0);
  });

  // Mini Vector Chart: Wave Hs along timeline
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(11, 17, 28);
  doc.rect(chartX, y, chartW, chartH, 'FD');

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Wave Height Hs (m): Optimized (Cyan) vs Great Circle (Amber)', chartX + 3, y + 5.5);

  const plotX = chartX + 6;
  const plotY = y + 9;
  const plotW = chartW - 10;
  const plotH = chartH - 14;
  const maxH = Math.max(greatCircle.durationHours, optimized.durationHours, 24);
  const maxW = Math.max(8, greatCircle.maxWaveEncounteredM + 1, optimized.maxWaveEncounteredM + 1);

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.2);
  [0.25, 0.5, 0.75, 1].forEach((f) => {
    const gy = plotY + plotH - f * plotH;
    doc.line(plotX, gy, plotX + plotW, gy);
  });

  const drawPdfSeries = (
    tl: SimulatedRouteResult['timeline'],
    rgb: [number, number, number]
  ) => {
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
    doc.setLineWidth(0.6);
    for (let i = 0; i < tl.length - 1; i++) {
      const x1 = plotX + (tl[i].hour / maxH) * plotW;
      const y1 = plotY + plotH - (tl[i].weather.waveHeightM / maxW) * plotH;
      const x2 = plotX + (tl[i + 1].hour / maxH) * plotW;
      const y2 = plotY + plotH - (tl[i + 1].weather.waveHeightM / maxW) * plotH;
      doc.line(x1, y1, x2, y2);
    }
  };

  drawPdfSeries(greatCircle.timeline, [245, 158, 11]);
  drawPdfSeries(optimized.timeline, [6, 182, 212]);

  y += chartH + 8;

  // Section 5: Sea State Distribution Table
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('5. Sea-State Exposure & ECA Fuel Compliance', margin, y);
  y += 4.5;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentW, 23, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  breakdown.seaStateBins.forEach((b, idx) => {
    const colX = margin + 4 + (idx % 2) * (contentW / 2);
    const rowY = y + 6.2 + Math.floor(idx / 2) * 5.8;
    doc.text(`${b.label}: Optimized ${b.optHours}h  |  Great Circle ${b.gcHours}h`, colX, rowY);
  });
  doc.text(
    `ECA 0.1% MGO: ${optimized.ecaFuelMt.toFixed(1)} MT  |  Open-Ocean VLSFO: ${optimized.vlsfoFuelMt.toFixed(1)} MT  |  EU ETS: $${optimized.etsCostUsd.toLocaleString()}`,
    margin + 4,
    y + 18.8
  );

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Pelagic Route · ${shipTypeLabel} (${vessel.name}) · ${scenario.label} Scenario · Simulated Modeling Data`,
    margin,
    286
  );

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `Pelagic-Route_${slugifyToken(shipTypeLabel)}_${slugifyToken(scenario.label)}_${corridor.originCode}-${corridor.destCode}_${stamp}.pdf`;

  return { blob, bytes, fileName };
}

export interface ComparisonPdfRow {
  analysis: ScenarioConditionAnalysis;
  scenario: WeatherScenarioConfig;
  vessel: VesselProfile;
}

export function generateComparisonPdfReport(params: {
  corridor: CorridorPreset;
  rows: ComparisonPdfRow[];
  objective: OptimizationObjective;
  hullFoulingPct: number;
}): { blob: Blob; bytes: Uint8Array; fileName: string } {
  const { corridor, rows, objective, hullFoulingPct } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 14;
  const contentW = pageW - margin * 2;

  // Header
  doc.setFillColor(11, 17, 28);
  doc.rect(0, 0, pageW, 36, 'F');
  doc.setTextColor(6, 182, 212);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PELAGIC ROUTE · MULTI-SHIP & WEATHER SCENARIO COMPARISON REPORT', margin, 11);

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(14);
  doc.text(
    `Combination Matrix (${rows.length} Selected Combinations) · ${corridor.originCode} -> ${corridor.destCode}`,
    margin,
    20
  );

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.text(
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Objective: ${objective.toUpperCase()}  |  Fouling: +${hullFoulingPct}%  |  Presets: Simulated Data`,
    margin,
    28.5
  );

  let y = 45;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Ship Type × Weather Scenario Matrix (Simulated Data)', margin, y);
  y += 5;

  const colWidths = [27, 29, 25, 21, 14, 24, 18, 24];
  const colHeaders = [
    'Ship Type',
    'Scenario (W/Hs)',
    'Eff. SOG / Curr',
    'Spd Loss',
    'RPM',
    'Fuel (MT/d)',
    'Voy. MT',
    'Status',
  ];

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, topY, contentW, 7.5, 'F');
    doc.setTextColor(248, 250, 252);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    let x = margin + 2;
    colHeaders.forEach((h, i) => {
      doc.text(h, x, topY + 5);
      x += colWidths[i];
    });
    return topY + 7.5;
  };

  y = drawTableHeader(y);

  rows.forEach((entry, idx) => {
    if (y > 248) {
      doc.addPage();
      y = drawTableHeader(18);
    }
    const a = entry.analysis;
    const sc = entry.scenario;
    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, 8, 'FD');

    doc.setFontSize(6.8);
    const statusShort =
      a.voyageStatusTone === 'Critical'
        ? 'CRITICAL Hold'
        : a.voyageStatusTone === 'Caution'
          ? 'CAUTION Delay'
          : 'NOMINAL On-Time';

    const currStr = `${a.currentEffectKt >= 0 ? '+' : ''}${a.currentEffectKt.toFixed(1)}kt`;
    const cells = [
      a.shipTypeLabel,
      `${sc.label} (${sc.windSpeedKt}kt/${sc.waveHeightM}m)`,
      `${a.effectiveSogKt.toFixed(1)}kt (${currStr})`,
      `-${a.speedLossKt.toFixed(1)} (${a.speedLossPct}%)`,
      `${a.effectiveRpm}`,
      `${a.fuelRateMtDay.toFixed(1)} (+${a.fuelPenaltyPct.toFixed(0)}%)`,
      `${a.voyageTotalFuelMt.toLocaleString()}`,
      statusShort,
    ];

    let rx = margin + 2;
    cells.forEach((val, i) => {
      if (i === 7) {
        if (a.voyageStatusTone === 'Critical') doc.setTextColor(190, 18, 60);
        else if (a.voyageStatusTone === 'Caution') doc.setTextColor(180, 83, 9);
        else doc.setTextColor(4, 120, 87);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'normal');
      }
      doc.text(val, rx, y + 5.2);
      rx += colWidths[i];
    });
    y += 8;
  });

  // Visual Comparison Chart
  y += 9;
  if (y > 200) {
    doc.addPage();
    y = 20;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Daily Fuel Rate & Speed Loss Comparison Chart (Simulated Data)', margin, y);
  y += 5;

  const shownRows = rows.slice(0, 9);
  const boxH = 14 + shownRows.length * 8.2;
  doc.setFillColor(11, 17, 28);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentW, boxH, 'FD');

  const maxFuel = Math.max(20, ...shownRows.map((r) => r.analysis.fuelRateMtDay));
  const maxLossPct = Math.max(15, ...shownRows.map((r) => r.analysis.speedLossPct));
  const barStartX = margin + 52;
  const barZoneW = contentW - 58;
  const halfW = (barZoneW - 10) / 2;

  doc.setFontSize(7.1);
  doc.setTextColor(148, 163, 184);
  doc.text('Ship Type · Scenario', margin + 3, y + 6);
  doc.text('Fuel Rate (MT/day)', barStartX, y + 6);
  doc.text('Speed Loss (%)', barStartX + halfW + 10, y + 6);

  shownRows.forEach((entry, idx) => {
    const ry = y + 11.5 + idx * 8.2;
    const a = entry.analysis;
    doc.setTextColor(226, 232, 240);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.text(`${a.shipTypeLabel.slice(0, 14)} · ${entry.scenario.label}`, margin + 3, ry + 3.2);

    const fw = Math.max(2, (a.fuelRateMtDay / maxFuel) * (halfW - 20));
    doc.setFillColor(6, 182, 212);
    doc.rect(barStartX, ry, fw, 4, 'F');
    doc.text(`${a.fuelRateMtDay.toFixed(1)} MT/d`, barStartX + fw + 2, ry + 3.2);

    const sw = Math.max(1.5, (a.speedLossPct / maxLossPct) * (halfW - 18));
    doc.setFillColor(245, 158, 11);
    doc.rect(barStartX + halfW + 10, ry, sw, 4, 'F');
    doc.text(`${a.speedLossPct.toFixed(1)}%`, barStartX + halfW + 10 + sw + 2, ry + 3.2);
  });

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Pelagic Route · Multi-Combination Comparison Report (Preset baselines are Simulated Data)',
    margin,
    286
  );

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const stamp = new Date().toISOString().slice(0, 10);

  const uniqueShips = Array.from(new Set(rows.map((r) => slugifyToken(r.analysis.shipTypeLabel))));
  const uniqueScenarios = Array.from(new Set(rows.map((r) => slugifyToken(r.scenario.label))));
  const shipPart = uniqueShips.join('-');
  const scenPart = uniqueScenarios.join('-');
  const fileName = `Pelagic-Route_Comparison_${shipPart}_${scenPart}_${corridor.originCode}-${corridor.destCode}_${stamp}.pdf`;

  return { blob, bytes, fileName };
}
