import {
  CorridorPreset,
  OptimizationObjective,
  RouteVariantId,
  ShipPhysicsResult,
  SimulatedRouteResult,
  VesselProfile,
  VoyageComparison,
  VoyageStepSnapshot,
  WeatherCondition,
  WeatherScenarioConfig,
} from '../types/maritime';
import { ECA_ZONES } from './maritimeData';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_NM = 3440.065;

export function normalizeAngleDeg(deg: number): number {
  const res = deg % 360;
  return res < 0 ? res + 360 : res;
}

export function shortestAngleDiffDeg(a: number, b: number): number {
  let diff = normalizeAngleDeg(a - b);
  if (diff > 180) diff -= 360;
  return diff;
}

export function haversineNm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLam = (lon2 - lon1) * DEG_TO_RAD;

  const a =
    Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam / 2) * Math.sin(dLam / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_NM * c;
}

export function bearingDeg(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLam = (lon2 - lon1) * DEG_TO_RAD;

  const y = Math.sin(dLam) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  return normalizeAngleDeg(Math.atan2(y, x) * RAD_TO_DEG);
}

export function routeLengthNm(waypoints: [number, number][]): number {
  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    total += haversineNm(
      waypoints[i][0],
      waypoints[i][1],
      waypoints[i + 1][0],
      waypoints[i + 1][1]
    );
  }
  return total;
}

export function interpolateWaypoint(
  waypoints: [number, number][],
  distanceNm: number
): { lon: number; lat: number; headingDeg: number; totalNm: number } {
  const totalNm = routeLengthNm(waypoints);
  const clamped = Math.max(0, Math.min(distanceNm, totalNm));
  let acc = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lon1, lat1] = waypoints[i];
    const [lon2, lat2] = waypoints[i + 1];
    const segLen = haversineNm(lon1, lat1, lon2, lat2);
    if (acc + segLen >= clamped || i === waypoints.length - 2) {
      const f = segLen > 0 ? Math.max(0, Math.min(1, (clamped - acc) / segLen)) : 0;
      // Handle antimeridian wrap smoothly
      let dLon = lon2 - lon1;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      let lon = lon1 + dLon * f;
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
      const lat = lat1 + (lat2 - lat1) * f;
      return {
        lon,
        lat,
        headingDeg: bearingDeg(lon1, lat1, lon2, lat2),
        totalNm,
      };
    }
    acc += segLen;
  }

  const last = waypoints[waypoints.length - 1];
  return { lon: last[0], lat: last[1], headingDeg: 0, totalNm };
}

export function insertWaypointSmartly(
  waypoints: [number, number][],
  newPoint: [number, number]
): [number, number][] {
  if (waypoints.length < 2) return [...waypoints, newPoint];
  let bestIdx = 1;
  let bestPenalty = Infinity;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const orig = haversineNm(a[0], a[1], b[0], b[1]);
    const viaNew =
      haversineNm(a[0], a[1], newPoint[0], newPoint[1]) +
      haversineNm(newPoint[0], newPoint[1], b[0], b[1]);
    const penalty = viaNew - orig;
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestIdx = i + 1;
    }
  }

  const next = [...waypoints];
  next.splice(bestIdx, 0, [
    Number(newPoint[0].toFixed(2)),
    Number(newPoint[1].toFixed(2)),
  ]);
  return next;
}

