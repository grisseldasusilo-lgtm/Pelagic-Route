import { jsPDF } from 'jspdf';
import { VesselProfile, WeatherScenarioConfig } from '../types/maritime';
import { slugifyToken } from './pdfReport';

/**
 * Generates a comprehensive Technical Architecture & Engineering Documentation PDF
 * grounded exclusively in the actual Pelagic Route codebase.
 * Contains ZERO API keys, OAuth tokens, or client secrets.
 */
export function generateTechnicalPdfReport(params: {
  shipTypeLabel: string;
  vessel: VesselProfile;
  scenario: WeatherScenarioConfig;
}): { blob: Blob; bytes: Uint8Array; fileName: string } {
  const { shipTypeLabel, vessel, scenario } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 18;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(14);
    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(14, 116, 144);
    doc.text(title, margin, y);
    y += 1.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(margin, y, pageW - margin, y);
    y += 5;
  };

  const addSubheading = (title: string) => {
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 4.5;
  };

  const addParagraph = (text: string, fontSize = 8.4) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(text, contentW) as string[];
    ensureSpace(wrapped.length * 4.2 + 2);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.2 + 2.5;
  };

  const addBulletList = (items: string[]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    for (const item of items) {
      const wrapped = doc.splitTextToSize(`• ${item}`, contentW - 3) as string[];
      ensureSpace(wrapped.length * 4.0 + 1.5);
      doc.text(wrapped, margin + 2, y);
      y += wrapped.length * 4.0 + 1.5;
    }
    y += 1.5;
  };

  const addCodeBlock = (caption: string, codeLines: string[]) => {
    const lineH = 3.6;
    const blockH = codeLines.length * lineH + 7;
    ensureSpace(blockH + 10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text(caption, margin, y);
    y += 3.5;

    doc.setFillColor(11, 17, 28);
    doc.setDrawColor(30, 41, 59);
    doc.rect(margin, y, contentW, blockH, 'FD');

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(226, 232, 240);
    codeLines.forEach((line, idx) => {
      doc.text(line, margin + 3, y + 5 + idx * lineH);
    });
    y += blockH + 4.5;
  };

  // Cover Header
  doc.setFillColor(11, 17, 28);
  doc.rect(0, 0, pageW, 40, 'F');
  doc.setTextColor(6, 182, 212);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PELAGIC ROUTE · TECHNICAL ARCHITECTURE & ENGINEERING SPECIFICATION', margin, 11);

  doc.setTextColor(248, 250, 252);
  doc.setFontSize(15.5);
  doc.text('Application Design, Hydrodynamic Formulas & Workspace Integration', margin, 20.5);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC  |  Active Ship Type: ${shipTypeLabel} (${vessel.name})  |  Scenario: ${scenario.label}`,
    margin,
    28.5
  );
  doc.text(
    'Security Notice: Contains no API keys, OAuth tokens, or client secrets. Preset parameters are Simulated Data.',
    margin,
    34.5
  );

  y = 49;

  // 1. Purpose
  addSectionTitle('1. Application Purpose');
  addParagraph(
    'Pelagic Route is a client-side maritime weather routing, hydrodynamic seakeeping simulation, and voyage performance optimization web application. It enables marine superintendents, masters, and voyage analysts to compare Great Circle baseline tracks against weather-optimized and storm-avoidance routes across global maritime corridors, quantify weather-induced speed loss and bunker penalties, verify IMO Carbon Intensity Indicator (CII) compliance, and export PDF performance reports to Google Drive and Gmail.'
  );

  // 2. Implemented Features
  addSectionTitle('2. Implemented Features');
  addBulletList([
    'Interactive Nautical Weather Chart (NauticalChart.tsx): Renders world coastlines via d3-geo (geoNaturalEarth1) and world-atlas/countries-110m.json, cyclone/gale pressure systems, ocean currents, 0.10% sulfur ECA polygons, and three simulated route tracks. Supports dragging waypoints directly on the map, clicking ocean points to insert waypoints (insertWaypointSmartly), right-clicking to delete waypoints, and editing exact coordinates or choosing among 18 global ports (RouteEditorModal.tsx).',
    'Hydrodynamic Ship Simulator (ShipSimulatorView.tsx): Live HTML5 Canvas animations of longitudinal pitch/heave motion and transverse roll cross-sections paired with an IMO MSC.1/Circ.1228 Polar Danger Envelope SVG diagram covering parametric roll resonance, head-sea slamming, bow vertical acceleration, green water risk, and surf-riding/broaching advisories.',
    'Customizable Ship Types & Naval Architecture (VesselCustomizerModal.tsx & PerformanceDashboardView.tsx): Supports 5 primary quick-select ship types (Container Ship, Bulk Carrier, Tanker, Passenger Ferry, Tugboat) plus LNG, General Cargo, and Ro-Ro classes. Users can edit typical Service Speed (kt), Engine RPM, Baseline Fuel Consumption (MT/day), LOA, LPP, Beam, Depth, Design Draft, Block Coefficient (Cb), GM, and SFOC.',
    'Weather Scenario Simulation & Comparison (PerformanceDashboardView.tsx): Provides Calm, Moderate, Rough, and Storm presets (labeled Simulated Data) with editable Wind Speed (kt), Wave Height Hs (m), and Ocean Current (kt). Includes 4 SVG analytics charts (stacked propulsion power attribution, calm-vs-weather fuel burn, sea-state exposure histogram, wave-vs-fuel scatter plot), Voyage Status evaluation, and a multi-combination Comparison Report PDF builder.',
    'Emissions, CII & Operations Risk Views (EmissionsCiiView.tsx, OperationsRiskView.tsx): Models Just-In-Time slow-steaming curves, hull biofouling penalties, IMO CII grades A-E, EU ETS cost exposure, ECA MGO vs. VLSFO fuel splits, laycan delay probability, and 12-hour passage plan CSV export.',
    'Google Workspace PDF Delivery (SendReportModal.tsx, googleWorkspace.ts, pdfReport.ts): Client-side jsPDF report generation for Voyage Performance, Multi-Combination Comparison, and Technical Documentation PDFs with Google OAuth sign-in, Google Drive folder upload, and Gmail API MIME email attachment dispatch.',
  ]);

  // 3. Tech Stack
  addSectionTitle('3. Technology Stack (from package.json)');
  addBulletList([
    'UI Framework: React 19.0.1 with TypeScript 7.0.2 (strict moduleResolution: "bundler", noEmit lint check).',
    'Build & Styling: Vite 8.3.0 with @vitejs/plugin-react 6.1.1, Tailwind CSS 4.3.3 (@tailwindcss/vite), Outfit / Plus Jakarta Sans / JetBrains Mono typography, and lucide-react 0.546.0 icons.',
    'Geospatial Mapping: d3-geo 3.1.2, topojson-client 3.1.0, and world-atlas 2.0.2 (110m vector land topology).',
    'PDF Generation: jsPDF 4.2.1 (client-side vector & text PDF assembly producing Blob and Uint8Array outputs).',
    'Authentication & Cloud APIs: Firebase Auth 13.4.0 (GoogleAuthProvider via signInWithPopup), Google Drive REST API v3, and Gmail REST API v1.',
  ]);

  // 4. File Structure
  addSectionTitle('4. Actual Repository File Structure');
  addCodeBlock('Workspace Layout (src/ & root entry files)', [
    'index.html                          HTML shell, SEO metadata, Google Fonts (Outfit, Jakarta Sans, JetBrains Mono)',
    'package.json                        Dependencies and npm scripts (dev, build, lint via tsc --noEmit)',
    'src/App.tsx                         Root state coordinator (corridor, vessel, scenario, auth, playback, modals)',
    'src/types/maritime.ts               TypeScript interfaces (VesselProfile, WeatherScenarioConfig, ShipPhysicsResult)',
    'src/engine/maritimeData.ts          Simulated vessel presets, ship class defaults, ports, ECA zones, weather presets',
    'src/engine/physicsEngine.ts         Spherical geometry, synoptic weather model, hydrodynamic physics & optimization',
    'src/services/googleWorkspace.ts     Firebase OAuth popup, in-memory token cache, Drive v3 upload, Gmail MIME send',
    'src/services/pdfReport.ts           Performance breakdown, Voyage Performance PDF & Multi-Combination Comparison PDF',
    'src/services/technicalReportPdf.ts  Generates this Technical Architecture & Engineering Documentation PDF',
    'src/components/NauticalChart.tsx    Interactive D3 world map, storm fields, currents, and draggable waypoints',
    'src/components/PerformanceDashboardView.tsx  Ship/Scenario selectors, 4 analytics SVG charts, report actions',
    'src/components/ShipSimulatorView.tsx         Canvas heave/pitch/roll simulator & IMO polar danger envelope',
    'src/components/EmissionsCiiView.tsx          JIT slow-steaming curve, hull fouling ROI, CII & ECA fuel split',
    'src/components/OperationsRiskView.tsx        Laycan timeline, berth congestion advisory & CSV passage log',
    'src/components/SendReportModal.tsx           Mandatory pre-send confirmation modal for Drive & Gmail dispatch',
    'src/components/ComparisonReportModal.tsx     Multi-(Ship Type x Weather Scenario) selection & comparison preview',
    'src/components/VesselCustomizerModal.tsx     LOA/LPP/Beam/Draft/Cb/RPM/Fuel hull editor & hydrostatics estimator',
    'src/components/RouteEditorModal.tsx          Global 18-port origin/dest selector & exact waypoint table editor',
  ]);

  // 5. Data Flow
  addSectionTitle('5. Application Data Flow');
  addParagraph(
    'State flows unidirectionally from src/App.tsx into simulation, visualization, and reporting modules:'
  );
  addBulletList([
    '1. User Calibration: Selecting a Ship Type (Container, Bulk, Tanker, Passenger Ferry, Tugboat), editing ship defaults (Service Speed, RPM, Calm Fuel, LOA/LPP/Beam), choosing a Weather Scenario (Calm, Moderate, Rough, Storm), editing wind/wave/current, or dragging route waypoints updates React state in App.tsx.',
    '2. Deterministic Voyage Engine: useMemo triggers runFullVoyageOptimization() -> simulateRouteVariant() for Great Circle, Weather-Optimized, and Storm-Avoidance tracks. Each leg steps in dt = 3 hour intervals along great-circle/polyline segments using evaluateWeatherAt() and simulateShipInWeather().',
    '3. Scenario Impact Evaluation: evaluateScenarioConditionAnalysis() evaluates the active ship type and editable weather scenario directly at open-ocean encounter conditions to yield speed loss (kt & %), effective shaft RPM, daily/voyage fuel consumption, and Voyage Status (Nominal / Caution / Critical).',
    '4. Rendering & PDF Assembly: Computed VoyageComparison and ScenarioConditionAnalysis objects feed SVG/Canvas charts in PerformanceDashboardView, NauticalChart, and ShipSimulatorView, and drive jsPDF builders in pdfReport.ts and technicalReportPdf.ts.',
    '5. Authorized Workspace Dispatch: Clicking Send Report, Comparison Report, or Send Technical Report opens SendReportModal.tsx. After explicit user confirmation and Google sign-in, googleWorkspace.ts reads the in-memory Bearer token to POST multipart/form-data to Drive API v3 and base64url MIME payloads to Gmail API v1.',
  ]);

  // 6. Formulas, Units & Assumptions
  addSectionTitle('6. Voyage Performance Formulas, Units & Assumptions');
  addSubheading('6.1 Geometry, Wave Dispersion & Encounter Frequency');
  addBulletList([
    'Haversine Distance: d = 2 * R_E * atan2(sqrt(a), sqrt(1-a)) [NM], with Earth radius R_E = 3440.065 NM.',
    'Deep-Water Wave Length & Celerity: lambda = (g * T_p^2) / (2 * pi) [m], c_w = (g * T_p) / (2 * pi) [m/s], g = 9.81 m/s^2, wave angular frequency omega = 2 * pi / max(4, T_p) [rad/s].',
    'Encounter Frequency & Period: omega_e = |omega + (omega^2 * V / g) * cos(mu)| [rad/s], T_e = clamp(2.5, 45, 2 * pi / omega_e) [s], where V = speed_kt * 0.514444 [m/s] and mu = relative wave encounter angle [deg] (0 deg head seas, 90 deg beam, 180 deg following).',
  ]);

  addSubheading('6.2 Hydrostatics, Calm Power, Added Resistance & Speed Loss');
  addBulletList([
    'Hull Displacement Estimate: Delta = L_PP * B * T * C_b * 1.025 [MT], seawater density rho_w = 1025 kg/m^3.',
    'Natural Roll Period (Weiss Formula): T_phi = 0.8 * B / sqrt(max(0.5, GM)) [s].',
    'Admiralty Calm Propulsion Power: P_calm = 0.78 * P_MCR * f_load^0.67 * (V_ord / V_design)^3 [kW].',
    'Added Wave Resistance Force (Townsin/Kwon Empirical Form): F_wave = 0.45 * rho_w * g * H_s^2 * (B^2 / L_PP) * f_heading(mu) * (0.72 + 0.35 * C_b) * (1 + 0.35 * min(1.5, L_PP / lambda)) [N]; P_wave = (F_wave * V) / (1000 * 0.66) [kW] assuming quasi-propulsive efficiency eta_D = 0.66.',
    'Aerodynamic Wind Drag (Blendermann Approximation): F_wind = 0.5 * rho_air * 0.88 * A_proj * V_app * u_app [N] with rho_air = 1.225 kg/m^3, C_D = 0.88, A_proj = A_front*|cos(alpha)| + 0.22*A_side*|sin(alpha)| [m^2]; P_wind = max(-0.12*P_calm, (F_wind * V)/(1000 * 0.66)) [kW].',
    'Hull Biofouling & Total Power: P_foul = P_calm * (fouling_% / 100) [kW]; P_req = P_calm + P_wave + P_wind + P_foul [kW].',
    'Involuntary Speed Loss & SOG: If P_req > P_MCR, engine caps at MCR and V_inv = V_ord * (P_MCR / P_req)^0.31 [kt]; below MCR, propeller slip yields V_inv = V_ord / (1 + 0.52 * ((P_wave + max(0, P_wind)) / max(1000, P_calm)))^0.33 [kt]. Effective Speed Over Ground: SOG = max(3.5, V_inv + V_curr * cos(delta_curr)) [kt].',
    'Effective Shaft RPM (Propeller Law): RPM_eff = round(RPM_typical * (V_inv / V_design)) [RPM].',
  ]);

  addSubheading('6.3 Fuel Consumption, Emissions, CII & Seakeeping Safety');
  addBulletList([
    'SFOC Load Curve & Fuel Rate: m_SFOC = 1 + 0.14 * (L - 0.78)^2 where L = P_total / P_MCR. Calm fuel baseline scales from editable typicalFuelMtDay: F_calm = F_typical * f_load^0.67 * (V_ord / V_design)^3 [MT/day]; Weather fuel rate: F_day = F_calm * (P_total / P_calm) * m_SFOC [MT/day].',
    'CO2 & IMO CII: CO2 = F_total * 3.114 [MT CO2] (IMO VLSFO emission factor); CII = (CO2 * 10^6) / (DWT * Distance_NM) [gCO2/(dwt*NM)]. Grades A-E compare CII / CII_req against thresholds (0.83, 0.94, 1.07, 1.19).',
    'Pitch & Short-Wave Attenuation: Pitch response scales with wave slope, heading, length-tuning Gaussian pitchLengthFactor, and a short-wave cut-off factor k_short = clamp(0, 1, (lambda / L_PP - 0.3) / 0.5) so short calm waves (lambda <= 0.3 * L_PP) do not trigger false bow acceleration caps and attenuate smoothly up to 0.8 * L_PP.',
    'Seakeeping & Voyage Status Assumptions: Assumes deep-water regular swell harmonics, steady 3-hour integration steps, eta_D = 0.66 constant propulsive coefficient, and simulated preset baselines for vessel classes and weather scenarios.',
  ]);

  // 7. Google Drive & Gmail Integration
  addSectionTitle('7. Google Drive & Gmail OAuth Integration');
  addParagraph(
    'Workspace authentication and API calls execute purely on the client via Firebase Auth and browser fetch requests—no server-side OAuth redirect endpoints or client secrets are used in the preview environment:'
  );
  addBulletList([
    'OAuth Setup & Scopes: GoogleAuthProvider requests https://www.googleapis.com/auth/drive and https://www.googleapis.com/auth/gmail.send using prompt: "consent" via signInWithPopup(auth, provider).',
    'In-Memory Token Security: The OAuth access token is held exclusively in a module-scoped variable (cachedAccessToken) inside src/services/googleWorkspace.ts and is never written to localStorage, sessionStorage, or cookies. onAuthStateChanged and logoutGoogle() clear cachedAccessToken when signed out, and HTTP 401 responses invoke clearCachedToken().',
    'Drive Folder Upload: getDriveFolderInfo() verifies folder ID 1qJ5uROV0htLqe0DzacpyXRwExoj8NRbv with supportsAllDrives=true. uploadPdfToDriveFolder() constructs a FormData multipart body ("metadata" JSON part with parents: [folderId] + "file" PDF Blob) and POSTs to https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart.',
    'Gmail Dispatch: sendReportEmailViaGmail() builds an RFC 2822 multipart/mixed MIME message containing a text/plain summary body plus base64-encoded PDF attachment (76-char line folded), encodes the payload to URL-safe base64, and POSTs { raw } to https://gmail.googleapis.com/gmail/v1/users/me/messages/send.',
    'Mandatory User Confirmation: SendReportModal.tsx requires the user to review the target Drive folder ID, filename, recipient email, subject, and message body and explicitly click "Confirm & Send Report" before any Drive upload or Gmail API call occurs.',
  ]);

  // 8. Key Code Snippets
  addSectionTitle('8. Key Code Snippets & Explanations');
  addCodeBlock('Snippet A — Involuntary Speed Loss & Fuel Scaling (src/engine/physicsEngine.ts)', [
    'if (rawRequiredPowerKw > vessel.mcrPowerKw) {',
    '  totalPowerKw = vessel.mcrPowerKw;',
    '  involuntarySpeedKt = orderedSpeedKt * Math.pow(vessel.mcrPowerKw / rawRequiredPowerKw, 0.31);',
    '} else {',
    '  const addedRatio = (addedWavePowerKw + Math.max(0, addedWindPowerKw)) / Math.max(1000, calmPowerKw);',
    '  involuntarySpeedKt = orderedSpeedKt / Math.pow(1 + 0.52 * addedRatio, 0.33);',
    '}',
    'const effectiveSogKt = Math.max(3.5, involuntarySpeedKt + currentAssistKt);',
    'const calmFuelRateMtDay = baseFuelAtDesignKt * dispFactor * Math.pow(speedRatio, 3);',
    'const fuelRateMtDay = calmFuelRateMtDay * (totalPowerKw / calmPowerKw) * sfocMultiplier;',
  ]);
  addParagraph(
    'Explanation: When added wave, wind, and biofouling resistance pushes required shaft power past the engine MCR ceiling, power caps at MCR and speed drops by the 0.31 power law; below MCR, propeller slip still induces involuntary speed loss. Fuel rate scales from the editable calm baseline proportional to the total-to-calm power ratio and parabolic SFOC efficiency curve.'
  );

  addCodeBlock('Snippet B — In-Memory OAuth Token & Drive Multipart Upload (src/services/googleWorkspace.ts)', [
    'let cachedAccessToken: string | null = null; // Strictly in-memory; never persisted to storage',
    'export async function uploadPdfToDriveFolder({ pdfBlob, fileName, folderId, accessToken }) {',
    '  const form = new FormData();',
    '  form.append("metadata", new Blob([JSON.stringify({ name: fileName, mimeType: "application/pdf", parents: [folderId] })], { type: "application/json" }));',
    '  form.append("file", pdfBlob, fileName);',
    '  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink&supportsAllDrives=true", {',
    '    method: "POST",',
    '    headers: { Authorization: `Bearer ${accessToken}` },',
    '    body: form,',
    '  });',
    '  if (res.status === 401) { clearCachedToken(); throw new Error("Google session expired."); }',
    '  return res.json();',
    '}',
  ]);
  addParagraph(
    'Explanation: Obtains a fresh OAuth Bearer token via Firebase Auth popup and uploads the jsPDF Blob directly to the specified Drive folder without backend relays or stored credentials. On 401 expiration, the cached token is purged immediately.'
  );

  // 9. Known Limitations
  addSectionTitle('9. Known Limitations');
  addBulletList([
    'Simulated Weather & Presets: Wind, wave height, current, storm trajectories, and vessel default parameters (Speed, RPM, Fuel) are deterministic simulated data models rather than live ECMWF/NOAA GRIB feeds or onboard AIS/noon-report telemetry.',
    'Heuristic Routing Without Landmask/Bathymetry Collision: Optimized tracks deflect mid-ocean waypoints away from storm centers or accept user-dragged waypoints; the engine does not run an A* / Isochrone grid solver with coastline or draft depth grounding checks when creating arbitrary custom port pairs.',
    'Empirical 1-DOF Hydrodynamics: Seakeeping metrics (roll, pitch, slamming, green water, added resistance) use semi-empirical naval architecture formulas (Townsin/Kwon, Blendermann, Weiss) rather than 3D diffraction/radiation panel strip theory or CFD.',
    'In-Memory OAuth Session Volatility: Because OAuth tokens are never stored in browser storage for security, reloading the page clears cachedAccessToken and requires clicking Sign in with Google again before calling Drive or Gmail APIs.',
    'Browser Popup & Quota Dependencies: Firebase signInWithPopup requires popups to be permitted by the user browser, and Gmail/Drive operations depend on the authenticated Google account having write access to the target Drive folder.',
  ]);

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Pelagic Route Technical Specification · ${shipTypeLabel} · ${scenario.label} Scenario · Simulated Data Disclosure`,
      margin,
      288
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, 288, { align: 'right' });
  }

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `Pelagic-Route_Technical-Report_${slugifyToken(shipTypeLabel)}_${slugifyToken(scenario.label)}_${stamp}.pdf`;

  return { blob, bytes, fileName };
}
