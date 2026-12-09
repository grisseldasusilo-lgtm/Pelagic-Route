import React, { useEffect, useMemo, useRef, useState } from 'react';
import { geoGraticule10, geoMercator, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-110m.json';
import { Compass, Layers, Minus, Plus, RotateCcw, Route } from 'lucide-react';
import { CorridorPreset, VoyageComparison, WeatherCondition } from '../types/maritime';
import { ECA_ZONES } from '../engine/maritimeData';
import {
  evaluateWeatherAt,
  getSnapshotAtHour,
  getStormPositionAtHour,
  insertWaypointSmartly,
} from '../engine/physicsEngine';

interface NauticalChartProps {
  corridor: CorridorPreset;
  comparison: VoyageComparison;
  currentHour: number;
  stormIntensityMultiplier: number;
  stormLatOffsetDeg: number;
  activeRouteHighlight: 'optimized' | 'greatCircle' | 'conservative';
  onSelectRouteHighlight: (id: 'optimized' | 'greatCircle' | 'conservative') => void;
  isEditRouteMode: boolean;
  onToggleEditRouteMode: () => void;
  hasCustomWaypoints: boolean;
  onUpdateOptimizedWaypoints: (waypoints: [number, number][]) => void;
  onResetCustomWaypoints: () => void;
}

interface ChartLayers {
  waveField: boolean;
  windParticles: boolean;
  storms: boolean;
  ecaZones: boolean;
  currents: boolean;
}

interface WindParticle {
  x: number;
  y: number;
  age: number;
  maxAge: number;
}

function waveColorRgba(hsM: number): [number, number, number, number] {
  if (hsM < 1.5) return [14, 116, 144, 24];
  if (hsM < 3.0) return [6, 182, 212, 48];
  if (hsM < 4.5) return [245, 158, 11, 78];
  if (hsM < 6.5) return [249, 115, 22, 112];
  if (hsM < 8.5) return [244, 63, 94, 145];
  return [225, 29, 72, 175];
}

export const NauticalChart: React.FC<NauticalChartProps> = ({
  corridor,
  comparison,
  currentHour,
  stormIntensityMultiplier,
  stormLatOffsetDeg,
  activeRouteHighlight,
  onSelectRouteHighlight,
  isEditRouteMode,
  onToggleEditRouteMode,
  hasCustomWaypoints,
  onUpdateOptimizedWaypoints,
  onResetCustomWaypoints,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const weatherCanvasRef = useRef<HTMLCanvasElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);

  const [dimensions, setDimensions] = useState({ width: 960, height: 520 });
  const [zoomFactor, setZoomFactor] = useState(1);
  const [panOffset, setPanOffset] = useState<[number, number]>([0, 0]);
  const [isDragging, setIsDragging] = useState(false);
  const [draggingWaypointIdx, setDraggingWaypointIdx] = useState<number | null>(null);
  const [hoveredWaypointIdx, setHoveredWaypointIdx] = useState<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const didDragRef = useRef(false);

  const [layers, setLayers] = useState<ChartLayers>({
    waveField: true,
    windParticles: true,
    storms: true,
    ecaZones: true,
    currents: true,
  });

  const [hoverProbe, setHoverProbe] = useState<{
    lon: number;
    lat: number;
    weather: WeatherCondition;
  } | null>(null);

  // Reset pan/zoom when corridor changes
  useEffect(() => {
    setZoomFactor(1);
    setPanOffset([0, 0]);
  }, [corridor.id]);

  // Measure responsive container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(360, Math.floor(entry.contentRect.width));
        const h = Math.max(340, Math.floor(entry.contentRect.height));
        setDimensions({ width: w, height: h });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Build TopoJSON GeoJSON land features once
  const countriesGeo = useMemo(() => {
    const topo = countriesAtlas as unknown as Parameters<typeof feature>[0] & {
      objects: { countries: Parameters<typeof feature>[1] };
    };
    return feature(topo, topo.objects.countries);
  }, []);

  const graticuleGeo = useMemo(() => geoGraticule10(), []);

  // Projection centered cleanly on active maritime basin (handles Pacific antimeridian!)
  const projection = useMemo(() => {
    const [centerLon, centerLat] = corridor.mapCenter;
    const baseScale = (dimensions.width / 960) * corridor.mapScale * zoomFactor;
    return geoMercator()
      .rotate([-centerLon, 0])
      .center([0, centerLat])
      .scale(baseScale)
      .translate([dimensions.width / 2 + panOffset[0], dimensions.height / 2 + panOffset[1]]);
  }, [corridor, dimensions, zoomFactor, panOffset]);

  const pathGenerator = useMemo(() => geoPath().projection(projection), [projection]);

  // Helper to convert waypoint array to SVG path while handling continuous longitude unwrap relative to mapCenter
  const buildRouteSvgPath = (waypoints: [number, number][]): string => {
    const geoLine = {
      type: 'LineString' as const,
      coordinates: waypoints,
    };
    return pathGenerator(geoLine) || '';
  };

  // Render Wave Height (Hs) Canvas Heatmap
  useEffect(() => {
    const canvas = weatherCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = dimensions;
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);

    if (!layers.waveField) return;

    const step = 16;
    const cols = Math.ceil(width / step);
    const rows = Math.ceil(height / step);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = c * step + step * 0.5;
        const py = r * step + step * 0.5;
        const coords = projection.invert?.([px, py]);
        if (!coords) continue;
        const [lon, lat] = coords;
        if (lat > 80 || lat < -75) continue;

        const w = evaluateWeatherAt(
          lon,
          lat,
          currentHour,
          corridor,
          stormIntensityMultiplier,
          stormLatOffsetDeg
        );
        const [cr, cg, cb, ca] = waveColorRgba(w.waveHeightM);
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${ca / 255})`;
        ctx.fillRect(c * step, r * step, step + 1, step + 1);
      }
    }
  }, [
    dimensions,
    projection,
    layers.waveField,
    currentHour,
    corridor,
    stormIntensityMultiplier,
    stormLatOffsetDeg,
  ]);

  // Animated Wind Particle Streamlines
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = dimensions;
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);

    if (!layers.windParticles) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particleCount = reducedMotion ? 110 : 210;
    const particles: WindParticle[] = Array.from({ length: particleCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      age: Math.random() * 60,
      maxAge: 45 + Math.random() * 45,
    }));

    let animId = 0;
    const renderFrame = () => {
      // Fade trail gently
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';

      ctx.lineWidth = 1.15;

      for (const p of particles) {
        p.age += 1;
        if (p.age > p.maxAge || p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
          p.x = Math.random() * width;
          p.y = Math.random() * height;
          p.age = 0;
          continue;
        }

        const coords = projection.invert?.([p.x, p.y]);
        if (!coords) continue;
        const [lon, lat] = coords;
        if (lat > 78 || lat < -72) continue;

        const w = evaluateWeatherAt(
          lon,
          lat,
          currentHour,
          corridor,
          stormIntensityMultiplier,
          stormLatOffsetDeg
        );

        // Wind vector blows TOWARD windDirDeg + 180
        const flowRad = ((w.windDirDeg + 180) * Math.PI) / 180;
        const speedPx = Math.min(4.8, 0.7 + w.windSpeedKt * 0.065);
        const nx = p.x + Math.sin(flowRad) * speedPx;
        const ny = p.y - Math.cos(flowRad) * speedPx;

        const alpha = Math.sin((p.age / p.maxAge) * Math.PI) * 0.65;
        ctx.strokeStyle =
          w.windSpeedKt > 42
            ? `rgba(251, 113, 133, ${alpha})`
            : w.windSpeedKt > 28
              ? `rgba(251, 191, 36, ${alpha})`
              : `rgba(148, 226, 245, ${alpha})`;

        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        p.x = nx;
        p.y = ny;
      }

      if (!reducedMotion) {
        animId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [
    dimensions,
    projection,
    layers.windParticles,
    currentHour,
    corridor,
    stormIntensityMultiplier,
    stormLatOffsetDeg,
  ]);

  const optSnap = useMemo(
    () => getSnapshotAtHour(comparison.optimized, currentHour),
    [comparison.optimized, currentHour]
  );
  const gcSnap = useMemo(
    () => getSnapshotAtHour(comparison.greatCircle, currentHour),
    [comparison.greatCircle, currentHour]
  );
  const consSnap = useMemo(
    () => getSnapshotAtHour(comparison.conservative, currentHour),
    [comparison.conservative, currentHour]
  );

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (draggingWaypointIdx !== null) {
      didDragRef.current = true;
      const coords = projection.invert?.([x, y]);
      if (coords) {
        const clampedLon = Number(Math.max(-180, Math.min(180, coords[0])).toFixed(2));
        const clampedLat = Number(Math.max(-75, Math.min(78, coords[1])).toFixed(2));
        const next = comparison.optimized.waypoints.map((pt, i) =>
          i === draggingWaypointIdx ? ([clampedLon, clampedLat] as [number, number]) : pt
        );
        onUpdateOptimizedWaypoints(next);
      }
      return;
    }

    if (isDragging && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        didDragRef.current = true;
      }
      setPanOffset([dragStartRef.current.panX + dx, dragStartRef.current.panY + dy]);
      return;
    }

    const coords = projection.invert?.([x, y]);
    if (coords && coords[1] <= 82 && coords[1] >= -78) {
      const [lon, lat] = coords;
      const weather = evaluateWeatherAt(
        lon,
        lat,
        currentHour,
        corridor,
        stormIntensityMultiplier,
        stormLatOffsetDeg
      );
      setHoverProbe({ lon, lat, weather });
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    didDragRef.current = false;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: panOffset[0],
      panY: panOffset[1],
    };
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingWaypointIdx !== null) {
      setDraggingWaypointIdx(null);
      setIsDragging(false);
      dragStartRef.current = null;
      return;
    }

    const wasClick = isDragging && !didDragRef.current && e.button === 0;
    setIsDragging(false);
    dragStartRef.current = null;

    if (wasClick && isEditRouteMode && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const coords = projection.invert?.([x, y]);
      if (coords && coords[1] <= 78 && coords[1] >= -75) {
        const next = insertWaypointSmartly(comparison.optimized.waypoints, [coords[0], coords[1]]);
        onUpdateOptimizedWaypoints(next);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.12 : 0.89;
    setZoomFactor((z) => Math.max(0.65, Math.min(4.0, Number((z * delta).toFixed(2)))));
  };

  const optWaypoints = comparison.optimized.waypoints;
  const originCoord = optWaypoints[0] ?? corridor.origin;
  const destCoord = optWaypoints[optWaypoints.length - 1] ?? corridor.dest;
  const originPt = projection(originCoord);
  const destPt = projection(destCoord);
  const optPt = projection([optSnap.lon, optSnap.lat]);
  const gcPt = projection([gcSnap.lon, gcSnap.lat]);
  const consPt = projection([consSnap.lon, consSnap.lat]);

  const formatCoord = (val: number, posChar: string, negChar: string) => {
    const dir = val >= 0 ? posChar : negChar;
    return `${Math.abs(val).toFixed(2)}°${dir}`;
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        setDraggingWaypointIdx(null);
        setIsDragging(false);
        dragStartRef.current = null;
        setHoverProbe(null);
      }}
      onWheel={handleWheel}
      className={`relative w-full h-full min-h-[420px] bg-[#060A11] overflow-hidden select-none ${
        draggingWaypointIdx !== null || isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
      }`}
    >
      {/* Layer 1: Wave Height Heatmap Canvas */}
      <canvas
        ref={weatherCanvasRef}
        className="absolute inset-0 pointer-events-none"
      />

      {/* Layer 2: Animated Wind Particles Canvas */}
      <canvas
        ref={particleCanvasRef}
        className="absolute inset-0 pointer-events-none"
      />

      {/* Layer 3: Vector Coastlines, ECA Zones, Storms & Routes */}
      <svg
        width={dimensions.width}
        height={dimensions.height}
        className="absolute inset-0 pointer-events-none"
      >
        {/* Graticule */}
        <path
          d={pathGenerator(graticuleGeo) || ''}
          fill="none"
          stroke="#152033"
          strokeWidth={0.6}
          strokeDasharray="2 3"
        />

        {/* ECA Zones */}
        {layers.ecaZones &&
          ECA_ZONES.map((zone) => {
            const polyGeo = {
              type: 'Polygon' as const,
              coordinates: [zone.polygon],
            };
            return (
              <path
                key={zone.id}
                d={pathGenerator(polyGeo) || ''}
                fill="rgba(16, 185, 129, 0.06)"
                stroke="rgba(16, 185, 129, 0.45)"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
            );
          })}

        {/* Landmasses */}
        <path
          d={pathGenerator(countriesGeo as never) || ''}
          fill="#0F172A"
          stroke="#263852"
          strokeWidth={0.85}
        />

        {/* Ocean Currents */}
        {layers.currents &&
          corridor.currents.map((curr) => {
            const lineGeo = {
              type: 'LineString' as const,
              coordinates: curr.points,
            };
            const midPt = projection(curr.points[Math.floor(curr.points.length / 2)]);
            return (
              <g key={curr.id}>
                <path
                  d={pathGenerator(lineGeo) || ''}
                  fill="none"
                  stroke="#38BDF8"
                  strokeOpacity={0.45}
                  strokeWidth={2.5}
                  strokeDasharray="8 6"
                />
                {midPt && (
                  <text
                    x={midPt[0]}
                    y={midPt[1] - 8}
                    fill="#7DD3FC"
                    fontSize={10}
                    fontFamily="JetBrains Mono, monospace"
                    textAnchor="middle"
                  >
                    {curr.name} (+{curr.speedKt} kt)
                  </text>
                )}
              </g>
            );
          })}

        {/* Storm Systems */}
        {layers.storms &&
          corridor.storms.map((storm) => {
            const pos = getStormPositionAtHour(storm, currentHour, stormLatOffsetDeg);
            const screenPt = projection([pos.lon, pos.lat]);
            const trackLine = pathGenerator({
              type: 'LineString',
              coordinates: [
                [storm.startLon, storm.startLat + stormLatOffsetDeg],
                [storm.endLon, storm.endLat + stormLatOffsetDeg],
              ],
            });
            if (!screenPt) return null;

            // Approximate radius in px using a latitude offset
            const edgePt = projection([pos.lon, pos.lat + storm.radiusNm / 60]);
            const radiusPx = edgePt ? Math.max(18, Math.abs(screenPt[1] - edgePt[1])) : 45;
            const livePressure = Math.round(
              1014 - (1014 - storm.pressureHpa) * pos.intensityFactor * stormIntensityMultiplier
            );

            return (
              <g key={storm.id}>
                {trackLine && (
                  <path
                    d={trackLine}
                    fill="none"
                    stroke="#F43F5E"
                    strokeOpacity={0.45}
                    strokeWidth={1.2}
                    strokeDasharray="3 4"
                  />
                )}
                <circle
                  cx={screenPt[0]}
                  cy={screenPt[1]}
                  r={radiusPx}
                  fill="rgba(244, 63, 94, 0.08)"
                  stroke="rgba(244, 63, 94, 0.48)"
                  strokeWidth={1}
                  strokeDasharray="5 3"
                />
                <circle
                  cx={screenPt[0]}
                  cy={screenPt[1]}
                  r={radiusPx * 0.45}
                  fill="rgba(244, 63, 94, 0.14)"
                  stroke="rgba(251, 113, 133, 0.72)"
                  strokeWidth={1}
                />
                <text
                  x={screenPt[0]}
                  y={screenPt[1] + 4}
                  fill="#FDA4AF"
                  fontSize={11}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                  textAnchor="middle"
                >
                  L {livePressure}
                </text>
              </g>
            );
          })}

        {/* Conservative Route */}
        <path
          d={buildRouteSvgPath(comparison.conservative.waypoints)}
          fill="none"
          stroke="#94A3B8"
          strokeWidth={activeRouteHighlight === 'conservative' ? 2.4 : 1.3}
          strokeOpacity={activeRouteHighlight === 'conservative' ? 0.95 : 0.45}
          strokeDasharray="3 5"
        />

        {/* Great Circle Baseline Route */}
        <path
          d={buildRouteSvgPath(comparison.greatCircle.waypoints)}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={activeRouteHighlight === 'greatCircle' ? 2.6 : 1.7}
          strokeOpacity={activeRouteHighlight === 'greatCircle' ? 1 : 0.75}
          strokeDasharray="7 5"
        />

        {/* Weather-Optimized Route */}
        <path
          d={buildRouteSvgPath(comparison.optimized.waypoints)}
          fill="none"
          stroke="#06B6D4"
          strokeWidth={activeRouteHighlight === 'optimized' ? 3.0 : 2.0}
          strokeOpacity={activeRouteHighlight === 'optimized' ? 1 : 0.85}
        />

        {/* Interactive Waypoint nodes along Optimized Route */}
        {optWaypoints.slice(1, -1).map((wp, idx) => {
          const actualIdx = idx + 1;
          const pt = projection(wp);
          if (!pt) return null;
          const isHot = hoveredWaypointIdx === actualIdx || draggingWaypointIdx === actualIdx;
          return (
            <g key={`opt-wp-${actualIdx}`} className="pointer-events-auto">
              {/* Larger invisible hit target for easy dragging */}
              <circle
                cx={pt[0]}
                cy={pt[1]}
                r={isEditRouteMode ? 11 : 8}
                fill="transparent"
                className="cursor-grab active:cursor-grabbing"
                onMouseEnter={() => setHoveredWaypointIdx(actualIdx)}
                onMouseLeave={() => setHoveredWaypointIdx(null)}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  didDragRef.current = false;
                  setDraggingWaypointIdx(actualIdx);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (optWaypoints.length > 2) {
                    const next = optWaypoints.filter((_, i) => i !== actualIdx);
                    onUpdateOptimizedWaypoints(next);
                  }
                }}
              />
              <circle
                cx={pt[0]}
                cy={pt[1]}
                r={isHot || isEditRouteMode ? 4.8 : 3.2}
                fill={isHot ? '#06B6D4' : '#070B12'}
                stroke="#06B6D4"
                strokeWidth={1.8}
                className="pointer-events-none"
              />
              {isEditRouteMode && (
                <text
                  x={pt[0]}
                  y={pt[1] - 8}
                  fill="#67E8F9"
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  textAnchor="middle"
                  className="pointer-events-none"
                >
                  W{actualIdx}
                </text>
              )}
            </g>
          );
        })}

        {/* Origin & Destination Port Markers */}
        {originPt && (
          <g
            transform={`translate(${originPt[0]}, ${originPt[1]})`}
            className={isEditRouteMode ? 'pointer-events-auto cursor-grab' : 'pointer-events-none'}
            onMouseDown={(e) => {
              if (!isEditRouteMode || e.button !== 0) return;
              e.stopPropagation();
              setDraggingWaypointIdx(0);
            }}
          >
            <circle r={isEditRouteMode ? 6.5 : 5} fill="#0F172A" stroke="#E2E8F0" strokeWidth={2} />
            <text
              x={9}
              y={4}
              fill="#F8FAFC"
              fontSize={11}
              fontWeight={600}
              fontFamily="JetBrains Mono, monospace"
            >
              {corridor.originCode}
            </text>
          </g>
        )}
        {destPt && (
          <g
            transform={`translate(${destPt[0]}, ${destPt[1]})`}
            className={isEditRouteMode ? 'pointer-events-auto cursor-grab' : 'pointer-events-none'}
            onMouseDown={(e) => {
              if (!isEditRouteMode || e.button !== 0) return;
              e.stopPropagation();
              setDraggingWaypointIdx(optWaypoints.length - 1);
            }}
          >
            <circle r={isEditRouteMode ? 6.5 : 5} fill="#0F172A" stroke="#E2E8F0" strokeWidth={2} />
            <text
              x={9}
              y={4}
              fill="#F8FAFC"
              fontSize={11}
              fontWeight={600}
              fontFamily="JetBrains Mono, monospace"
            >
              {corridor.destCode}
            </text>
          </g>
        )}

        {/* Conservative Vessel Marker */}
        {consPt && (
          <g
            transform={`translate(${consPt[0]}, ${consPt[1]}) rotate(${consSnap.headingDeg})`}
            opacity={0.75}
          >
            <polygon points="0,-6 4,5 0,3 -4,5" fill="#94A3B8" stroke="#070B12" strokeWidth={1} />
          </g>
        )}

        {/* Great Circle Vessel Marker */}
        {gcPt && (
          <g transform={`translate(${gcPt[0]}, ${gcPt[1]}) rotate(${gcSnap.headingDeg})`}>
            <polygon points="0,-8 5,6 0,3.5 -5,6" fill="#F59E0B" stroke="#070B12" strokeWidth={1.2} />
          </g>
        )}

        {/* Weather-Optimized Vessel Marker */}
        {optPt && (
          <g transform={`translate(${optPt[0]}, ${optPt[1]}) rotate(${optSnap.headingDeg})`}>
            <circle r={12} fill="rgba(6, 182, 212, 0.16)" stroke="rgba(6, 182, 212, 0.55)" strokeWidth={1} />
            <polygon points="0,-9 5.5,7 0,4 -5.5,7" fill="#06B6D4" stroke="#070B12" strokeWidth={1.4} />
          </g>
        )}
      </svg>

      {/* Top-Left Layer Controls & Route Edit HUD */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onMouseUp={(e) => e.stopPropagation()}
        className="absolute top-3 left-3 flex flex-col items-start gap-2"
      >
        <div className="flex flex-wrap items-center gap-1.5 bg-[#0B111C]/90 border border-slate-800 rounded-md px-2 py-1.5 backdrop-blur-sm">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 pr-1.5 border-r border-slate-800 whitespace-nowrap">
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
            Layers
          </span>
          {(
            [
              ['waveField', 'Wave Hs'],
              ['windParticles', 'Wind Flow'],
              ['storms', 'Storms'],
              ['currents', 'Currents'],
              ['ecaZones', 'ECA Zones'],
            ] as [keyof ChartLayers, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layers[key]
                  ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="h-4 w-px bg-slate-800 mx-0.5" />
          <button
            type="button"
            onClick={onToggleEditRouteMode}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isEditRouteMode
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'bg-slate-800/80 text-cyan-300 hover:bg-slate-800 border border-cyan-500/30'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            {isEditRouteMode ? 'Editing Route' : 'Edit Route'}
          </button>
        </div>

        {(isEditRouteMode || hasCustomWaypoints) && (
          <div className="flex flex-wrap items-center gap-3 bg-[#0B111C]/92 border border-cyan-500/40 rounded-md px-3 py-1.5 backdrop-blur-sm text-[11px]">
            <span className="text-slate-200">
              {isEditRouteMode
                ? 'Click ocean to add waypoint · Drag nodes to bend route · Right-click node to delete'
                : 'Custom chart waypoints active · Drag any waypoint node to adjust'}
            </span>
            {hasCustomWaypoints && (
              <button
                type="button"
                onClick={onResetCustomWaypoints}
                className="text-amber-300 hover:text-amber-200 font-medium underline underline-offset-2 cursor-pointer"
              >
                Reset Auto-Route
              </button>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Route Legend & Zoom Controls */}
      <div className="absolute top-3 right-3 flex items-center gap-2">
        <div className="hidden xl:flex items-center gap-1 bg-[#0B111C]/90 border border-slate-800 rounded-md px-2 py-1 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => onSelectRouteHighlight('optimized')}
            className={`flex items-center gap-1.5 px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap cursor-pointer ${
              activeRouteHighlight === 'optimized'
                ? 'bg-slate-800 text-cyan-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="w-3 h-0.5 bg-cyan-400 inline-block" />
            Optimized
          </button>
          <button
            type="button"
            onClick={() => onSelectRouteHighlight('greatCircle')}
            className={`flex items-center gap-1.5 px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap cursor-pointer ${
              activeRouteHighlight === 'greatCircle'
                ? 'bg-slate-800 text-amber-300 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-400 inline-block" />
            Great Circle
          </button>
          <button
            type="button"
            onClick={() => onSelectRouteHighlight('conservative')}
            className={`flex items-center gap-1.5 px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap cursor-pointer ${
              activeRouteHighlight === 'conservative'
                ? 'bg-slate-800 text-slate-200 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span className="w-3 h-0.5 border-t-2 border-dotted border-slate-400 inline-block" />
            Conservative
          </button>
        </div>

        <div className="flex items-center bg-[#0B111C]/90 border border-slate-800 rounded-md overflow-hidden backdrop-blur-sm">
          <button
            type="button"
            title="Zoom In"
            onClick={() => setZoomFactor((z) => Math.min(4.0, Number((z * 1.25).toFixed(2))))}
            className="p-2 text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Zoom Out"
            onClick={() => setZoomFactor((z) => Math.max(0.65, Number((z * 0.8).toFixed(2))))}
            className="p-2 text-slate-300 hover:bg-slate-800 border-x border-slate-800 transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Reset Chart View"
            onClick={() => {
              setZoomFactor(1);
              setPanOffset([0, 0]);
            }}
            className="p-2 text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-Left Cursor Probe HUD */}
      <div className="absolute bottom-3 left-3 bg-[#0B111C]/92 border border-slate-800 rounded-md px-3 py-2 backdrop-blur-sm pointer-events-none">
        {hoverProbe ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums">
            <span className="text-slate-200 font-semibold">
              {formatCoord(hoverProbe.lat, 'N', 'S')} {formatCoord(hoverProbe.lon, 'E', 'W')}
            </span>
            <span className="text-cyan-300">
              Hs {hoverProbe.weather.waveHeightM.toFixed(1)}m / {hoverProbe.weather.wavePeriodS.toFixed(0)}s
            </span>
            <span className="text-slate-300">
              Wind {hoverProbe.weather.windSpeedKt.toFixed(0)} kt (Bft {hoverProbe.weather.beaufortScale})
            </span>
            <span className="text-slate-400">{hoverProbe.weather.pressureHpa} hPa</span>
            {hoverProbe.weather.inEcaZone && (
              <span className="text-emerald-400 font-medium">ECA 0.1% S</span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
            <Compass className="w-3.5 h-3.5 text-slate-500" />
            <span>Move cursor over chart to probe weather field · Drag to pan · Scroll to zoom</span>
          </div>
        )}
      </div>

      {/* Bottom-Right Wave Height Scale Legend */}
      <div className="absolute bottom-3 right-3 hidden sm:flex items-center gap-2 bg-[#0B111C]/92 border border-slate-800 rounded-md px-3 py-1.5 backdrop-blur-sm pointer-events-none">
        <span className="text-[11px] text-slate-400 font-medium">Wave Hs</span>
        <div className="flex items-center gap-1 font-mono text-[10px] tabular-nums text-slate-300">
          <span className="w-3 h-2.5 rounded-xs bg-cyan-700/60 inline-block" />
          <span>1m</span>
          <span className="w-3 h-2.5 rounded-xs bg-cyan-500/70 inline-block ml-1" />
          <span>3m</span>
          <span className="w-3 h-2.5 rounded-xs bg-amber-500/80 inline-block ml-1" />
          <span>5m</span>
          <span className="w-3 h-2.5 rounded-xs bg-rose-500/90 inline-block ml-1" />
          <span>8m+</span>
        </div>
      </div>
    </div>
  );
};
