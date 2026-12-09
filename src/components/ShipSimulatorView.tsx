import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Navigation,
  ShieldAlert,
  Sliders,
  Waves,
} from 'lucide-react';
import {
  VesselProfile,
  VoyageComparison,
  WeatherCondition,
} from '../types/maritime';
import {
  getSnapshotAtHour,
  simulateShipInWeather,
  waveMToSeaState,
  windKtToBeaufort,
} from '../engine/physicsEngine';

interface ShipSimulatorViewProps {
  vessel: VesselProfile;
  comparison: VoyageComparison;
  currentHour: number;
  orderedSpeedKt: number;
  hullFoulingPct: number;
  loadingFactor: number;
  onOpenCustomizer: () => void;
}

type SimSourceMode = 'optimized' | 'greatCircle' | 'manual';

export const ShipSimulatorView: React.FC<ShipSimulatorViewProps> = ({
  vessel,
  comparison,
  currentHour,
  orderedSpeedKt,
  hullFoulingPct,
  loadingFactor,
  onOpenCustomizer,
}) => {
  const [sourceMode, setSourceMode] = useState<SimSourceMode>('greatCircle');

  // Manual sandbox parameters
  const [manualWaveM, setManualWaveM] = useState(7.4);
  const [manualWavePeriodS, setManualWavePeriodS] = useState(11.5);
  const [manualWindKt, setManualWindKt] = useState(48);
  const [manualRelAngleDeg, setManualRelAngleDeg] = useState(18); // 0 = Head, 90 = Beam, 180 = Following
  const [manualCurrentKt, setManualCurrentKt] = useState(-0.8);
  const [manualSpeedKt, setManualSpeedKt] = useState(vessel.designSpeedKt);
  const [manualFoulingPct, setManualFoulingPct] = useState(hullFoulingPct);
  const [manualLoading, setManualLoading] = useState(loadingFactor);

  useEffect(() => {
    setManualSpeedKt(orderedSpeedKt);
  }, [orderedSpeedKt]);

  useEffect(() => {
    setManualFoulingPct(hullFoulingPct);
  }, [hullFoulingPct]);

  useEffect(() => {
    setManualLoading(loadingFactor);
  }, [loadingFactor]);

  const optSnap = useMemo(
    () => getSnapshotAtHour(comparison.optimized, currentHour),
    [comparison.optimized, currentHour]
  );
  const gcSnap = useMemo(
    () => getSnapshotAtHour(comparison.greatCircle, currentHour),
    [comparison.greatCircle, currentHour]
  );

  // Derive active weather, heading, and physics
  const { activeWeather, activeHeadingDeg, activeSpeedKt, physics } = useMemo(() => {
    if (sourceMode === 'optimized') {
      return {
        activeWeather: optSnap.weather,
        activeHeadingDeg: optSnap.headingDeg,
        activeSpeedKt: optSnap.physics.orderedSpeedKt,
        physics: optSnap.physics,
      };
    }
    if (sourceMode === 'greatCircle') {
      return {
        activeWeather: gcSnap.weather,
        activeHeadingDeg: gcSnap.headingDeg,
        activeSpeedKt: gcSnap.physics.orderedSpeedKt,
        physics: gcSnap.physics,
      };
    }

    const heading = 270;
    const waveDir = (heading + manualRelAngleDeg) % 360;
    const w: WeatherCondition = {
      windSpeedKt: manualWindKt,
      windDirDeg: waveDir,
      waveHeightM: manualWaveM,
      wavePeriodS: manualWavePeriodS,
      waveDirDeg: waveDir,
      pressureHpa: Math.round(1014 - Math.max(0, manualWindKt - 18) * 1.1),
      currentSpeedKt: Math.abs(manualCurrentKt),
      currentDirDeg: manualCurrentKt >= 0 ? heading : (heading + 180) % 360,
      beaufortScale: windKtToBeaufort(manualWindKt),
      seaStateCode: waveMToSeaState(manualWaveM),
      visibilityNm: Number(Math.max(1.0, 12 - manualWaveM * 0.9).toFixed(1)),
      inEcaZone: null,
    };
    const res = simulateShipInWeather(
      vessel,
      heading,
      manualSpeedKt,
      w,
      manualFoulingPct,
      manualLoading
    );
    return {
      activeWeather: w,
      activeHeadingDeg: heading,
      activeSpeedKt: manualSpeedKt,
      physics: res,
    };
  }, [
    sourceMode,
    optSnap,
    gcSnap,
    vessel,
    manualWaveM,
    manualWavePeriodS,
    manualWindKt,
    manualRelAngleDeg,
    manualCurrentKt,
    manualSpeedKt,
    manualFoulingPct,
    manualLoading,
  ]);

  const applyStressPreset = (preset: 'parametric' | 'slamming' | 'broaching' | 'calm') => {
    setSourceMode('manual');
    if (preset === 'parametric') {
      setManualWaveM(6.8);
      setManualWavePeriodS(13.2);
      setManualWindKt(44);
      setManualRelAngleDeg(15);
      setManualSpeedKt(Math.min(vessel.maxSpeedKt, 16.5));
      setManualCurrentKt(-0.5);
    } else if (preset === 'slamming') {
      setManualWaveM(9.2);
      setManualWavePeriodS(10.4);
      setManualWindKt(56);
      setManualRelAngleDeg(6);
      setManualSpeedKt(vessel.designSpeedKt);
      setManualCurrentKt(-1.2);
    } else if (preset === 'broaching') {
      setManualWaveM(7.6);
      setManualWavePeriodS(10.8);
      setManualWindKt(50);
      setManualRelAngleDeg(162);
      setManualSpeedKt(Math.min(vessel.maxSpeedKt, 19.5));
      setManualCurrentKt(1.4);
    } else {
      setManualWaveM(1.2);
      setManualWavePeriodS(7.0);
      setManualWindKt(11);
      setManualRelAngleDeg(120);
      setManualSpeedKt(vessel.designSpeedKt);
      setManualCurrentKt(0.6);
    }
  };

  const applyRecommendedHelm = () => {
    setSourceMode('manual');
    setManualWaveM(activeWeather.waveHeightM);
    setManualWavePeriodS(activeWeather.wavePeriodS);
    setManualWindKt(activeWeather.windSpeedKt);
    const nextAngle = Math.min(
      180,
      Math.max(0, physics.relativeWaveAngleDeg + Math.abs(physics.recommendedCourseOffsetDeg))
    );
    setManualRelAngleDeg(nextAngle);
    setManualSpeedKt(physics.recommendedSpeedKt);
  };

  const pitchCanvasRef = useRef<HTMLCanvasElement>(null);
  const rollCanvasRef = useRef<HTMLCanvasElement>(null);

  // Live animated Hydrodynamic Pitch/Heave + Roll Cross-Section Canvases
  useEffect(() => {
    const pitchCanvas = pitchCanvasRef.current;
    const rollCanvas = rollCanvasRef.current;
    if (!pitchCanvas || !rollCanvas) return;

    const pCtx = pitchCanvas.getContext('2d');
    const rCtx = rollCanvas.getContext('2d');
    if (!pCtx || !rCtx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let animId = 0;
    let t = 0;

    const drawFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const pW = pitchCanvas.clientWidth || 540;
      const pH = pitchCanvas.clientHeight || 240;
      if (pitchCanvas.width !== pW * dpr || pitchCanvas.height !== pH * dpr) {
        pitchCanvas.width = pW * dpr;
        pitchCanvas.height = pH * dpr;
      }

      const rW = rollCanvas.clientWidth || 280;
      const rH = rollCanvas.clientHeight || 240;
      if (rollCanvas.width !== rW * dpr || rollCanvas.height !== rH * dpr) {
        rollCanvas.width = rW * dpr;
        rollCanvas.height = rH * dpr;
      }

      // === 1. PITCH & HEAVE LONGITUDINAL PROFILE ===
      pCtx.save();
      pCtx.scale(dpr, dpr);
      pCtx.clearRect(0, 0, pW, pH);

      // Sky & horizon gradient
      const skyGrad = pCtx.createLinearGradient(0, 0, 0, pH * 0.55);
      skyGrad.addColorStop(0, '#070B12');
      skyGrad.addColorStop(1, '#0E1726');
      pCtx.fillStyle = skyGrad;
      pCtx.fillRect(0, 0, pW, pH);

      const waterBaseY = pH * 0.58;
      const waveAmpPx = Math.min(34, 4 + activeWeather.waveHeightM * 2.8);
      const encFreq = (2 * Math.PI) / Math.max(3, physics.encounterPeriodS);
      const wavePhaseSpeed =
        physics.relativeWaveAngleDeg > 110 ? -0.055 : 0.065; // head vs following wave travel direction

      // Compute hull pitch & heave from physics
      const pitchRad =
        (physics.pitchAmplitudeDeg * Math.PI) / 180 * Math.sin(t * encFreq * 1.4);
      const heavePx = waveAmpPx * 0.42 * Math.cos(t * encFreq * 1.4 - 0.5);

      const shipCenterX = pW * 0.5;
      const shipCenterY = waterBaseY - 8 + heavePx;
      const hullLen = Math.min(pW * 0.68, 300);

      // Draw background distant wave layer
      pCtx.beginPath();
      pCtx.moveTo(0, pH);
      for (let x = 0; x <= pW; x += 6) {
        const y =
          waterBaseY -
          4 +
          waveAmpPx * 0.55 * Math.sin(x * 0.022 + t * wavePhaseSpeed * 0.8 + 1.2);
        pCtx.lineTo(x, y);
      }
      pCtx.lineTo(pW, pH);
      pCtx.closePath();
      pCtx.fillStyle = 'rgba(14, 116, 144, 0.22)';
      pCtx.fill();

      // Draw Vessel Silhouette (transformed by heave & pitch)
      pCtx.save();
      pCtx.translate(shipCenterX, shipCenterY);
      pCtx.rotate(pitchRad);

      // Hull body
      pCtx.beginPath();
      pCtx.moveTo(-hullLen * 0.48, -14); // stern deck
      pCtx.lineTo(hullLen * 0.43, -16); // foredeck
      pCtx.lineTo(hullLen * 0.52, -22); // bow flare
      pCtx.lineTo(hullLen * 0.47, 14); // bulbous bow base
      pCtx.lineTo(-hullLen * 0.44, 14); // keel stern
      pCtx.lineTo(-hullLen * 0.5, 4); // stern overhang
      pCtx.closePath();
      pCtx.fillStyle = '#1E293B';
      pCtx.fill();
      pCtx.strokeStyle = '#475569';
      pCtx.lineWidth = 1.2;
      pCtx.stroke();

      // Boot-top red waterline stripe
      pCtx.fillStyle = '#B91C1C';
      pCtx.fillRect(-hullLen * 0.44, 6, hullLen * 0.91, 5);

      // Vessel class superstructure & cargo visual
      if (vessel.vesselClass === 'Container') {
        // Container stacks
        const cols = 7;
        const blockW = (hullLen * 0.68) / cols;
        for (let i = 0; i < cols; i++) {
          const bx = -hullLen * 0.28 + i * blockW;
          pCtx.fillStyle = i % 2 === 0 ? '#0E7490' : '#0369A1';
          pCtx.fillRect(bx + 1, -34, blockW - 3, 18);
          pCtx.strokeStyle = '#070B12';
          pCtx.lineWidth = 0.8;
          pCtx.strokeRect(bx + 1, -34, blockW - 3, 18);
        }
        // Bridge tower
        pCtx.fillStyle = '#E2E8F0';
        pCtx.fillRect(-hullLen * 0.36, -46, 22, 32);
      } else if (vessel.vesselClass === 'LNG') {
        // Membrane prismatic cargo domes
        for (let i = 0; i < 4; i++) {
          const dx = -hullLen * 0.16 + i * (hullLen * 0.145);
          pCtx.beginPath();
          pCtx.arc(dx, -15, 16, Math.PI, 0);
          pCtx.fillStyle = '#CBD5E1';
          pCtx.fill();
        }
        pCtx.fillStyle = '#E2E8F0';
        pCtx.fillRect(-hullLen * 0.4, -44, 24, 29);
      } else if (vessel.vesselClass === 'RoRo') {
        // High enclosed car-carrier superstructure
        pCtx.fillStyle = '#E2E8F0';
        pCtx.fillRect(-hullLen * 0.44, -40, hullLen * 0.85, 25);
        pCtx.fillStyle = '#0E7490';
        pCtx.fillRect(-hullLen * 0.44, -27, hullLen * 0.85, 5);
        pCtx.fillStyle = '#0F172A';
        pCtx.fillRect(hullLen * 0.24, -37, 14, 6);
      } else if (vessel.vesselClass === 'GeneralCargo') {
        // Hatches + deck cargo cranes
        for (let i = 0; i < 3; i++) {
          const cxCrane = -hullLen * 0.16 + i * (hullLen * 0.18);
          pCtx.fillStyle = '#475569';
          pCtx.fillRect(cxCrane - 10, -21, 20, 6);
          pCtx.strokeStyle = '#F59E0B';
          pCtx.lineWidth = 1.6;
          pCtx.beginPath();
          pCtx.moveTo(cxCrane + 14, -15);
          pCtx.lineTo(cxCrane + 14, -34);
          pCtx.lineTo(cxCrane + 34, -44);
          pCtx.stroke();
        }
        pCtx.fillStyle = '#E2E8F0';
        pCtx.fillRect(-hullLen * 0.42, -40, 22, 25);
      } else if (vessel.vesselClass === 'PassengerFerry') {
        // Multi-tier passenger superstructure with observation windows
        pCtx.fillStyle = '#F1F5F9';
        pCtx.fillRect(-hullLen * 0.42, -38, hullLen * 0.82, 23);
        pCtx.fillStyle = '#0F172A';
        pCtx.fillRect(-hullLen * 0.36, -33, hullLen * 0.68, 5);
        pCtx.fillRect(-hullLen * 0.36, -24, hullLen * 0.68, 4);
        // Funnel
        pCtx.fillStyle = '#06B6D4';
        pCtx.fillRect(-hullLen * 0.14, -48, 16, 10);
      } else if (vessel.vesselClass === 'Tugboat') {
        // Forward wheelhouse + open aft towing deck + twin exhaust stacks
        pCtx.fillStyle = '#E2E8F0';
        pCtx.fillRect(hullLen * 0.02, -40, hullLen * 0.26, 25);
        pCtx.fillStyle = '#0F172A';
        pCtx.fillRect(hullLen * 0.12, -36, hullLen * 0.12, 6);
        pCtx.fillStyle = '#F59E0B';
        pCtx.fillRect(-hullLen * 0.06, -44, 8, 29);
        pCtx.fillStyle = '#475569';
        pCtx.fillRect(-hullLen * 0.36, -19, hullLen * 0.24, 4);
      } else {
        // Tanker / Bulk deck piping / hatches + aft bridge
        for (let i = 0; i < 5; i++) {
          const hx = -hullLen * 0.24 + i * (hullLen * 0.13);
          pCtx.fillStyle = vessel.vesselClass === 'Tanker' ? '#334155' : '#475569';
          pCtx.fillRect(hx, -22, hullLen * 0.09, 6);
        }
        pCtx.fillStyle = '#E2E8F0';
        pCtx.fillRect(-hullLen * 0.42, -42, 24, 27);
      }

      // Propeller at stern (flashes amber if racing risk high)
      pCtx.fillStyle = physics.propRacingPct > 25 ? '#F59E0B' : '#94A3B8';
      pCtx.fillRect(-hullLen * 0.48, 4, 5, 10);

      // Bow slamming / green-water visual indicator
      if (physics.slammingProbPct > 20 || physics.greenWaterRiskPct > 25) {
        pCtx.beginPath();
        pCtx.arc(hullLen * 0.47, -6, 12, 0, Math.PI * 2);
        pCtx.fillStyle =
          physics.overallSafetyState === 'Critical'
            ? 'rgba(244, 63, 94, 0.32)'
            : 'rgba(245, 158, 11, 0.25)';
        pCtx.fill();
      }

      pCtx.restore();

      // Foreground trochoidal ocean wave
      pCtx.beginPath();
      pCtx.moveTo(0, pH);
      for (let x = 0; x <= pW; x += 4) {
        const theta = x * 0.028 - t * wavePhaseSpeed * 1.4;
        const y =
          waterBaseY +
          waveAmpPx * Math.sin(theta) +
          waveAmpPx * 0.18 * Math.sin(2 * theta);
        pCtx.lineTo(x, y);
      }
      pCtx.lineTo(pW, pH);
      pCtx.closePath();
      const waterGrad = pCtx.createLinearGradient(0, waterBaseY - waveAmpPx, 0, pH);
      waterGrad.addColorStop(0, 'rgba(6, 182, 212, 0.36)');
      waterGrad.addColorStop(0.4, 'rgba(14, 116, 144, 0.42)');
      waterGrad.addColorStop(1, 'rgba(7, 11, 18, 0.88)');
      pCtx.fillStyle = waterGrad;
      pCtx.fill();

      // Wave crest stroke
      pCtx.beginPath();
      for (let x = 0; x <= pW; x += 4) {
        const theta = x * 0.028 - t * wavePhaseSpeed * 1.4;
        const y =
          waterBaseY +
          waveAmpPx * Math.sin(theta) +
          waveAmpPx * 0.18 * Math.sin(2 * theta);
        if (x === 0) pCtx.moveTo(x, y);
        else pCtx.lineTo(x, y);
      }
      pCtx.strokeStyle = '#38BDF8';
      pCtx.lineWidth = 1.6;
      pCtx.stroke();

      // HUD labels on pitch canvas
      pCtx.fillStyle = '#94A3B8';
      pCtx.font = '11px "JetBrains Mono", monospace';
      pCtx.fillText(
        `PITCH ±${physics.pitchAmplitudeDeg.toFixed(1)}° · BOW ACCEL ${physics.bowAccelG.toFixed(2)}g`,
        12,
        20
      );
      pCtx.fillText(
        `Hs ${activeWeather.waveHeightM.toFixed(1)}m · Tp ${activeWeather.wavePeriodS.toFixed(1)}s · Te ${physics.encounterPeriodS.toFixed(1)}s`,
        12,
        36
      );
      pCtx.restore();

      // === 2. TRANSVERSE STERN CROSS-SECTION (ROLL) ===
      rCtx.save();
      rCtx.scale(dpr, dpr);
      rCtx.clearRect(0, 0, rW, rH);

      rCtx.fillStyle = '#080D16';
      rCtx.fillRect(0, 0, rW, rH);

      const cx = rW * 0.5;
      const cy = rH * 0.58;

      // Safe roll envelope arc
      const maxSafeRad = (vessel.maxSafeRollDeg * Math.PI) / 180;
      rCtx.beginPath();
      rCtx.arc(cx, cy, 84, -Math.PI / 2 - maxSafeRad, -Math.PI / 2 + maxSafeRad);
      rCtx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
      rCtx.lineWidth = 3;
      rCtx.stroke();

      // Reference plumb line
      rCtx.beginPath();
      rCtx.moveTo(cx, cy - 94);
      rCtx.lineTo(cx, cy + 54);
      rCtx.strokeStyle = '#1E293B';
      rCtx.setLineDash([3, 3]);
      rCtx.lineWidth = 1;
      rCtx.stroke();
      rCtx.setLineDash([]);

      // Sea surface tilt
      const rollFreq =
        physics.parametricRollRisk !== 'Low'
          ? (Math.PI / Math.max(4, vessel.naturalRollPeriodS)) * 2
          : encFreq * 1.1;
      const liveRollDeg = physics.rollAmplitudeDeg * Math.sin(t * rollFreq * 1.5);
      const rollRad = (liveRollDeg * Math.PI) / 180;

      // Water backdrop
      rCtx.fillStyle = 'rgba(14, 116, 144, 0.25)';
      rCtx.fillRect(0, cy + 8, rW, rH - cy);
      rCtx.strokeStyle = '#0EA5E9';
      rCtx.lineWidth = 1.4;
      rCtx.beginPath();
      rCtx.moveTo(0, cy + 8);
      rCtx.lineTo(rW, cy + 8);
      rCtx.stroke();

      // Rolling hull cross section
      rCtx.save();
      rCtx.translate(cx, cy);
      rCtx.rotate(rollRad);

      // Hull trapezoid
      rCtx.beginPath();
      rCtx.moveTo(-42, -14);
      rCtx.lineTo(42, -14);
      rCtx.lineTo(36, 26);
      rCtx.lineTo(-36, 26);
      rCtx.closePath();
      rCtx.fillStyle = '#1E293B';
      rCtx.fill();
      rCtx.strokeStyle =
        physics.rollAmplitudeDeg > vessel.maxSafeRollDeg
          ? '#F43F5E'
          : physics.rollAmplitudeDeg > vessel.maxSafeRollDeg * 0.72
            ? '#F59E0B'
            : '#38BDF8';
      rCtx.lineWidth = 1.8;
      rCtx.stroke();

      // Cargo / Container stack on deck
      if (vessel.vesselClass === 'Container') {
        rCtx.fillStyle = '#0284C7';
        rCtx.fillRect(-34, -44, 68, 30);
        rCtx.strokeStyle = '#070B12';
        rCtx.strokeRect(-34, -44, 68, 30);
      } else {
        rCtx.fillStyle = '#CBD5E1';
        rCtx.fillRect(-16, -34, 32, 20);
      }

      // Mast plumb indicator
      rCtx.beginPath();
      rCtx.moveTo(0, -14);
      rCtx.lineTo(0, -76);
      rCtx.strokeStyle = '#94A3B8';
      rCtx.lineWidth = 1.4;
      rCtx.stroke();
      rCtx.beginPath();
      rCtx.arc(0, -76, 3, 0, Math.PI * 2);
      rCtx.fillStyle =
        physics.rollAmplitudeDeg > vessel.maxSafeRollDeg ? '#F43F5E' : '#06B6D4';
      rCtx.fill();

      rCtx.restore();

      rCtx.fillStyle = '#94A3B8';
      rCtx.font = '11px "JetBrains Mono", monospace';
      rCtx.fillText(`ROLL ±${physics.rollAmplitudeDeg.toFixed(1)}° (LIMIT ${vessel.maxSafeRollDeg}°)`, 12, 20);
      rCtx.fillText(`GM ${vessel.gmM.toFixed(2)}m · Tφ ${vessel.naturalRollPeriodS.toFixed(1)}s`, 12, 36);
      rCtx.restore();

      if (!reducedMotion) {
        t += 0.16;
        animId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [activeWeather, physics, vessel]);

  // Polar Danger Diagram helper (SVG 240x240)
  const polarCx = 120;
  const polarCy = 120;
  const polarR = 90;
  const speedToR = (spd: number) => Math.min(polarR, (spd / vessel.maxSpeedKt) * polarR);

  const sectorPath = (
    startDeg: number,
    endDeg: number,
    innerR: number,
    outerR: number
  ) => {
    const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;
    const x1 = polarCx + outerR * Math.cos(toRad(startDeg));
    const y1 = polarCy + outerR * Math.sin(toRad(startDeg));
    const x2 = polarCx + outerR * Math.cos(toRad(endDeg));
    const y2 = polarCy + outerR * Math.sin(toRad(endDeg));
    const x3 = polarCx + innerR * Math.cos(toRad(endDeg));
    const y3 = polarCy + innerR * Math.sin(toRad(endDeg));
    const x4 = polarCx + innerR * Math.cos(toRad(startDeg));
    const y4 = polarCy + innerR * Math.sin(toRad(startDeg));
    const largeArc = endDeg - startDeg > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4} ${y4} Z`;
  };

  const opR = speedToR(physics.effectiveSogKt);
  const opAngleRad = ((physics.relativeWaveAngleDeg - 90) * Math.PI) / 180;
  const opX = polarCx + opR * Math.cos(opAngleRad);
  const opY = polarCy + opR * Math.sin(opAngleRad);

  const recAngle = Math.min(
    180,
    Math.max(0, physics.relativeWaveAngleDeg + Math.abs(physics.recommendedCourseOffsetDeg))
  );
  const recR = speedToR(physics.recommendedSpeedKt);
  const recAngleRad = ((recAngle - 90) * Math.PI) / 180;
  const recX = polarCx + recR * Math.cos(recAngleRad);
  const recY = polarCy + recR * Math.sin(recAngleRad);

  const safetyTone =
    physics.overallSafetyState === 'Critical'
      ? 'text-rose-400 border-rose-500/40 bg-rose-500/10'
      : physics.overallSafetyState === 'Caution'
        ? 'text-amber-400 border-amber-500/40 bg-amber-500/10'
        : 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 p-5 max-w-[1600px] mx-auto">
      {/* Left Control Column (4 cols) */}
      <div className="xl:col-span-4 space-y-4">
        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" />
              Weather Input Source
            </h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {sourceMode === 'manual' ? 'Manual Sandbox' : `Voyage T+${currentHour}h`}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-[#070B12] border border-slate-800 rounded-md mb-4">
            {(
              [
                ['greatCircle', 'Great Circle'],
                ['optimized', 'Optimized'],
                ['manual', 'Sandbox'],
              ] as [SimSourceMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSourceMode(mode)}
                className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  sourceMode === mode
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Quick Stress Test Scenarios */}
          <div className="mb-4">
            <div className="text-[11px] font-medium text-slate-400 mb-2">
              Storm Stress Scenarios
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyStressPreset('parametric')}
                className="px-2.5 py-1.5 text-xs text-left bg-[#070B12] hover:bg-slate-800/80 border border-slate-800 rounded text-slate-300 transition-colors cursor-pointer"
              >
                Parametric Roll Trap
              </button>
              <button
                type="button"
                onClick={() => applyStressPreset('slamming')}
                className="px-2.5 py-1.5 text-xs text-left bg-[#070B12] hover:bg-slate-800/80 border border-slate-800 rounded text-slate-300 transition-colors cursor-pointer"
              >
                Head-Sea Slamming
              </button>
              <button
                type="button"
                onClick={() => applyStressPreset('broaching')}
                className="px-2.5 py-1.5 text-xs text-left bg-[#070B12] hover:bg-slate-800/80 border border-slate-800 rounded text-slate-300 transition-colors cursor-pointer"
              >
                Following Broach
              </button>
              <button
                type="button"
                onClick={() => applyStressPreset('calm')}
                className="px-2.5 py-1.5 text-xs text-left bg-[#070B12] hover:bg-slate-800/80 border border-slate-800 rounded text-slate-300 transition-colors cursor-pointer"
              >
                Calm Trade Winds
              </button>
            </div>
          </div>

          {/* Interactive Sea-State Sliders */}
          <div className="space-y-3 pt-3 border-t border-slate-800/80">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Significant Wave Height (Hs)</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {activeWeather.waveHeightM.toFixed(1)} m
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={13.0}
                step={0.1}
                value={sourceMode === 'manual' ? manualWaveM : activeWeather.waveHeightM}
                onChange={(e) => {
                  setSourceMode('manual');
                  setManualWaveM(parseFloat(e.target.value));
                }}
                className="w-full telemetry-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Peak Swell Period (Tp)</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {activeWeather.wavePeriodS.toFixed(1)} s
                </span>
              </div>
              <input
                type="range"
                min={5.0}
                max={18.0}
                step={0.2}
                value={sourceMode === 'manual' ? manualWavePeriodS : activeWeather.wavePeriodS}
                onChange={(e) => {
                  setSourceMode('manual');
                  setManualWavePeriodS(parseFloat(e.target.value));
                }}
                className="w-full telemetry-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">True Wind Speed</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {activeWeather.windSpeedKt.toFixed(0)} kt (Bft {activeWeather.beaufortScale})
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={75}
                step={1}
                value={sourceMode === 'manual' ? manualWindKt : activeWeather.windSpeedKt}
                onChange={(e) => {
                  setSourceMode('manual');
                  setManualWindKt(parseFloat(e.target.value));
                }}
                className="w-full telemetry-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Relative Wave Encounter Angle</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {physics.relativeWaveAngleDeg}° (
                  {physics.relativeWaveAngleDeg < 45
                    ? 'Head'
                    : physics.relativeWaveAngleDeg < 135
                      ? 'Beam'
                      : 'Following'}
                  )
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={2}
                value={sourceMode === 'manual' ? manualRelAngleDeg : physics.relativeWaveAngleDeg}
                onChange={(e) => {
                  setSourceMode('manual');
                  setManualRelAngleDeg(parseFloat(e.target.value));
                }}
                className="w-full telemetry-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-400">Ordered Vessel Speed</span>
                <span className="font-mono tabular-nums text-slate-100">
                  {activeSpeedKt.toFixed(1)} kt
                </span>
              </div>
              <input
                type="range"
                min={vessel.minSpeedKt}
                max={vessel.maxSpeedKt}
                step={0.2}
                value={sourceMode === 'manual' ? manualSpeedKt : activeSpeedKt}
                onChange={(e) => {
                  setSourceMode('manual');
                  setManualSpeedKt(parseFloat(e.target.value));
                }}
                className="w-full telemetry-slider"
              />
            </div>
          </div>
        </div>

        {/* Helm Advisory Card */}
        <div className={`border rounded-lg p-4 ${safetyTone}`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              {physics.overallSafetyState === 'Critical' ? (
                <ShieldAlert className="w-4 h-4" />
              ) : physics.overallSafetyState === 'Caution' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Seakeeping Envelope · {physics.overallSafetyState}
            </span>
            <span className="text-xs font-mono tabular-nums">
              Hdg {activeHeadingDeg}°
            </span>
          </div>
          <p className="text-xs text-slate-200 leading-relaxed mb-3">{physics.advisoryText}</p>
          {physics.overallSafetyState !== 'Nominal' && (
            <button
              type="button"
              onClick={applyRecommendedHelm}
              className="w-full py-2 px-3 bg-slate-900/90 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 rounded text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              Test Recommended Helm ({physics.recommendedSpeedKt} kt · +
              {Math.abs(physics.recommendedCourseOffsetDeg)}° Course)
            </button>
          )}
        </div>
      </div>

      {/* Right Visualization & Hydrodynamics Stage (8 cols) */}
      <div className="xl:col-span-8 space-y-4">
        {/* Live Hydrodynamic Wave Motion Viewports */}
        <div className="bg-[#0B111C] border border-slate-800/90 rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <Waves className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-semibold text-slate-100">
                Real-Time Hull Hydrodynamic Response · {vessel.name}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono tabular-nums">
              <span>LOA {vessel.loaM}m</span>
              <span>·</span>
              <span>LPP {vessel.lppM}m</span>
              <span>·</span>
              <span>Beam {vessel.beamM}m</span>
              <span>·</span>
              <span>Douglas Sea State {activeWeather.seaStateCode}</span>
              <button
                type="button"
                onClick={onOpenCustomizer}
                className="font-sans px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded border border-slate-700 transition-colors cursor-pointer"
              >
                Customize Ship
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/80">
            <div className="lg:col-span-2 h-60 relative">
              <canvas ref={pitchCanvasRef} className="w-full h-full block" />
            </div>
            <div className="lg:col-span-1 h-60 relative">
              <canvas ref={rollCanvasRef} className="w-full h-full block" />
            </div>
          </div>
        </div>

        {/* Middle Row: IMO Polar Seakeeping Diagram + Speed/Power Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* IMO MSC.1/Circ.1228 Polar Diagram */}
          <div className="lg:col-span-5 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-cyan-400" />
                IMO Polar Danger Envelope
              </h3>
              <span className="text-[11px] font-mono text-slate-400">MSC.1/Circ.1228</span>
            </div>

            <div className="flex items-center justify-center">
              <svg viewBox="0 0 240 240" className="w-56 h-56">
                {/* Speed Rings */}
                {[0.33, 0.66, 1.0].map((f, i) => (
                  <circle
                    key={i}
                    cx={polarCx}
                    cy={polarCy}
                    r={polarR * f}
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth={0.9}
                  />
                ))}

                {/* Head / Beam / Following Axes */}
                <line x1={polarCx} y1={polarCy - polarR} x2={polarCx} y2={polarCy + polarR} stroke="#1E293B" strokeWidth={0.9} />
                <line x1={polarCx - polarR} y1={polarCy} x2={polarCx + polarR} y2={polarCy} stroke="#1E293B" strokeWidth={0.9} />

                {/* Parametric Roll Danger Sector (Head & Following high-risk zones when Hs > 3.5m) */}
                {activeWeather.waveHeightM > 3.0 && (
                  <>
                    <path
                      d={sectorPath(-28, 28, polarR * 0.45, polarR)}
                      fill="rgba(244, 63, 94, 0.18)"
                      stroke="rgba(244, 63, 94, 0.55)"
                      strokeWidth={0.8}
                    />
                    <path
                      d={sectorPath(150, 210, polarR * 0.5, polarR)}
                      fill="rgba(245, 158, 11, 0.18)"
                      stroke="rgba(245, 158, 11, 0.55)"
                      strokeWidth={0.8}
                    />
                  </>
                )}

                {/* Beam Synchronous Roll Zone */}
                {activeWeather.waveHeightM > 4.0 && (
                  <>
                    <path
                      d={sectorPath(65, 115, polarR * 0.2, polarR * 0.92)}
                      fill="rgba(245, 158, 11, 0.12)"
                      stroke="rgba(245, 158, 11, 0.4)"
                      strokeDasharray="3 2"
                      strokeWidth={0.8}
                    />
                  </>
                )}

                {/* Cardinal Angle Labels */}
                <text x={polarCx} y={18} fill="#94A3B8" fontSize={9} fontFamily="JetBrains Mono, monospace" textAnchor="middle">
                  0° HEAD
                </text>
                <text x={228} y={polarCy + 3} fill="#94A3B8" fontSize={9} fontFamily="JetBrains Mono, monospace" textAnchor="end">
                  90°
                </text>
                <text x={polarCx} y={232} fill="#94A3B8" fontSize={9} fontFamily="JetBrains Mono, monospace" textAnchor="middle">
                  180° FOLLOW
                </text>

                {/* Recommended Safe Vector (if caution/critical) */}
                {physics.overallSafetyState !== 'Nominal' && (
                  <g>
                    <line
                      x1={polarCx}
                      y1={polarCy}
                      x2={recX}
                      y2={recY}
                      stroke="#10B981"
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                    />
                    <circle cx={recX} cy={recY} r={4} fill="#10B981" />
                  </g>
                )}

                {/* Current Operating Vector */}
                <line
                  x1={polarCx}
                  y1={polarCy}
                  x2={opX}
                  y2={opY}
                  stroke="#06B6D4"
                  strokeWidth={2}
                />
                <circle
                  cx={opX}
                  cy={opY}
                  r={5}
                  fill={
                    physics.overallSafetyState === 'Critical'
                      ? '#F43F5E'
                      : physics.overallSafetyState === 'Caution'
                        ? '#F59E0B'
                        : '#06B6D4'
                  }
                  stroke="#070B12"
                  strokeWidth={1.5}
                />
              </svg>
            </div>

            <div className="flex items-center justify-center gap-4 text-[11px] text-slate-400 mt-1">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" />
                Current Vector
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
                Safe Helm
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/40 border border-rose-500/60 inline-block" />
                Resonance
              </span>
            </div>
          </div>

          {/* Quantified Weather Effect Breakdown */}
          <div className="lg:col-span-7 bg-[#0B111C] border border-slate-800/90 rounded-lg p-4">
            <h3 className="text-xs font-semibold text-slate-100 mb-3">
              Propulsion, Speed Loss & Structural Loads
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-3 mb-3 border-b border-slate-800/80">
              <div>
                <div className="text-[11px] text-slate-400">Effective SOG</div>
                <div className="text-xl font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                  {physics.effectiveSogKt.toFixed(1)}{' '}
                  <span className="text-xs text-slate-400 font-normal">kt</span>
                </div>
                <div className="text-[11px] font-mono text-amber-400 tabular-nums">
                  -{physics.speedLossTotalKt.toFixed(1)} kt weather loss
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Shaft Power</div>
                <div className="text-xl font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                  {(physics.totalPowerKw / 1000).toFixed(1)}{' '}
                  <span className="text-xs text-slate-400 font-normal">MW</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {physics.engineLoadPct.toFixed(0)}% MCR load
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Fuel Surge</div>
                <div className="text-xl font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                  {physics.fuelRateMtDay.toFixed(1)}{' '}
                  <span className="text-xs text-slate-400 font-normal">MT/d</span>
                </div>
                <div
                  className={`text-[11px] font-mono tabular-nums ${
                    physics.fuelPenaltyPct > 15 ? 'text-rose-400' : 'text-cyan-400'
                  }`}
                >
                  +{physics.fuelPenaltyPct.toFixed(1)}% vs calm
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Hull Bending</div>
                <div className="text-xl font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                  {physics.hullBendingLoadPct.toFixed(0)}{' '}
                  <span className="text-xs text-slate-400 font-normal">%</span>
                </div>
                <div
                  className={`text-[11px] font-mono tabular-nums ${
                    physics.hullBendingLoadPct > 85 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {physics.hullBendingLoadPct > 85 ? 'Near limit' : 'Within limit'}
                </div>
              </div>
            </div>

            {/* Resistance & Seakeeping Table */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Calm Water Power</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {physics.calmPowerKw.toLocaleString()} kW
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Bow Slamming Probability</span>
                <span
                  className={`font-mono tabular-nums ${
                    physics.slammingProbPct > 25 ? 'text-rose-400' : 'text-slate-200'
                  }`}
                >
                  {physics.slammingProbPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Added Wave Resistance</span>
                <span className="font-mono tabular-nums text-amber-300">
                  +{physics.addedWavePowerKw.toLocaleString()} kW
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Propeller Racing Index</span>
                <span
                  className={`font-mono tabular-nums ${
                    physics.propRacingPct > 25 ? 'text-amber-400' : 'text-slate-200'
                  }`}
                >
                  {physics.propRacingPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Aerodynamic Wind Drag</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {physics.addedWindPowerKw >= 0 ? '+' : ''}
                  {physics.addedWindPowerKw.toLocaleString()} kW
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/60">
                <span className="text-slate-400">Green Water Deck Risk</span>
                <span
                  className={`font-mono tabular-nums ${
                    physics.greenWaterRiskPct > 25 ? 'text-rose-400' : 'text-slate-200'
                  }`}
                >
                  {physics.greenWaterRiskPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Parametric Roll Risk</span>
                <span
                  className={`font-mono font-medium ${
                    physics.parametricRollRisk === 'Critical'
                      ? 'text-rose-400'
                      : physics.parametricRollRisk === 'Moderate'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {physics.parametricRollRisk}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Surf-Riding / Broach</span>
                <span
                  className={`font-mono font-medium ${
                    physics.surfRidingRisk === 'Critical'
                      ? 'text-rose-400'
                      : physics.surfRidingRisk === 'Moderate'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {physics.surfRidingRisk}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
