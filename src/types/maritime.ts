export type VesselClass =
  | 'Container'
  | 'Tanker'
  | 'Bulk'
  | 'PassengerFerry'
  | 'Tugboat'
  | 'LNG'
  | 'GeneralCargo'
  | 'RoRo';

export type OptimizationObjective = 'balanced' | 'min_fuel' | 'fastest_eta' | 'min_risk';

export type AppTab = 'chart' | 'simulator' | 'performance' | 'emissions' | 'operations';

export type WeatherScenarioId = 'calm' | 'moderate' | 'rough' | 'storm';

export interface WeatherScenarioConfig {
  id: WeatherScenarioId;
  label: string;
  windSpeedKt: number;
  waveHeightM: number;
  currentKt: number; // Positive = favorable following component, negative = head current
  wavePeriodS: number;
  stormWeight: number;
  description: string;
}

export type ReportKind = 'voyage' | 'comparison' | 'technical';

export interface ScenarioCombinationSelection {
  vesselId: string;
  scenarioId: WeatherScenarioId;
}

export interface VesselProfile {
  id: string;
  name: string;
  imo: string;
  vesselClass: VesselClass;
  loaM: number;
  lppM: number;
  beamM: number;
  depthM: number;
  designDraftM: number;
  blockCoeffCb: number;
  dwtMt: number;
  displacementMt: number;
  gmM: number; // Metacentric height (stability)
  naturalRollPeriodS: number;
  designSpeedKt: number;
  maxSpeedKt: number;
  minSpeedKt: number;
  typicalRpm: number; // Typical service shaft RPM (simulated default)
  typicalFuelMtDay: number; // Typical calm-water daily fuel consumption MT/day (simulated default)
  mcrPowerKw: number; // Maximum Continuous Rating
  sfocGPerKwh: number; // Specific Fuel Oil Consumption
  windageFrontM2: number;
  windageSideM2: number;
  maxSafeRollDeg: number;
  maxSafeAccelG: number;
  ciiRequired2026: number; // gCO2 / (dwt * nm)
  cargoDescription: string;
  isCustom?: boolean;
}

export interface StormSystem {
  id: string;
  name: string;
  pressureHpa: number;
  startLon: number;
  startLat: number;
  endLon: number;
  endLat: number;
  maxWindKt: number;
  maxWaveM: number;
  radiusNm: number;
  peakHour: number;
  durationHours: number;
}

export interface OceanCurrent {
  id: string;
  name: string;
  points: [number, number][];
  speedKt: number;
  widthNm: number;
}

export interface EcaZone {
  id: string;
  name: string;
  sulfurLimitPct: number;
  polygon: [number, number][];
}

export interface PortLocation {
  code: string;
  name: string;
  region: string;
  coords: [number, number]; // [lon, lat]
}

export interface CorridorPreset {
  id: string;
  name: string;
  regionLabel: string;
  originName: string;
  originCode: string;
  destName: string;
  destCode: string;
  origin: [number, number];
  dest: [number, number];
  waypointsGreatCircle: [number, number][];
  waypointsOptimizedBase: [number, number][];
  waypointsConservative: [number, number][];
  storms: StormSystem[];
  currents: OceanCurrent[];
  mapCenter: [number, number];
  mapScale: number;
  laycanWindowHours: number;
  portCongestionHours: number;
  bunkerPriceVlsfo: number; // USD/MT
  bunkerPriceMgo: number; // USD/MT
  carbonPriceEurMt: number;
}

export interface WeatherCondition {
  windSpeedKt: number;
  windDirDeg: number; // meteorological: direction wind blows FROM
  waveHeightM: number; // Significant wave height Hs
  wavePeriodS: number; // Peak wave period Tp
  waveDirDeg: number; // direction waves come FROM
  pressureHpa: number;
  currentSpeedKt: number;
  currentDirDeg: number; // direction current flows TOWARD
  beaufortScale: number;
  seaStateCode: number; // Douglas sea scale 0-9
  visibilityNm: number;
  inEcaZone: string | null;
}

export interface ShipPhysicsResult {
  orderedSpeedKt: number;
  effectiveSogKt: number;
  effectiveRpm: number;
  speedLossTotalKt: number;
  speedLossWindKt: number;
  speedLossWaveKt: number;
  currentAssistKt: number;
  calmPowerKw: number;
  addedWavePowerKw: number;
  addedWindPowerKw: number;
  foulingPowerKw: number;
  totalPowerKw: number;
  engineLoadPct: number;
  fuelRateMtDay: number;
  calmFuelRateMtDay: number;
  fuelPenaltyPct: number;
  co2RateMtDay: number;
  relativeWaveAngleDeg: number; // 0 = Head, 90 = Beam, 180 = Following
  encounterPeriodS: number;
  rollAmplitudeDeg: number;
  pitchAmplitudeDeg: number;
  bowAccelG: number;
  slammingProbPct: number;
  propRacingPct: number;
  greenWaterRiskPct: number;
  hullBendingLoadPct: number;
  parametricRollRisk: 'Low' | 'Moderate' | 'Critical';
  surfRidingRisk: 'Low' | 'Moderate' | 'Critical';
  overallSafetyState: 'Nominal' | 'Caution' | 'Critical';
  voluntarySpeedReductionKt: number;
  recommendedCourseOffsetDeg: number;
  recommendedSpeedKt: number;
  advisoryText: string;
}

export interface VoyageStepSnapshot {
  hour: number;
  lon: number;
  lat: number;
  headingDeg: number;
  distanceCoveredNm: number;
  remainingNm: number;
  weather: WeatherCondition;
  physics: ShipPhysicsResult;
  cumulativeFuelMt: number;
  cumulativeCo2Mt: number;
}

export type RouteVariantId = 'greatCircle' | 'optimized' | 'conservative';

export interface SimulatedRouteResult {
  id: RouteVariantId;
  label: string;
  waypoints: [number, number][];
  distanceNm: number;
  durationHours: number;
  etaDeltaHours: number;
  totalFuelMt: number;
  calmBaselineFuelMt: number;
  ecaFuelMt: number;
  vlsfoFuelMt: number;
  co2Mt: number;
  fuelCostUsd: number;
  etsCostUsd: number;
  maxWaveEncounteredM: number;
  maxWindEncounteredKt: number;
  maxRollDeg: number;
  avgSpeedKt: number;
  avgEngineLoadPct: number;
  ciiValue: number;
  ciiGrade: 'A' | 'B' | 'C' | 'D' | 'E';
  laycanMissProbPct: number;
  highRiskHours: number;
  timeline: VoyageStepSnapshot[];
}

export interface VoyageComparison {
  greatCircle: SimulatedRouteResult;
  optimized: SimulatedRouteResult;
  conservative: SimulatedRouteResult;
  fuelSavedMt: number;
  fuelSavedPct: number;
  co2SavedMt: number;
  costSavedUsd: number;
  maxWaveReductionM: number;
}
