import React, { useEffect, useState } from 'react';
import { Calculator, Save, Ship, Trash2, X } from 'lucide-react';
import { VesselClass, VesselProfile } from '../types/maritime';
import {
  VESSEL_CLASS_DEFAULTS,
  estimateHydrostaticsFromDimensions,
} from '../engine/maritimeData';

interface VesselCustomizerModalProps {
  isOpen: boolean;
  initialVessel: VesselProfile;
  onClose: () => void;
  onApplyToCurrent: (updated: VesselProfile) => void;
  onSaveAsNewCustom: (created: VesselProfile) => void;
  onDeleteCustom?: (vesselId: string) => void;
}

export const VesselCustomizerModal: React.FC<VesselCustomizerModalProps> = ({
  isOpen,
  initialVessel,
  onClose,
  onApplyToCurrent,
  onSaveAsNewCustom,
  onDeleteCustom,
}) => {
  const [draft, setDraft] = useState<VesselProfile>(initialVessel);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft({ ...initialVessel });
      setValidationError(null);
    }
  }, [isOpen, initialVessel]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateField = <K extends keyof VesselProfile>(key: K, value: VesselProfile[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setValidationError(null);
  };

  const handleNum = (key: keyof VesselProfile, raw: string, minVal = 0) => {
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) return;
    updateField(key, Math.max(minVal, parsed) as never);
  };

  const handleClassChange = (nextClass: VesselClass) => {
    const defaults = VESSEL_CLASS_DEFAULTS[nextClass];
    setDraft((prev) => ({
      ...prev,
      vesselClass: nextClass,
      blockCoeffCb: defaults.cb,
      sfocGPerKwh: defaults.sfoc,
      typicalRpm: defaults.typicalRpm,
      typicalFuelMtDay: defaults.typicalFuelMtDay,
      maxSafeRollDeg: defaults.maxSafeRoll,
      maxSafeAccelG: defaults.maxSafeAccel,
    }));
  };

  const handleAutoEstimate = () => {
    const est = estimateHydrostaticsFromDimensions({
      vesselClass: draft.vesselClass,
      loaM: draft.loaM,
      lppM: draft.lppM,
      beamM: draft.beamM,
      depthM: draft.depthM,
      designDraftM: draft.designDraftM,
      blockCoeffCb: draft.blockCoeffCb,
      designSpeedKt: draft.designSpeedKt,
    });
    setDraft((prev) => ({ ...prev, ...est }));
  };

  const validateDraft = (): VesselProfile | null => {
    if (!draft.name.trim()) {
      setValidationError('Enter a vessel name before saving.');
      return null;
    }
    if (draft.lppM > draft.loaM) {
      setValidationError('LPP cannot exceed LOA. Adjust Length Between Perpendiculars or LOA.');
      return null;
    }
    if (draft.designDraftM >= draft.depthM) {
      setValidationError('Design draft must be smaller than molded depth to maintain positive freeboard.');
      return null;
    }
    if (draft.minSpeedKt >= draft.maxSpeedKt) {
      setValidationError('Minimum speed must be lower than maximum speed.');
      return null;
    }
    const clampedDesign = Math.min(draft.maxSpeedKt, Math.max(draft.minSpeedKt, draft.designSpeedKt));
    return {
      ...draft,
      name: draft.name.trim(),
      designSpeedKt: clampedDesign,
    };
  };

  const handleApply = () => {
    const valid = validateDraft();
    if (!valid) return;
    onApplyToCurrent(valid);
    onClose();
  };

  const handleSaveNew = () => {
    const valid = validateDraft();
    if (!valid) return;
    const customProfile: VesselProfile = {
      ...valid,
      id: `custom-${Date.now()}`,
      name: valid.isCustom ? valid.name : `${valid.name} (Custom)`,
      isCustom: true,
    };
    onSaveAsNewCustom(customProfile);
    onClose();
  };

  const freeboardM = Math.max(0, draft.depthM - draft.designDraftM);
  const lbRatio = draft.beamM > 0 ? draft.lppM / draft.beamM : 0;
  const froudeNum =
    (draft.designSpeedKt * 0.514444) / Math.sqrt(9.81 * Math.max(10, draft.lppM));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vessel-customizer-title"
    >
      <div className="bg-[#0B111C] border border-slate-800 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#080D16]">
          <div className="flex items-center gap-2.5">
            <Ship className="w-4 h-4 text-cyan-400" />
            <h2 id="vessel-customizer-title" className="text-sm font-semibold text-slate-100">
              Customize Vessel Type & Naval Dimensions
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vessel customizer"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Naval Architecture Ratios Bar */}
        <div className="px-5 py-2.5 bg-[#070B12] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-4 text-slate-300">
            <span>LPP/LOA: {draft.loaM > 0 ? (draft.lppM / draft.loaM).toFixed(2) : '0.00'}</span>
            <span>L/B Ratio: {lbRatio.toFixed(2)}</span>
            <span>Freeboard: {freeboardM.toFixed(1)} m</span>
            <span>Froude Fn: {froudeNum.toFixed(3)}</span>
          </div>
          <button
            type="button"
            onClick={handleAutoEstimate}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-sans font-medium bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded border border-slate-700 transition-colors cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5" />
            Estimate Hydrostatics from Hull
          </button>
        </div>

        {/* Form Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Identity & Vessel Class */}
          <div>
            <h3 className="text-xs font-semibold text-slate-200 mb-3">
              01. Ship Type & Identification
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Vessel Name</label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Vessel Type / Class</label>
                <select
                  value={draft.vesselClass}
                  onChange={(e) => handleClassChange(e.target.value as VesselClass)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                >
                  {(Object.keys(VESSEL_CLASS_DEFAULTS) as VesselClass[]).map((cls) => (
                    <option key={cls} value={cls}>
                      {VESSEL_CLASS_DEFAULTS[cls].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">IMO / Hull ID</label>
                <input
                  type="text"
                  value={draft.imo}
                  onChange={(e) => updateField('imo', e.target.value)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Principal Hull Dimensions */}
          <div className="pt-4 border-t border-slate-800/80">
            <h3 className="text-xs font-semibold text-slate-200 mb-3">
              02. Principal Hull Dimensions (LOA, LPP, Beam, Depth, Draft)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">LOA — Length Overall (m)</label>
                <input
                  type="number"
                  min={50}
                  max={450}
                  step={1}
                  value={draft.loaM}
                  onChange={(e) => handleNum('loaM', e.target.value, 40)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">LPP — Between Perp. (m)</label>
                <input
                  type="number"
                  min={45}
                  max={440}
                  step={1}
                  value={draft.lppM}
                  onChange={(e) => handleNum('lppM', e.target.value, 35)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Beam / Breadth (m)</label>
                <input
                  type="number"
                  min={10}
                  max={75}
                  step={0.5}
                  value={draft.beamM}
                  onChange={(e) => handleNum('beamM', e.target.value, 8)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Molded Depth (m)</label>
                <input
                  type="number"
                  min={6}
                  max={40}
                  step={0.5}
                  value={draft.depthM}
                  onChange={(e) => handleNum('depthM', e.target.value, 5)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Design Draft (m)</label>
                <input
                  type="number"
                  min={3}
                  max={30}
                  step={0.2}
                  value={draft.designDraftM}
                  onChange={(e) => handleNum('designDraftM', e.target.value, 2)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Block Coefficient (Cb)</label>
                <input
                  type="number"
                  min={0.5}
                  max={0.9}
                  step={0.01}
                  value={draft.blockCoeffCb}
                  onChange={(e) => handleNum('blockCoeffCb', e.target.value, 0.5)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Propulsion, Capacity & Stability */}
          <div className="pt-4 border-t border-slate-800/80">
            <h3 className="text-xs font-semibold text-slate-200 mb-3">
              03. Propulsion, Displacement & Stability
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Deadweight DWT (MT)</label>
                <input
                  type="number"
                  min={2000}
                  max={450000}
                  step={1000}
                  value={draft.dwtMt}
                  onChange={(e) => handleNum('dwtMt', e.target.value, 1000)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Displacement (MT)</label>
                <input
                  type="number"
                  min={3000}
                  max={520000}
                  step={1000}
                  value={draft.displacementMt}
                  onChange={(e) => handleNum('displacementMt', e.target.value, 1500)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">MCR Power (kW)</label>
                <input
                  type="number"
                  min={1500}
                  max={90000}
                  step={500}
                  value={draft.mcrPowerKw}
                  onChange={(e) => handleNum('mcrPowerKw', e.target.value, 1000)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Design Speed (kt)</label>
                <input
                  type="number"
                  min={8}
                  max={28}
                  step={0.5}
                  value={draft.designSpeedKt}
                  onChange={(e) => handleNum('designSpeedKt', e.target.value, 6)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Metacentric Height GM (m)</label>
                <input
                  type="number"
                  min={0.5}
                  max={10}
                  step={0.1}
                  value={draft.gmM}
                  onChange={(e) => handleNum('gmM', e.target.value, 0.4)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Roll Period Tφ (s)</label>
                <input
                  type="number"
                  min={6}
                  max={34}
                  step={0.2}
                  value={draft.naturalRollPeriodS}
                  onChange={(e) => handleNum('naturalRollPeriodS', e.target.value, 5)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Service RPM (Simulated)</label>
                <input
                  type="number"
                  min={40}
                  max={1800}
                  step={2}
                  value={draft.typicalRpm}
                  onChange={(e) => handleNum('typicalRpm', e.target.value, 30)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Calm Fuel (MT/day, Sim.)</label>
                <input
                  type="number"
                  min={2}
                  max={350}
                  step={0.5}
                  value={draft.typicalFuelMtDay}
                  onChange={(e) => handleNum('typicalFuelMtDay', e.target.value, 1)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {/* Windage & Operating Limits */}
          <div className="pt-4 border-t border-slate-800/80">
            <h3 className="text-xs font-semibold text-slate-200 mb-3">
              04. Windage Area & Seakeeping Limits
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Front Windage (m²)</label>
                <input
                  type="number"
                  min={100}
                  max={4000}
                  step={20}
                  value={draft.windageFrontM2}
                  onChange={(e) => handleNum('windageFrontM2', e.target.value, 100)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Side Windage (m²)</label>
                <input
                  type="number"
                  min={400}
                  max={16000}
                  step={50}
                  value={draft.windageSideM2}
                  onChange={(e) => handleNum('windageSideM2', e.target.value, 300)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Max Safe Roll (°)</label>
                <input
                  type="number"
                  min={6}
                  max={30}
                  step={0.5}
                  value={draft.maxSafeRollDeg}
                  onChange={(e) => handleNum('maxSafeRollDeg', e.target.value, 5)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">SFOC (g/kWh)</label>
                <input
                  type="number"
                  min={130}
                  max={220}
                  step={2}
                  value={draft.sfocGPerKwh}
                  onChange={(e) => handleNum('sfocGPerKwh', e.target.value, 120)}
                  className="w-full bg-[#070B12] border border-slate-800 rounded px-2.5 py-2 font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
          </div>

          {validationError && (
            <div className="p-2.5 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs">
              {validationError}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#080D16] flex flex-wrap items-center justify-between gap-3">
          <div>
            {draft.isCustom && onDeleteCustom && (
              <button
                type="button"
                onClick={() => {
                  onDeleteCustom(draft.id);
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10 border border-rose-500/30 rounded transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Custom Ship
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-800/70 hover:bg-slate-800 rounded border border-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveNew}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-cyan-300 bg-[#070B12] hover:bg-slate-800 border border-cyan-500/40 rounded transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save as New Custom Ship
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-500 hover:bg-cyan-400 rounded transition-colors cursor-pointer"
            >
              Apply to Simulation
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
