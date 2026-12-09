import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, MapPin, Plus, RotateCcw, Route, Trash2, X } from 'lucide-react';
import { CorridorPreset } from '../types/maritime';
import { PORT_DIRECTORY } from '../engine/maritimeData';
import { bearingDeg, haversineNm, routeLengthNm } from '../engine/physicsEngine';

interface RouteEditorModalProps {
  isOpen: boolean;
  corridor: CorridorPreset;
  currentWaypoints: [number, number][];
  onClose: () => void;
  onSelectPorts: (originCode: string, destCode: string) => void;
  onApplyWaypoints: (waypoints: [number, number][]) => void;
  onResetToAuto: () => void;
}

export const RouteEditorModal: React.FC<RouteEditorModalProps> = ({
  isOpen,
  corridor,
  currentWaypoints,
  onClose,
  onSelectPorts,
  onApplyWaypoints,
  onResetToAuto,
}) => {
  const [originCode, setOriginCode] = useState<string>(corridor.originCode);
  const [destCode, setDestCode] = useState<string>(corridor.destCode);
  const [waypoints, setWaypoints] = useState<[number, number][]>(currentWaypoints);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setOriginCode(corridor.originCode);
      setDestCode(corridor.destCode);
      setWaypoints(currentWaypoints.map((pt) => [pt[0], pt[1]]));
      setError(null);
    }
  }, [isOpen, corridor, currentWaypoints]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const portsChanged =
    originCode !== corridor.originCode || destCode !== corridor.destCode;

  const handleSwapPorts = () => {
    setOriginCode(destCode);
    setDestCode(originCode);
    setError(null);
  };

  const handleUpdateCoord = (idx: number, coordIdx: 0 | 1, raw: string) => {
    const val = parseFloat(raw);
    if (Number.isNaN(val)) return;
    const clamped =
      coordIdx === 0
        ? Math.max(-180, Math.min(180, val))
        : Math.max(-75, Math.min(78, val));
    setWaypoints((prev) =>
      prev.map((pt, i) =>
        i === idx
          ? (coordIdx === 0 ? [clamped, pt[1]] : [pt[0], clamped])
          : pt
      )
    );
  };

  const handleInsertAfter = (idx: number) => {
    if (idx >= waypoints.length - 1) return;
    const a = waypoints[idx];
    const b = waypoints[idx + 1];
    let dLon = b[0] - a[0];
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    let midLon = a[0] + dLon * 0.5;
    if (midLon > 180) midLon -= 360;
    if (midLon < -180) midLon += 360;
    const midLat = (a[1] + b[1]) * 0.5;
    const next = [...waypoints];
    next.splice(idx + 1, 0, [Number(midLon.toFixed(2)), Number(midLat.toFixed(2))]);
    setWaypoints(next);
  };

  const handleDeleteWaypoint = (idx: number) => {
    if (waypoints.length <= 2) return;
    setWaypoints((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleReverseWaypoints = () => {
    setOriginCode(destCode);
    setDestCode(originCode);
    setWaypoints((prev) => [...prev].reverse());
  };

  const handleApply = () => {
    if (originCode === destCode) {
      setError('Origin and Destination ports must be different.');
      return;
    }
    if (portsChanged) {
      onSelectPorts(originCode, destCode);
      onClose();
      return;
    }
    onApplyWaypoints(waypoints);
    onClose();
  };

  const totalDistNm = Math.round(routeLengthNm(waypoints));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="route-editor-title"
    >
      <div className="bg-[#0B111C] border border-slate-800 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#080D16]">
          <div className="flex items-center gap-2.5">
            <Route className="w-4 h-4 text-cyan-400" />
            <h2 id="route-editor-title" className="text-sm font-semibold text-slate-100">
              Route Ports & Waypoint Editor
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close route editor"
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Port Pair Selection */}
        <div className="p-5 border-b border-slate-800/80 bg-[#070B12] space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-200 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              01. Departure & Arrival Ports
            </h3>
            <span className="font-mono tabular-nums text-slate-400">
              {waypoints.length} Waypoints · {totalDistNm.toLocaleString()} NM
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
            <div className="flex-1">
              <label className="block text-slate-400 mb-1">Origin Port</label>
              <select
                value={originCode}
                onChange={(e) => {
                  setOriginCode(e.target.value);
                  setError(null);
                }}
                className="w-full bg-[#0B111C] border border-slate-800 rounded px-2.5 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {PORT_DIRECTORY.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code}) · {p.region}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleSwapPorts}
              title="Swap Origin and Destination"
              className="p-2 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded text-slate-200 self-center sm:self-end cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
            </button>

            <div className="flex-1">
              <label className="block text-slate-400 mb-1">Destination Port</label>
              <select
                value={destCode}
                onChange={(e) => {
                  setDestCode(e.target.value);
                  setError(null);
                }}
                className="w-full bg-[#0B111C] border border-slate-800 rounded px-2.5 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {PORT_DIRECTORY.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code}) · {p.region}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {portsChanged && (
            <div className="text-[11px] text-cyan-300">
              Applying a new port pair generates fresh great-circle and weather-optimized ocean tracks between {originCode} and {destCode}.
            </div>
          )}
        </div>

        {/* Waypoint Coordinates Table */}
        <div className="p-5 overflow-y-auto flex-1 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-200">
              02. Route Waypoints (Lat / Lon)
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReverseWaypoints}
                className="px-2.5 py-1 text-[11px] bg-slate-800/80 hover:bg-slate-800 text-slate-200 rounded border border-slate-700 transition-colors cursor-pointer"
              >
                Reverse Track
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetToAuto();
                  onClose();
                }}
                className="flex items-center gap-1 px-2.5 py-1 text-[11px] bg-slate-800/80 hover:bg-slate-800 text-amber-300 rounded border border-slate-700 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Auto-Optimized
              </button>
            </div>
          </div>

          <div className="border border-slate-800 rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#080D16] border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2 px-3">Leg / WP</th>
                  <th className="py-2 px-3">Latitude (°)</th>
                  <th className="py-2 px-3">Longitude (°)</th>
                  <th className="py-2 px-3 text-right">Leg Dist</th>
                  <th className="py-2 px-3 text-right">Course</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {waypoints.map((wp, idx) => {
                  const next = waypoints[idx + 1];
                  const legDist = next
                    ? Math.round(haversineNm(wp[0], wp[1], next[0], next[1]))
                    : null;
                  const legHdg = next
                    ? Math.round(bearingDeg(wp[0], wp[1], next[0], next[1]))
                    : null;

                  return (
                    <tr key={idx} className="hover:bg-slate-800/25">
                      <td className="py-2 px-3 font-sans text-slate-200 whitespace-nowrap">
                        {idx === 0
                          ? `WP0 · ${corridor.originCode}`
                          : idx === waypoints.length - 1
                            ? `WP${idx} · ${corridor.destCode}`
                            : `WP${idx}`}
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          min={-75}
                          max={78}
                          step={0.1}
                          value={wp[1]}
                          onChange={(e) => handleUpdateCoord(idx, 1, e.target.value)}
                          disabled={portsChanged}
                          className="w-24 bg-[#070B12] border border-slate-800 rounded px-2 py-1 text-slate-100 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
                        />
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          min={-180}
                          max={180}
                          step={0.1}
                          value={wp[0]}
                          onChange={(e) => handleUpdateCoord(idx, 0, e.target.value)}
                          disabled={portsChanged}
                          className="w-24 bg-[#070B12] border border-slate-800 rounded px-2 py-1 text-slate-100 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
                        />
                      </td>
                      <td className="py-2 px-3 text-right text-slate-300">
                        {legDist !== null ? `${legDist} NM` : 'Arrival'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-400">
                        {legHdg !== null ? `${String(legHdg).padStart(3, '0')}°` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {idx < waypoints.length - 1 && (
                            <button
                              type="button"
                              disabled={portsChanged}
                              title="Insert waypoint after this point"
                              onClick={() => handleInsertAfter(idx)}
                              className="p-1 text-cyan-400 hover:bg-slate-800 rounded disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {waypoints.length > 2 && (
                            <button
                              type="button"
                              disabled={portsChanged}
                              title="Delete waypoint"
                              onClick={() => handleDeleteWaypoint(idx)}
                              className="p-1 text-rose-400 hover:bg-slate-800 rounded disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {error && (
            <div className="p-2.5 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 text-xs">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-[#080D16] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-800/70 hover:bg-slate-800 rounded border border-slate-700 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-500 hover:bg-cyan-400 rounded transition-colors cursor-pointer"
          >
            {portsChanged ? `Build Route ${originCode} → ${destCode}` : 'Apply Waypoints'}
          </button>
        </div>
      </div>
    </div>
  );
};