export function pointInPolygon(lon: number, lat: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getEcaZoneAt(lon: number, lat: number): string | null {
  for (const zone of ECA_ZONES) {
    if (pointInPolygon(lon, lat, zone.polygon)) {
      return zone.name;
    }
  }
  return null;
}

export function getStormPositionAtHour(
  storm: CorridorPreset['storms'][number],
  hour: number,
  stormLatOffsetDeg: number
): { lon: number; lat: number; intensityFactor: number } {
  const halfDur = storm.durationHours / 2;
  const startH = Math.max(0, storm.peakHour - halfDur);
  const progress = Math.max(0, Math.min(1, (hour - startH) / storm.durationHours));

  let dLon = storm.endLon - storm.startLon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;

  let lon = storm.startLon + dLon * progress;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  const lat = storm.startLat + (storm.endLat - storm.startLat) * progress + stormLatOffsetDeg;

  // Bell curve intensity around peakHour
  const distFromPeak = Math.abs(hour - storm.peakHour) / (halfDur + 1e-6);
  const intensityFactor = Math.max(0.25, Math.exp(-0.9 * distFromPeak * distFromPeak));

  return { lon, lat, intensityFactor };
}

export function windKtToBeaufort(windKt: number): number {
  if (windKt < 1) return 0;
  if (windKt <= 3) return 1;
  if (windKt <= 6) return 2;
  if (windKt <= 10) return 3;
  if (windKt <= 16) return 4;
  if (windKt <= 21) return 5;
  if (windKt <= 27) return 6;
  if (windKt <= 33) return 7;
  if (windKt <= 40) return 8;
  if (windKt <= 47) return 9;
  if (windKt <= 55) return 10;
  if (windKt <= 63) return 11;
  return 12;
}

export function waveMToSeaState(hsM: number): number {
  if (hsM < 0.1) return 1;
  if (hsM < 0.5) return 2;
  if (hsM < 1.25) return 3;
  if (hsM < 2.5) return 4;
  if (hsM < 4.0) return 5;
  if (hsM < 6.0) return 6;
  if (hsM < 9.0) return 7;
  if (hsM < 14.0) return 8;
  return 9;
}

export function evaluateWeatherAt(
  lon: number,
  lat: number,
  hour: number,
  corridor: CorridorPreset,
  stormIntensityMultiplier: number,
  stormLatOffsetDeg: number,
  weatherScenario?: WeatherScenarioConfig,
  vesselHeadingDeg?: number
): WeatherCondition {
  // Base synoptic zonal wind field (Trades near equator, Westerlies 35-60 deg)
  const absLat = Math.abs(lat);
  const westerlyFactor = Math.exp(-Math.pow((absLat - 47) / 14, 2));
  const tradeFactor = Math.exp(-Math.pow((absLat - 16) / 10, 2));

  let uWind = 14 * westerlyFactor - 12 * tradeFactor + 4 * Math.sin(lon * 0.08 + hour * 0.015);
  let vWind = 4 * Math.cos(lat * 0.12 + hour * 0.02);

  let waveHeightM = 1.1 + 1.7 * westerlyFactor + 0.7 * tradeFactor;
  let wavePeriodS = 7.2 + 2.4 * westerlyFactor;
  let pressureHpa = 1015 - 6 * westerlyFactor;

  const scenarioStormScale = weatherScenario ? weatherScenario.stormWeight : 1.0;

  // Add storm contributions
  let stormProximityFactor = 0;
  for (const storm of corridor.storms) {
    const pos = getStormPositionAtHour(storm, hour, stormLatOffsetDeg);
    const distNm = haversineNm(lon, lat, pos.lon, pos.lat);
    if (distNm < storm.radiusNm * 2.2) {
      const rNorm = distNm / (storm.radiusNm * 0.48);
      // Rankine-like tangential vortex profile
      const vortexStrength =
        rNorm < 1
          ? rNorm * (0.4 + 0.6 * rNorm)
          : Math.exp(-0.75 * (rNorm - 1));
      const scale = pos.intensityFactor * stormIntensityMultiplier * scenarioStormScale * vortexStrength;

      const bearingFromCenter = bearingDeg(pos.lon, pos.lat, lon, lat);
      // Cyclonic inflow: Northern Hemisphere CCW (+90 - 15 inflow), Southern Hemisphere CW (-90 + 15 inflow)
      const hemi = pos.lat >= 0 ? -1 : 1;
      const windFlowDir = bearingFromCenter + hemi * 75;
      const windAddKt = storm.maxWindKt * scale;
      uWind += windAddKt * Math.sin(windFlowDir * DEG_TO_RAD);
      vWind += windAddKt * Math.cos(windFlowDir * DEG_TO_RAD);

      const waveDecay = Math.exp(-Math.pow(distNm / (storm.radiusNm * 0.85), 1.65));
      stormProximityFactor = Math.max(stormProximityFactor, pos.intensityFactor * waveDecay);
      const waveAdd = storm.maxWaveM * pos.intensityFactor * stormIntensityMultiplier * scenarioStormScale * waveDecay;
      waveHeightM = Math.max(waveHeightM, 1.4 + waveAdd);
      wavePeriodS = Math.max(wavePeriodS, 7.5 + 5.8 * Math.min(1, waveAdd / 8.5));
      pressureHpa -= (1014 - storm.pressureHpa) * pos.intensityFactor * stormIntensityMultiplier * scenarioStormScale * waveDecay;
    }
  }

  let windSpeedKt = Math.min(80, Math.hypot(uWind, vWind));
  // Meteorological wind direction is where wind blows FROM
  const blowToDeg = normalizeAngleDeg(Math.atan2(uWind, vWind) * RAD_TO_DEG);
  const windDirDeg = normalizeAngleDeg(blowToDeg + 180);
  // Swell lags slightly behind wind direction
  const waveDirDeg = normalizeAngleDeg(windDirDeg + 12 * Math.sin(lon * 0.05));

  // If a Weather Scenario preset/override is active, anchor ambient + storm range smoothly to user parameters
  if (weatherScenario) {
    const spatialMod = 0.88 + 0.34 * stormProximityFactor * Math.min(1.3, stormIntensityMultiplier);
    windSpeedKt = Math.min(85, Math.max(0, weatherScenario.windSpeedKt * spatialMod));
    waveHeightM = Math.min(
      14,
      Math.max(0.2, weatherScenario.waveHeightM * (0.9 + 0.3 * stormProximityFactor * stormIntensityMultiplier))
    );
    wavePeriodS = Math.max(4.5, weatherScenario.wavePeriodS + stormProximityFactor * 1.4);
    pressureHpa = Math.round(1018 - Math.max(0, windSpeedKt - 12) * 0.95);
  }

  // Evaluate ocean currents
  let currentSpeedKt = 0.2;
  let currentDirDeg = blowToDeg;
  for (const curr of corridor.currents) {
    for (let i = 0; i < curr.points.length - 1; i++) {
      const [lon1, lat1] = curr.points[i];
      const [lon2, lat2] = curr.points[i + 1];
      const midLon = (lon1 + lon2) / 2;
      const midLat = (lat1 + lat2) / 2;
      const d = haversineNm(lon, lat, midLon, midLat);
      if (d < curr.widthNm * 1.6) {
        const weight = Math.exp(-Math.pow(d / curr.widthNm, 2));
        const cSpeed = curr.speedKt * weight;
        if (cSpeed > currentSpeedKt) {
          currentSpeedKt = cSpeed;
          currentDirDeg = bearingDeg(lon1, lat1, lon2, lat2);
        }
      }
    }
  }

  if (weatherScenario) {
    currentSpeedKt = Math.abs(weatherScenario.currentKt);
    if (vesselHeadingDeg !== undefined) {
      currentDirDeg =
        weatherScenario.currentKt >= 0
          ? vesselHeadingDeg
          : normalizeAngleDeg(vesselHeadingDeg + 180);
    }
  }

  const beaufortScale = windKtToBeaufort(windSpeedKt);
  const seaStateCode = waveMToSeaState(waveHeightM);
  const visibilityNm = Math.max(0.8, 12 - Math.max(0, waveHeightM - 2) * 1.1 - Math.max(0, windSpeedKt - 25) * 0.12);

  return {
    windSpeedKt: Number(windSpeedKt.toFixed(1)),
    windDirDeg: Math.round(windDirDeg),
    waveHeightM: Number(waveHeightM.toFixed(2)),
    wavePeriodS: Number(wavePeriodS.toFixed(1)),
    waveDirDeg: Math.round(waveDirDeg),
    pressureHpa: Math.round(pressureHpa),
    currentSpeedKt: Number(currentSpeedKt.toFixed(2)),
    currentDirDeg: Math.round(currentDirDeg),
    beaufortScale,
    seaStateCode,
    visibilityNm: Number(visibilityNm.toFixed(1)),
    inEcaZone: getEcaZoneAt(lon, lat),
  };
}

export function simulateShipInWeather(
  vessel: VesselProfile,
  headingDeg: number,
  orderedSpeedKt: number,
  weather: WeatherCondition,
  hullFoulingPct: number = 6,
  loadingFactor: number = 1.0
): ShipPhysicsResult {
  const g = 9.81;
  const rhoWater = 1025;
  const rhoAir = 1.225;

  const speedMs = orderedSpeedKt * 0.514444;
  // Relative wave encounter angle: 0 = Head seas, 90 = Beam seas, 180 = Following seas
  const relWaveAngle = Math.abs(shortestAngleDiffDeg(weather.waveDirDeg, headingDeg));
  const relWindAngle = Math.abs(shortestAngleDiffDeg(weather.windDirDeg, headingDeg));

  const cosWave = Math.cos(relWaveAngle * DEG_TO_RAD);
  const sinWave = Math.sin(relWaveAngle * DEG_TO_RAD);

  // Deep-water wave physics
  const omega = (2 * Math.PI) / Math.max(4, weather.wavePeriodS);
  const waveLengthM = (g * weather.wavePeriodS * weather.wavePeriodS) / (2 * Math.PI);
  const waveCelerityMs = (g * weather.wavePeriodS) / (2 * Math.PI);
  const waveSteepness = weather.waveHeightM / Math.max(20, waveLengthM);

  // Encounter frequency: omega_e = omega - (omega^2 * V / g) * cos(encounterHeading)
  // Note: Head seas (relWaveAngle = 0) means vessel opposes wave propagation vector -> cosWave > 0 increases omega_e!
  const omegaE = Math.abs(omega + ((omega * omega * speedMs) / g) * cosWave);
  const encounterPeriodS = Math.min(45, Math.max(2.5, (2 * Math.PI) / Math.max(0.08, omegaE)));

  // Calm-water propulsion power based on Admiralty cubic law
  const speedRatio = orderedSpeedKt / vessel.designSpeedKt;
  const dispFactor = Math.pow(loadingFactor, 0.67);
  const calmPowerKw = vessel.mcrPowerKw * 0.78 * dispFactor * Math.pow(speedRatio, 3);

  // Added resistance in waves (Townsin/Kwon empirical radiation + diffraction)
  // Head & bow-quartering seas produce highest added resistance
  const headingWaveResistanceFactor =
    relWaveAngle <= 90
      ? 0.65 + 0.35 * cosWave
      : Math.max(0.12, 0.65 - 0.53 * Math.abs(cosWave));
  const lpp = Math.max(40, vessel.lppM || vessel.loaM * 0.96);
  const cbFactor = 0.72 + 0.35 * (vessel.blockCoeffCb || 0.75);
  const waveForceN =
    0.45 *
    rhoWater *
    g *
    Math.pow(weather.waveHeightM, 2) *
    (Math.pow(vessel.beamM, 2) / lpp) *
    headingWaveResistanceFactor *
    cbFactor *
    (1 + 0.35 * Math.min(1.5, lpp / waveLengthM));
  const addedWavePowerKw = (waveForceN * speedMs) / (1000 * 0.66);

  // Aerodynamic wind drag (Blendermann approximation)
  const relWindMs = weather.windSpeedKt * 0.514444;
  const appWindU = speedMs + relWindMs * Math.cos(relWindAngle * DEG_TO_RAD);
  const appWindV = relWindMs * Math.sin(relWindAngle * DEG_TO_RAD);
  const appWindSpeedMs = Math.hypot(appWindU, appWindV);
  const projectedArea =
    vessel.windageFrontM2 * Math.abs(Math.cos(relWindAngle * DEG_TO_RAD)) +
    0.22 * vessel.windageSideM2 * Math.abs(Math.sin(relWindAngle * DEG_TO_RAD));
  const dragDirSign = appWindU >= 0 ? 1 : -1;
  const windForceN = 0.5 * rhoAir * 0.88 * projectedArea * appWindSpeedMs * appWindU * dragDirSign;
  const addedWindPowerKw = Math.max(-calmPowerKw * 0.12, (windForceN * speedMs) / (1000 * 0.66));

  // Hull biofouling penalty
  const foulingPowerKw = calmPowerKw * (hullFoulingPct / 100);

  const rawRequiredPowerKw = Math.max(
    vessel.mcrPowerKw * 0.08,
    calmPowerKw + addedWavePowerKw + addedWindPowerKw + foulingPowerKw
  );

  // Engine MCR Cap -> Involuntary Speed Loss
  let totalPowerKw = rawRequiredPowerKw;
  let involuntarySpeedKt = orderedSpeedKt;
  if (rawRequiredPowerKw > vessel.mcrPowerKw) {
    totalPowerKw = vessel.mcrPowerKw;
    involuntarySpeedKt = orderedSpeedKt * Math.pow(vessel.mcrPowerKw / rawRequiredPowerKw, 0.31);
  } else {
    // Even below MCR, propeller slip & added resistance causes involuntary speed loss at fixed RPM
    const addedRatio = (addedWavePowerKw + Math.max(0, addedWindPowerKw)) / Math.max(1000, calmPowerKw);
    involuntarySpeedKt = orderedSpeedKt / Math.pow(1 + 0.52 * addedRatio, 0.33);
  }

  const speedLossWaveKt = Math.max(
    0,
    (orderedSpeedKt - involuntarySpeedKt) *
      (addedWavePowerKw / Math.max(1, addedWavePowerKw + Math.max(0, addedWindPowerKw)))
  );
  const speedLossWindKt = Math.max(0, orderedSpeedKt - involuntarySpeedKt - speedLossWaveKt);

  // Current assist along vessel heading
  const currentDiffDeg = shortestAngleDiffDeg(weather.currentDirDeg, headingDeg);
  const currentAssistKt = weather.currentSpeedKt * Math.cos(currentDiffDeg * DEG_TO_RAD);

  const effectiveSogKt = Math.max(3.5, involuntarySpeedKt + currentAssistKt);
  const effectiveRpm = Math.max(
    20,
    Math.round((vessel.typicalRpm || 85) * (involuntarySpeedKt / Math.max(1, vessel.designSpeedKt)))
  );
  const engineLoadPct = Math.min(100, (totalPowerKw / vessel.mcrPowerKw) * 100);

  // SFOC curve (optimal around 75-85% MCR, higher at very low or peak load)
  const loadFactor = engineLoadPct / 100;
  const sfocMultiplier = 1 + 0.14 * Math.pow(loadFactor - 0.78, 2);
  const baseFuelAtDesignKt =
    vessel.typicalFuelMtDay > 0
      ? vessel.typicalFuelMtDay
      : (vessel.mcrPowerKw * 0.78 * vessel.sfocGPerKwh * 24) / 1_000_000;
  const calmFuelRateMtDay = baseFuelAtDesignKt * dispFactor * Math.pow(speedRatio, 3);
  const powerScaleRatio = calmPowerKw > 0 ? totalPowerKw / calmPowerKw : 1;
  const fuelRateMtDay = calmFuelRateMtDay * powerScaleRatio * sfocMultiplier;
  const fuelPenaltyPct = calmFuelRateMtDay > 0 ? ((fuelRateMtDay - calmFuelRateMtDay) / calmFuelRateMtDay) * 100 : 0;
  const co2RateMtDay = fuelRateMtDay * 3.114; // IMO emission factor for VLSFO

  // Hydrodynamic Seakeeping Motions (RAO resonance physics)
  const rollTuning = vessel.naturalRollPeriodS / Math.max(3, encounterPeriodS);
  const synchronousRollFactor = 1 / Math.sqrt(Math.pow(1 - rollTuning * rollTuning, 2) + Math.pow(0.28 * rollTuning, 2));

  // Parametric roll resonance check (Te approx 0.5 * T_phi in head or following seas)
  const halfPeriodTuning = Math.abs(encounterPeriodS - vessel.naturalRollPeriodS * 0.5) / (vessel.naturalRollPeriodS * 0.5);
  const isHeadOrFollowing = Math.abs(cosWave) > 0.68;
  const wavelengthMatch = waveLengthM > lpp * 0.65 && waveLengthM < lpp * 1.7;
  const parametricAmplifier =
    isHeadOrFollowing && wavelengthMatch && halfPeriodTuning < 0.24 && weather.waveHeightM > 3.2
      ? 1 + 2.4 * (1 - halfPeriodTuning / 0.24) * Math.min(1.4, weather.waveHeightM / 5.0)
      : 1.0;

  const baseWaveSlopeDeg = Math.atan(Math.PI * waveSteepness) * RAD_TO_DEG;
  const beamRollExcitation = 0.22 + 0.78 * sinWave;
  const rollAmplitudeDeg = Math.min(
    36,
    baseWaveSlopeDeg *
      beamRollExcitation *
      Math.min(3.4, synchronousRollFactor) *
      parametricAmplifier *
      (1.15 - 0.06 * Math.min(6, vessel.gmM))
  );

  // Pitch amplitude peaks in head seas where wavelength ~ ship LPP, attenuated in short waves (< 0.3..0.8 LPP)
  const pitchLengthFactor = Math.exp(-Math.pow((waveLengthM - lpp * 0.95) / (lpp * 0.65), 2));
  const shortWavePitchFactor = Math.min(1, Math.max(0, (waveLengthM / lpp - 0.3) / 0.5));
  const pitchAmplitudeDeg = Math.min(
    11.5,
    baseWaveSlopeDeg *
      (0.25 + 0.75 * Math.max(0, cosWave) + 0.35 * Math.abs(cosWave)) *
      (0.45 + 0.85 * pitchLengthFactor) *
      shortWavePitchFactor
  );

  // Bow vertical acceleration (in g)
  const bowMotionM = (lpp * 0.46) * Math.sin(pitchAmplitudeDeg * DEG_TO_RAD) + weather.waveHeightM * 0.38;
  const bowAccelG = Number(
    Math.min(1.25, (bowMotionM * Math.pow((2 * Math.PI) / encounterPeriodS, 2)) / g).toFixed(2)
  );

  // Ochi slamming probability (depends on head sea pitch/bow emergence)
  const headSeaFactor = Math.max(0, cosWave);
  const slammingProbPct = Math.min(
    95,
    Math.max(0, (weather.waveHeightM - 2.4) * 5.8 * headSeaFactor * (0.5 + speedRatio * 0.65) * (bowAccelG / 0.25))
  );

  // Propeller racing (stern emergence in steep head or following seas)
  const propRacingPct = Math.min(
    88,
    Math.max(0, (weather.waveHeightM - 3.0) * 4.9 * (0.4 + 0.6 * Math.abs(cosWave)) * (1.2 - 0.25 * loadingFactor))
  );

  // Green water on deck risk (scaled by hull freeboard = depth - draft)
  const freeboardM = Math.max(2.5, (vessel.depthM || vessel.designDraftM * 1.55) - vessel.designDraftM * loadingFactor);
  const freeboardFactor = Math.min(1.6, Math.max(0.55, 9.5 / freeboardM));
  const greenWaterRiskPct = Math.min(
    92,
    Math.max(
      0,
      (weather.waveHeightM - 3.5) * 6.0 * freeboardFactor * (0.35 + 0.65 * headSeaFactor) * (0.7 + 0.3 * speedRatio)
    )
  );

  // Hull Girder Bending Moment load (% of permissible still-water + wave bending limit)
  const hullBendingLoadPct = Math.min(
    115,
    36 + weather.waveHeightM * 4.6 * (0.45 + 0.55 * pitchLengthFactor) * (0.85 + 0.2 * (vessel.blockCoeffCb || 0.75)) + (loadingFactor - 1) * 18
  );

  const parametricRollRisk: ShipPhysicsResult['parametricRollRisk'] =
    parametricAmplifier > 2.0 || (rollAmplitudeDeg > vessel.maxSafeRollDeg && isHeadOrFollowing)
      ? 'Critical'
      : parametricAmplifier > 1.35 || rollAmplitudeDeg > vessel.maxSafeRollDeg * 0.72
        ? 'Moderate'
        : 'Low';

  const surfRidingRatio = (speedMs * 1.15) / Math.max(4, waveCelerityMs);
  const surfRidingRisk: ShipPhysicsResult['surfRidingRisk'] =
    relWaveAngle > 135 && weather.waveHeightM > 4.2 && surfRidingRatio > 0.8 && surfRidingRatio < 1.3
      ? 'Critical'
      : relWaveAngle > 125 && weather.waveHeightM > 3.2 && surfRidingRatio > 0.65
        ? 'Moderate'
        : 'Low';

  let overallSafetyState: ShipPhysicsResult['overallSafetyState'] = 'Nominal';
  if (
    rollAmplitudeDeg > vessel.maxSafeRollDeg ||
    bowAccelG > vessel.maxSafeAccelG ||
    slammingProbPct > 35 ||
    parametricRollRisk === 'Critical' ||
    surfRidingRisk === 'Critical' ||
    hullBendingLoadPct > 92
  ) {
    overallSafetyState = 'Critical';
  } else if (
    rollAmplitudeDeg > vessel.maxSafeRollDeg * 0.72 ||
    bowAccelG > vessel.maxSafeAccelG * 0.75 ||
    slammingProbPct > 16 ||
    parametricRollRisk === 'Moderate' ||
    surfRidingRisk === 'Moderate' ||
    hullBendingLoadPct > 76
  ) {
    overallSafetyState = 'Caution';
  }

  // Voluntary Speed Reduction & Helm Mitigation Advisory
  let voluntarySpeedReductionKt = 0;
  let recommendedCourseOffsetDeg = 0;
  let recommendedSpeedKt = orderedSpeedKt;
  let advisoryText = 'Sea state within structural and cargo lashing thresholds. Maintain planned track and speed.';

  if (overallSafetyState !== 'Nominal') {
    if (parametricRollRisk !== 'Low') {
      recommendedCourseOffsetDeg = relWaveAngle < 90 ? 22 : -22;
      voluntarySpeedReductionKt = Number(Math.max(1.5, orderedSpeedKt * 0.16).toFixed(1));
      recommendedSpeedKt = Number(Math.max(vessel.minSpeedKt, orderedSpeedKt - voluntarySpeedReductionKt).toFixed(1));
      advisoryText = `Parametric roll resonance detected (Te ${encounterPeriodS.toFixed(1)}s vs 0.5·Tφ ${(vessel.naturalRollPeriodS * 0.5).toFixed(1)}s). Alter course ${Math.abs(recommendedCourseOffsetDeg)}° to shift encounter period and reduce speed to ${recommendedSpeedKt} kt.`;
    } else if (surfRidingRisk !== 'Low') {
      recommendedCourseOffsetDeg = 28;
      voluntarySpeedReductionKt = Number(Math.max(2.0, orderedSpeedKt * 0.22).toFixed(1));
      recommendedSpeedKt = Number(Math.max(vessel.minSpeedKt, orderedSpeedKt - voluntarySpeedReductionKt).toFixed(1));
      advisoryText = `Surf-riding / broaching envelope in following seas. Alter heading ${recommendedCourseOffsetDeg}° off wave crest and reduce speed to ${recommendedSpeedKt} kt.`;
    } else if (slammingProbPct > 20 || bowAccelG > vessel.maxSafeAccelG * 0.8) {
      recommendedCourseOffsetDeg = 18;
      voluntarySpeedReductionKt = Number(Math.min(4.5, (slammingProbPct / 15) * 1.4).toFixed(1));
      recommendedSpeedKt = Number(Math.max(vessel.minSpeedKt, orderedSpeedKt - voluntarySpeedReductionKt).toFixed(1));
      advisoryText = `Elevated bow slamming (${slammingProbPct.toFixed(0)}%) and vertical acceleration (${bowAccelG.toFixed(2)}g). Apply voluntary speed reduction to ${recommendedSpeedKt} kt and ease bow 18° off head swell.`;
    } else if (rollAmplitudeDeg > vessel.maxSafeRollDeg * 0.72) {
      recommendedCourseOffsetDeg = relWaveAngle < 90 ? -20 : 20;
      voluntarySpeedReductionKt = 1.2;
      recommendedSpeedKt = Number(Math.max(vessel.minSpeedKt, orderedSpeedKt - 1.2).toFixed(1));
      advisoryText = `Synchronous beam rolling (${rollAmplitudeDeg.toFixed(1)}°). Alter heading 20° into swell quarter to dampen roll amplitude.`;
    }
  }

  return {
    orderedSpeedKt: Number(orderedSpeedKt.toFixed(1)),
    effectiveSogKt: Number(effectiveSogKt.toFixed(1)),
    effectiveRpm,
    speedLossTotalKt: Number(Math.max(0, orderedSpeedKt - involuntarySpeedKt).toFixed(2)),
    speedLossWindKt: Number(speedLossWindKt.toFixed(2)),
    speedLossWaveKt: Number(speedLossWaveKt.toFixed(2)),
    currentAssistKt: Number(currentAssistKt.toFixed(2)),
    calmPowerKw: Math.round(calmPowerKw),
    addedWavePowerKw: Math.round(addedWavePowerKw),
    addedWindPowerKw: Math.round(addedWindPowerKw),
    foulingPowerKw: Math.round(foulingPowerKw),
    totalPowerKw: Math.round(totalPowerKw),
    engineLoadPct: Number(engineLoadPct.toFixed(1)),
    fuelRateMtDay: Number(fuelRateMtDay.toFixed(1)),
    calmFuelRateMtDay: Number(calmFuelRateMtDay.toFixed(1)),
    fuelPenaltyPct: Number(fuelPenaltyPct.toFixed(1)),
    co2RateMtDay: Number(co2RateMtDay.toFixed(1)),
    relativeWaveAngleDeg: Math.round(relWaveAngle),
    encounterPeriodS: Number(encounterPeriodS.toFixed(1)),
    rollAmplitudeDeg: Number(rollAmplitudeDeg.toFixed(1)),
    pitchAmplitudeDeg: Number(pitchAmplitudeDeg.toFixed(1)),
    bowAccelG,
    slammingProbPct: Number(slammingProbPct.toFixed(1)),
    propRacingPct: Number(propRacingPct.toFixed(1)),
    greenWaterRiskPct: Number(greenWaterRiskPct.toFixed(1)),
    hullBendingLoadPct: Number(hullBendingLoadPct.toFixed(1)),
    parametricRollRisk,
    surfRidingRisk,
    overallSafetyState,
    voluntarySpeedReductionKt,
    recommendedCourseOffsetDeg,
    recommendedSpeedKt,
    advisoryText,
  };
}

function buildDynamicOptimizedWaypoints(
  corridor: CorridorPreset,
  objective: OptimizationObjective,
  stormLatOffsetDeg: number,
  stormIntensityMultiplier: number
): [number, number][] {
  const base = corridor.waypointsOptimizedBase.map((pt) => [...pt] as [number, number]);
  if (corridor.id === 'north-atlantic' || corridor.id === 'north-pacific') {
    // Dynamically shift mid-ocean waypoints away from storm core depending on objective
    const shiftFactor =
      objective === 'min_risk'
        ? 1.35
        : objective === 'min_fuel'
          ? 1.05
          : objective === 'fastest_eta'
            ? 0.55
            : 0.95;

    const stormPush =
      (stormLatOffsetDeg < -1 ? 3.2 : -2.6 * stormIntensityMultiplier) * shiftFactor;

    return base.map(([lon, lat], idx) => {
      if (idx >= 3 && idx <= base.length - 3) {
        const bell = Math.sin(((idx - 2) / (base.length - 4)) * Math.PI);
        return [lon, Number((lat + stormPush * bell).toFixed(2))];
      }
      return [lon, lat];
    });
  }
  return base;
}

function calculateCiiGrade(ciiValue: number, required: number): SimulatedRouteResult['ciiGrade'] {
  const ratio = ciiValue / required;
  if (ratio <= 0.83) return 'A';
  if (ratio <= 0.94) return 'B';
  if (ratio <= 1.07) return 'C';
  if (ratio <= 1.19) return 'D';
  return 'E';
}

export function simulateRouteVariant(
  id: RouteVariantId,
  label: string,
  waypoints: [number, number][],
  corridor: CorridorPreset,
  vessel: VesselProfile,
  orderedSpeedKt: number,
  stormIntensityMultiplier: number,
  stormLatOffsetDeg: number,
  hullFoulingPct: number,
  loadingFactor: number,
  autoSlowSteamingInStorm: boolean,
  weatherScenario?: WeatherScenarioConfig
): SimulatedRouteResult {
  const totalDistanceNm = routeLengthNm(waypoints);
  const timeline: VoyageStepSnapshot[] = [];

  let distanceCoveredNm = 0;
  let hour = 0;
  const dtHours = 3; // 3-hour integration step for smooth accurate curves
  let cumulativeFuelMt = 0;
  let calmBaselineFuelMt = 0;
  let ecaFuelMt = 0;
  let vlsfoFuelMt = 0;
  let maxWaveEncounteredM = 0;
  let maxWindEncounteredKt = 0;
  let maxRollDeg = 0;
  let speedSum = 0;
  let loadSum = 0;
  let highRiskHours = 0;

  while (distanceCoveredNm < totalDistanceNm && hour < 1200) {
    const pos = interpolateWaypoint(waypoints, distanceCoveredNm);
    const weather = evaluateWeatherAt(
      pos.lon,
      pos.lat,
      hour,
      corridor,
      stormIntensityMultiplier,
      stormLatOffsetDeg,
      weatherScenario,
      pos.headingDeg
    );

    // Optional voluntary weather-routing speed modulation in rough weather
    let stepOrderedSpeed = orderedSpeedKt;
    if (autoSlowSteamingInStorm && id !== 'greatCircle') {
      if (weather.waveHeightM > 6.5) {
        stepOrderedSpeed = Math.max(vessel.minSpeedKt, orderedSpeedKt * 0.82);
      } else if (weather.waveHeightM > 4.5) {
        stepOrderedSpeed = Math.max(vessel.minSpeedKt, orderedSpeedKt * 0.92);
      }
    }

    const physics = simulateShipInWeather(
      vessel,
      pos.headingDeg,
      stepOrderedSpeed,
      weather,
      hullFoulingPct,
      loadingFactor
    );

    const stepFuel = (physics.fuelRateMtDay / 24) * dtHours;
    const stepCalmFuel = (physics.calmFuelRateMtDay / 24) * dtHours;
    cumulativeFuelMt += stepFuel;
    calmBaselineFuelMt += stepCalmFuel;
    if (weather.inEcaZone) {
      ecaFuelMt += stepFuel;
    } else {
      vlsfoFuelMt += stepFuel;
    }

    maxWaveEncounteredM = Math.max(maxWaveEncounteredM, weather.waveHeightM);
    maxWindEncounteredKt = Math.max(maxWindEncounteredKt, weather.windSpeedKt);
    maxRollDeg = Math.max(maxRollDeg, physics.rollAmplitudeDeg);
    speedSum += physics.effectiveSogKt;
    loadSum += physics.engineLoadPct;
    if (physics.overallSafetyState !== 'Nominal') {
      highRiskHours += dtHours;
    }

    timeline.push({
      hour,
      lon: pos.lon,
      lat: pos.lat,
      headingDeg: Math.round(pos.headingDeg),
      distanceCoveredNm: Number(distanceCoveredNm.toFixed(1)),
      remainingNm: Number(Math.max(0, totalDistanceNm - distanceCoveredNm).toFixed(1)),
      weather,
      physics,
      cumulativeFuelMt: Number(cumulativeFuelMt.toFixed(1)),
      cumulativeCo2Mt: Number((cumulativeFuelMt * 3.114).toFixed(1)),
    });

    const stepDist = physics.effectiveSogKt * dtHours;
    distanceCoveredNm += stepDist;
    hour += dtHours;
  }

  // Final arrival snapshot
  const finalPos = interpolateWaypoint(waypoints, totalDistanceNm);
  const finalWeather = evaluateWeatherAt(
    finalPos.lon,
    finalPos.lat,
    hour,
    corridor,
    stormIntensityMultiplier,
    stormLatOffsetDeg,
    weatherScenario,
    finalPos.headingDeg
  );
  const finalPhysics = simulateShipInWeather(
    vessel,
    finalPos.headingDeg,
    orderedSpeedKt,
    finalWeather,
    hullFoulingPct,
    loadingFactor
  );
  timeline.push({
    hour,
    lon: finalPos.lon,
    lat: finalPos.lat,
    headingDeg: Math.round(finalPos.headingDeg),
    distanceCoveredNm: Number(totalDistanceNm.toFixed(1)),
    remainingNm: 0,
    weather: finalWeather,
    physics: finalPhysics,
    cumulativeFuelMt: Number(cumulativeFuelMt.toFixed(1)),
    cumulativeCo2Mt: Number((cumulativeFuelMt * 3.114).toFixed(1)),
  });

  const steps = Math.max(1, timeline.length - 1);
  const co2Mt = cumulativeFuelMt * 3.114;
  const fuelCostUsd = vlsfoFuelMt * corridor.bunkerPriceVlsfo + ecaFuelMt * corridor.bunkerPriceMgo;
  // EU ETS 100% phase-in (50% scope for extra-EU legs)
  const etsScopeFactor = corridor.destCode === 'NLRTM' || corridor.originCode === 'NLRTM' || corridor.destCode === 'GIGIB' ? 0.5 : 0.15;
  const etsCostUsd = co2Mt * etsScopeFactor * corridor.carbonPriceEurMt * 1.09;

  // IMO CII = gCO2 / (DWT * Distance)
  const ciiValue = (co2Mt * 1_000_000) / Math.max(1, vessel.dwtMt * totalDistanceNm);
  const ciiGrade = calculateCiiGrade(ciiValue, vessel.ciiRequired2026);

  const etaDeltaHours = hour - corridor.laycanWindowHours;
  const laycanMissProbPct = Math.min(
    99,
    Math.max(2, 18 + etaDeltaHours * 2.2 + highRiskHours * 0.45)
  );

  const departureDate = new Date('2026-12-02T08:00:00Z');
  const etaDate = new Date(departureDate.getTime() + hour * 3600 * 1000);
  const etaDateStr = etaDate.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  void etaDateStr;

  return {
    id,
    label,
    waypoints,
    distanceNm: Math.round(totalDistanceNm),
    durationHours: hour,
    etaDeltaHours,
    totalFuelMt: Number(cumulativeFuelMt.toFixed(1)),
    calmBaselineFuelMt: Number(calmBaselineFuelMt.toFixed(1)),
    ecaFuelMt: Number(ecaFuelMt.toFixed(1)),
    vlsfoFuelMt: Number(vlsfoFuelMt.toFixed(1)),
    co2Mt: Number(co2Mt.toFixed(1)),
    fuelCostUsd: Math.round(fuelCostUsd),
    etsCostUsd: Math.round(etsCostUsd),
    maxWaveEncounteredM: Number(maxWaveEncounteredM.toFixed(2)),
    maxWindEncounteredKt: Number(maxWindEncounteredKt.toFixed(1)),
    maxRollDeg: Number(maxRollDeg.toFixed(1)),
    avgSpeedKt: Number((speedSum / steps).toFixed(1)),
    avgEngineLoadPct: Number((loadSum / steps).toFixed(1)),
    ciiValue: Number(ciiValue.toFixed(2)),
    ciiGrade,
    laycanMissProbPct: Number(laycanMissProbPct.toFixed(0)),
    highRiskHours,
    timeline,
  };
}

export function runFullVoyageOptimization(params: {
  corridor: CorridorPreset;
  vessel: VesselProfile;
  orderedSpeedKt: number;
  objective: OptimizationObjective;
  stormIntensityMultiplier: number;
  stormLatOffsetDeg: number;
  hullFoulingPct: number;
  loadingFactor: number;
  customWaypointOffsetDeg: number;
  customOptimizedWaypoints?: [number, number][] | null;
  weatherScenario?: WeatherScenarioConfig;
}): VoyageComparison {
  const {
    corridor,
    vessel,
    orderedSpeedKt,
    objective,
    stormIntensityMultiplier,
    stormLatOffsetDeg,
    hullFoulingPct,
    loadingFactor,
    customWaypointOffsetDeg,
    customOptimizedWaypoints,
    weatherScenario,
  } = params;

  const speedMultiplier =
    objective === 'min_fuel' ? 0.91 : objective === 'fastest_eta' ? 1.07 : 1.0;
  const optSpeed = Math.min(
    vessel.maxSpeedKt,
    Math.max(vessel.minSpeedKt, orderedSpeedKt * speedMultiplier)
  );

  const optWaypoints =
    customOptimizedWaypoints && customOptimizedWaypoints.length >= 2
      ? customOptimizedWaypoints
      : buildDynamicOptimizedWaypoints(
          corridor,
          objective,
          stormLatOffsetDeg,
          stormIntensityMultiplier
        ).map(([lon, lat], idx, arr) => {
          if (idx >= 2 && idx <= arr.length - 3) {
            return [lon, Number((lat + customWaypointOffsetDeg).toFixed(2))] as [number, number];
          }
          return [lon, lat] as [number, number];
        });

  const greatCircle = simulateRouteVariant(
    'greatCircle',
    'Great Circle (Baseline)',
    corridor.waypointsGreatCircle,
    corridor,
    vessel,
    orderedSpeedKt,
    stormIntensityMultiplier,
    stormLatOffsetDeg,
    hullFoulingPct,
    loadingFactor,
    false,
    weatherScenario
  );

  const optimized = simulateRouteVariant(
    'optimized',
    'Weather-Optimized Route',
    optWaypoints,
    corridor,
    vessel,
    optSpeed,
    stormIntensityMultiplier,
    stormLatOffsetDeg,
    hullFoulingPct,
    loadingFactor,
    objective !== 'fastest_eta',
    weatherScenario
  );

  const conservative = simulateRouteVariant(
    'conservative',
    'Storm-Avoidance Route',
    corridor.waypointsConservative,
    corridor,
    vessel,
    Math.max(vessel.minSpeedKt, orderedSpeedKt * 0.95),
    stormIntensityMultiplier,
    stormLatOffsetDeg,
    hullFoulingPct,
    loadingFactor,
    true,
    weatherScenario
  );

  const fuelSavedMt = Number((greatCircle.totalFuelMt - optimized.totalFuelMt).toFixed(1));
  const fuelSavedPct =
    greatCircle.totalFuelMt > 0
      ? Number(((fuelSavedMt / greatCircle.totalFuelMt) * 100).toFixed(1))
      : 0;
  const co2SavedMt = Number((greatCircle.co2Mt - optimized.co2Mt).toFixed(1));
  const costSavedUsd = Math.round(
    greatCircle.fuelCostUsd +
      greatCircle.etsCostUsd -
      (optimized.fuelCostUsd + optimized.etsCostUsd)
  );
  const maxWaveReductionM = Number(
    (greatCircle.maxWaveEncounteredM - optimized.maxWaveEncounteredM).toFixed(2)
  );

  return {
    greatCircle,
    optimized,
    conservative,
    fuelSavedMt,
    fuelSavedPct,
    co2SavedMt,
    costSavedUsd,
    maxWaveReductionM,
  };
}

export function getSnapshotAtHour(
  route: SimulatedRouteResult,
  targetHour: number
): VoyageStepSnapshot {
  const tl = route.timeline;
  if (tl.length === 0) {
    throw new Error('Route timeline is empty');
  }
  if (targetHour <= tl[0].hour) return tl[0];
  if (targetHour >= tl[tl.length - 1].hour) return tl[tl.length - 1];

  for (let i = 0; i < tl.length - 1; i++) {
    if (targetHour >= tl[i].hour && targetHour <= tl[i + 1].hour) {
      const span = tl[i + 1].hour - tl[i].hour;
      const f = span > 0 ? (targetHour - tl[i].hour) / span : 0;
      return f < 0.5 ? tl[i] : tl[i + 1];
    }
  }
  return tl[tl.length - 1];
}

export interface ScenarioConditionAnalysis {
  shipTypeLabel: string;
  vesselName: string;
  scenarioLabel: string;
  orderedSpeedKt: number;
  effectiveSogKt: number;
  currentEffectKt: number;
  speedLossKt: number;
  speedLossPct: number;
  effectiveRpm: number;
  typicalRpm: number;
  fuelRateMtDay: number;
  calmFuelRateMtDay: number;
  fuelPenaltyPct: number;
  voyageTotalFuelMt: number;
  voyageStatus: 'Nominal — On Schedule' | 'Caution — Weather Delay' | 'Critical — Severe Weather Hold';
  voyageStatusTone: 'Nominal' | 'Caution' | 'Critical';
  physics: ShipPhysicsResult;
  comparison: VoyageComparison;
}

export function evaluateScenarioConditionAnalysis(params: {
  vessel: VesselProfile;
  corridor: CorridorPreset;
  scenario: WeatherScenarioConfig;
  orderedSpeedKt: number;
  objective: OptimizationObjective;
  hullFoulingPct: number;
  loadingFactor: number;
  shipTypeLabel: string;
}): ScenarioConditionAnalysis {
  const {
    vessel,
    corridor,
    scenario,
    orderedSpeedKt,
    objective,
    hullFoulingPct,
    loadingFactor,
    shipTypeLabel,
  } = params;

  const heading = 270;
  const relAngle = 22; // Bow-quartering encounter representative of open-ocean weather exposure
  const weather: WeatherCondition = {
    windSpeedKt: scenario.windSpeedKt,
    windDirDeg: (heading + relAngle) % 360,
    waveHeightM: scenario.waveHeightM,
    wavePeriodS: scenario.wavePeriodS,
    waveDirDeg: (heading + relAngle) % 360,
    pressureHpa: Math.round(1018 - Math.max(0, scenario.windSpeedKt - 12) * 0.95),
    currentSpeedKt: Math.abs(scenario.currentKt),
    currentDirDeg: scenario.currentKt >= 0 ? heading : (heading + 180) % 360,
    beaufortScale: windKtToBeaufort(scenario.windSpeedKt),
    seaStateCode: waveMToSeaState(scenario.waveHeightM),
    visibilityNm: Number(Math.max(0.8, 12 - scenario.waveHeightM * 0.85).toFixed(1)),
    inEcaZone: null,
  };

  const physics = simulateShipInWeather(
    vessel,
    heading,
    orderedSpeedKt,
    weather,
    hullFoulingPct,
    loadingFactor
  );

  const comparison = runFullVoyageOptimization({
    corridor,
    vessel,
    orderedSpeedKt,
    objective,
    stormIntensityMultiplier: 1.0,
    stormLatOffsetDeg: 0,
    hullFoulingPct,
    loadingFactor,
    customWaypointOffsetDeg: 0,
    weatherScenario: scenario,
  });

  // Through-water involuntary speed loss (after MCR cap, before ocean current is added)
  const speedLossKt = physics.speedLossTotalKt;
  const speedLossPct =
    orderedSpeedKt > 0 ? Number(((speedLossKt / orderedSpeedKt) * 100).toFixed(1)) : 0;

  let voyageStatusTone: 'Nominal' | 'Caution' | 'Critical' = physics.overallSafetyState;
  if (speedLossPct >= 22 || scenario.waveHeightM >= 7.0) {
    voyageStatusTone = 'Critical';
  } else if (speedLossPct >= 8 || scenario.waveHeightM >= 3.5) {
    if (voyageStatusTone === 'Nominal') voyageStatusTone = 'Caution';
  }

  const voyageStatus: ScenarioConditionAnalysis['voyageStatus'] =
    voyageStatusTone === 'Critical'
      ? 'Critical — Severe Weather Hold'
      : voyageStatusTone === 'Caution'
        ? 'Caution — Weather Delay'
        : 'Nominal — On Schedule';

  return {
    shipTypeLabel,
    vesselName: vessel.name,
    scenarioLabel: scenario.label,
    orderedSpeedKt,
    effectiveSogKt: physics.effectiveSogKt,
    currentEffectKt: physics.currentAssistKt,
    speedLossKt,
    speedLossPct,
    effectiveRpm: physics.effectiveRpm,
    typicalRpm: vessel.typicalRpm,
    fuelRateMtDay: physics.fuelRateMtDay,
    calmFuelRateMtDay: physics.calmFuelRateMtDay,
    fuelPenaltyPct: physics.fuelPenaltyPct,
    voyageTotalFuelMt: comparison.optimized.totalFuelMt,
    voyageStatus,
    voyageStatusTone,
    physics,
    comparison,
  };
}
