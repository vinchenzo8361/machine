import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { buildGraphData, NUCLEUS_ID } from '../graph/graphBuilder.js';
import { getNeighborhood } from '../graph/pathfinder.js';
import { computeNeuronLayout } from './neuronLayout.js';
import { useWorldStore } from '../store/useWorldStore.js';
import { LOCATION_KINDS, RELATIONSHIP_TYPES } from '../data/constants.js';

/**
 * Custom HTML5 Canvas 2D renderer for The Machine's evolving neural network.
 * Features:
 *   - Biological neuron aesthetic (central glowing nucleus, curved organic dendrites)
 *   - Animated electrical light pulses traveling along connections
 *   - Smooth zoom (cursor-centered) & drag-pan
 *   - Selection illumination: prominent focus, bright direct ties, muted 2-hop ties, dimmed background
 *   - Active pathfinder highlight for discovered indirect connections
 */
export default function NetworkCanvas() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const positionsRef = useRef(new Map());
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1.05 });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, camX: 0, camY: 0 });
  const hoverIdRef = useRef(null);
  const pulsesRef = useRef([]);

  const world = useWorldStore((s) => s.world);
  const graphVersion = useWorldStore((s) => s.graphVersion);
  const selectedId = useWorldStore((s) => s.selectedId);
  const activePath = useWorldStore((s) => s.activePath);
  const focusNetworkEntityId = useWorldStore((s) => s.focusNetworkEntityId);
  const showDeceased = useWorldStore((s) => s.showDeceased);
  const showLocations = useWorldStore((s) => s.showLocations);
  const showAffiliations = useWorldStore((s) => s.showAffiliations);
  const relationshipFilter = useWorldStore((s) => s.relationshipFilter);
  const selectEntity = useWorldStore((s) => s.selectEntity);
  const clearFocusTriggers = useWorldStore((s) => s.clearFocusTriggers);

  const [hoveredInfo, setHoveredInfo] = useState(null);

  const graph = useMemo(() => {
    if (!world) return { nodes: [], edges: [], nodeMap: new Map() };
    const { nodes, edges } = buildGraphData(world, {
      showDeceased,
      showLocations,
      showAffiliations,
      relationshipFilter,
    });
    const layout = computeNeuronLayout(nodes, edges, positionsRef.current);
    positionsRef.current = layout.positions;
    return { nodes: layout.nodes, edges, nodeMap: layout.nodeMap };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, graphVersion, showDeceased, showLocations, showAffiliations, relationshipFilter]);

  const neighborhood = useMemo(() => {
    if (!world || !selectedId || selectedId === NUCLEUS_ID) {
      return { direct: new Set(), secondary: new Set() };
    }
    return getNeighborhood(world, selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, selectedId, graphVersion]);

  const pathSets = useMemo(() => {
    const nodes = new Set();
    const edgePairs = new Set();
    if (activePath?.nodeIds?.length > 1) {
      activePath.nodeIds.forEach((id) => nodes.add(id));
      for (let i = 0; i < activePath.nodeIds.length - 1; i += 1) {
        const a = activePath.nodeIds[i];
        const b = activePath.nodeIds[i + 1];
        edgePairs.add(a < b ? `${a}|${b}` : `${b}|${a}`);
      }
    }
    return { nodes, edgePairs };
  }, [activePath]);

  // Seed gentle ambient light pulses whenever graph edges update.
  useEffect(() => {
    const maxPulses = Math.min(36, Math.max(8, Math.floor(graph.edges.length * 0.2)));
    const pool = graph.edges.filter((e) => e.isDirect || e.edgeType === 'core' || e.edgeType === 'frequents');
    const next = [];
    for (let i = 0; i < maxPulses && pool.length > 0; i += 1) {
      const edge = pool[i % pool.length];
      next.push({
        edge,
        t: Math.random(),
        speed: 0.14 + Math.random() * 0.22,
        dir: Math.random() > 0.5 ? 1 : -1,
      });
    }
    pulsesRef.current = next;
  }, [graph.edges]);

  // Center camera gently on an entity when requested from Map / Feed / Profile.
  useEffect(() => {
    if (!focusNetworkEntityId) return;
    const node = graph.nodeMap.get(focusNetworkEntityId);
    if (node) {
      cameraRef.current.x = -node.x * 1.15;
      cameraRef.current.y = -node.y * 1.15;
      cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 1.25);
    }
    clearFocusTriggers();
  }, [focusNetworkEntityId, graph.nodeMap, clearFocusTriggers]);

  // Main render loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return undefined;

    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const drawCurve = (sx, sy, tx, ty, curveOffset) => {
      const mx = (sx + tx) * 0.5;
      const my = (sy + ty) * 0.5;
      const dx = tx - sx;
      const dy = ty - sy;
      const len = Math.hypot(dx, dy) || 1;
      const cx = mx - (dy / len) * curveOffset;
      const cy = my + (dx / len) * curveOffset;
      return { cx, cy };
    };

    const pointOnQuad = (sx, sy, cx, cy, tx, ty, t) => {
      const inv = 1 - t;
      return {
        x: inv * inv * sx + 2 * inv * t * cx + t * t * tx,
        y: inv * inv * sy + 2 * inv * t * cy + t * t * ty,
      };
    };

    const render = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const rect = container.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cam = cameraRef.current;

      // Deep navy-black atmospheric canvas background.
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      bg.addColorStop(0, '#091528');
      bg.addColorStop(0.55, '#040a16');
      bg.addColorStop(1, '#02040a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w * 0.5 + cam.x, h * 0.5 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);

      // Subtle concentric neural coordinate rings.
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.055)';
      ctx.lineWidth = 1 / cam.zoom;
      [120, 230, 350, 480].forEach((r) => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      const hasSelection = Boolean(selectedId && selectedId !== NUCLEUS_ID);
      const hasPath = pathSets.nodes.size > 0;
      const hoverId = hoverIdRef.current;

      // Draw edges (organic dendrites / synapses).
      for (let i = 0; i < graph.edges.length; i += 1) {
        const edge = graph.edges[i];
        const a = graph.nodeMap.get(edge.source);
        const b = graph.nodeMap.get(edge.target);
        if (!a || !b) continue;

        const pairKey = edge.source < edge.target ? `${edge.source}|${edge.target}` : `${edge.target}|${edge.source}`;
        const onPath = hasPath && pathSets.edgePairs.has(pairKey);
        const touchesSelected = hasSelection && (edge.source === selectedId || edge.target === selectedId);
        const touchesSecondary =
          hasSelection &&
          !touchesSelected &&
          ((neighborhood.direct.has(edge.source) && neighborhood.direct.has(edge.target)) ||
            (neighborhood.direct.has(edge.source) && neighborhood.secondary.has(edge.target)) ||
            (neighborhood.secondary.has(edge.source) && neighborhood.direct.has(edge.target)));

        let alpha = 0.38;
        let lineWidth = edge.isDirect ? 0.9 + (edge.strength ?? 0.3) * 1.1 : 0.7;

        if (onPath) {
          alpha = 1;
          lineWidth = 2.6;
        } else if (hasSelection) {
          if (touchesSelected) {
            alpha = 0.96;
            lineWidth = edge.isDirect ? 1.9 : 1.4;
          } else if (touchesSecondary) {
            alpha = 0.28;
            lineWidth = 0.9;
          } else {
            alpha = 0.045;
            lineWidth = 0.5;
          }
        } else if (hoverId && (edge.source === hoverId || edge.target === hoverId)) {
          alpha = 0.9;
          lineWidth = 1.6;
        } else if (edge.edgeType === 'core') {
          alpha = graph.nodes.length <= 28 ? 0.48 : 0.12;
        }

        const curveSign = (i % 2 === 0 ? 1 : -1) * Math.min(24, Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
        const { cx, cy } = drawCurve(a.x, a.y, b.x, b.y, curveSign);
        edge._cx = cx;
        edge._cy = cy;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = onPath ? '#f0f9ff' : edge.color;
        ctx.lineWidth = lineWidth / Math.pow(cam.zoom, 0.35);

        if (edge.isDirect && edge.edgeType === 'colleague' && !onPath) {
          ctx.setLineDash([4, 4]);
        } else if (edge.edgeType === 'acquaintance' && !onPath) {
          ctx.setLineDash([2, 4]);
        }
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.stroke();
        ctx.restore();
      }

      // Draw animated electrical light pulses along synapses.
      const pulses = pulsesRef.current;
      for (let i = 0; i < pulses.length; i += 1) {
        const pulse = pulses[i];
        pulse.t += pulse.speed * dt * pulse.dir;
        if (pulse.t > 1) pulse.t = 0;
        if (pulse.t < 0) pulse.t = 1;

        const e = pulse.edge;
        const a = graph.nodeMap.get(e.source);
        const b = graph.nodeMap.get(e.target);
        if (!a || !b) continue;

        const pairKey = e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`;
        const onPath = hasPath && pathSets.edgePairs.has(pairKey);
        const touchesSelected = hasSelection && (e.source === selectedId || e.target === selectedId);
        if (hasSelection && !touchesSelected && !onPath) continue;

        const pt = pointOnQuad(a.x, a.y, e._cx ?? (a.x + b.x) / 2, e._cy ?? (a.y + b.y) / 2, b.x, b.y, pulse.t);
        const pr = onPath ? 3.4 : touchesSelected ? 2.6 : 1.9;
        const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pr * 3.2);
        grad.addColorStop(0, onPath ? 'rgba(255,255,255,0.95)' : 'rgba(186,230,253,0.95)');
        grad.addColorStop(0.4, 'rgba(34,211,238,0.55)');
        grad.addColorStop(1, 'rgba(34,211,238,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pr * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Extra fast glowing pulse along discovered pathfinder chain.
      if (hasPath && activePath.nodeIds.length > 1) {
        const segCount = activePath.nodeIds.length - 1;
        const phase = (now * 0.00055 * segCount) % segCount;
        const segIdx = Math.floor(phase);
        const localT = phase - segIdx;
        const a = graph.nodeMap.get(activePath.nodeIds[segIdx]);
        const b = graph.nodeMap.get(activePath.nodeIds[segIdx + 1]);
        if (a && b) {
          const px = a.x + (b.x - a.x) * localT;
          const py = a.y + (b.y - a.y) * localT;
          const g = ctx.createRadialGradient(px, py, 0, px, py, 14);
          g.addColorStop(0, 'rgba(255,255,255,1)');
          g.addColorStop(0.35, 'rgba(56,189,248,0.8)');
          g.addColorStop(1, 'rgba(56,189,248,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, 14, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw nodes.
      const pulseWave = 0.5 + 0.5 * Math.sin(now * 0.0024);
      for (let i = 0; i < graph.nodes.length; i += 1) {
        const n = graph.nodes[i];
        const isSelected = n.id === selectedId;
        const isHovered = n.id === hoverId;
        const isDirect = neighborhood.direct.has(n.id);
        const isSecondary = neighborhood.secondary.has(n.id);
        const onPath = pathSets.nodes.has(n.id);

        let alpha = 1;
        if (hasSelection && !isSelected && !isDirect && !isSecondary && !onPath && n.id !== NUCLEUS_ID) {
          alpha = 0.14;
        } else if (hasSelection && isSecondary && !onPath) {
          alpha = 0.52;
        } else if (n.id === NUCLEUS_ID && hasSelection) {
          alpha = 0.35;
        }

        ctx.save();
        ctx.globalAlpha = alpha;

        if (n.kind === 'nucleus') {
          const halo = n.radius * (3.1 + pulseWave * 0.45);
          const g = ctx.createRadialGradient(n.x, n.y, 1, n.x, n.y, halo);
          g.addColorStop(0, 'rgba(240, 249, 255, 0.95)');
          g.addColorStop(0.25, 'rgba(56, 189, 248, 0.65)');
          g.addColorStop(0.6, 'rgba(14, 165, 233, 0.16)');
          g.addColorStop(1, 'rgba(14, 165, 233, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.x, n.y, halo, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius * 0.72, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(125, 211, 252, 0.7)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.radius + 4 + pulseWave * 3, 0, Math.PI * 2);
          ctx.stroke();
        } else if (n.kind === 'location') {
          const locMeta = LOCATION_KINDS[n.locationKind] ?? { color: '#38bdf8' };
          const r = n.radius * (isSelected ? 1.45 : isHovered ? 1.25 : 1);

          // Soft halo for structural hub.
          const g = ctx.createRadialGradient(n.x, n.y, 1, n.x, n.y, r * 2.8);
          g.addColorStop(0, isSelected || onPath ? 'rgba(255,255,255,0.65)' : `${locMeta.color}44`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r * 2.8, 0, Math.PI * 2);
          ctx.fill();

          // Diamond shape differentiates structural entities cleanly from living circles.
          ctx.fillStyle = isSelected || onPath ? '#f8fafc' : locMeta.color;
          ctx.strokeStyle = '#081224';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(n.x, n.y - r);
          ctx.lineTo(n.x + r, n.y);
          ctx.lineTo(n.x, n.y + r);
          ctx.lineTo(n.x - r, n.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          // Living entity (circle with subtle electrical glow).
          const r = n.radius * (isSelected ? 1.6 : isHovered ? 1.3 : 1);
          const color = n.alive ? (isSelected || onPath ? '#ffffff' : isDirect ? '#7dd3fc' : '#38bdf8') : '#64748b';

          if (n.alive && (isSelected || isHovered || isDirect || onPath || !hasSelection)) {
            const haloR = r * (isSelected ? 3.8 : 2.6);
            const g = ctx.createRadialGradient(n.x, n.y, 0.5, n.x, n.y, haloR);
            g.addColorStop(0, isSelected || onPath ? 'rgba(255,255,255,0.75)' : 'rgba(56,189,248,0.45)');
            g.addColorStop(1, 'rgba(56,189,248,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(n.x, n.y, haloR, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = n.alive ? color : '#0f172a';
          ctx.strokeStyle = n.alive ? '#e0f2fe' : '#94a3b8';
          ctx.lineWidth = n.alive ? (isSelected ? 2 : 0.8) : 1.3;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (isSelected) {
            ctx.strokeStyle = 'rgba(56,189,248,0.85)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(n.x, n.y, r + 5 + pulseWave * 2.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Labels: show cleanly on sparse worlds, high zoom, nucleus, selected, hovered, direct neighbor, or path.
        const showLabel =
          n.kind === 'nucleus' ||
          isSelected ||
          isHovered ||
          onPath ||
          (hasSelection && isDirect) ||
          graph.nodes.length <= 24 ||
          (cam.zoom > 1.45 && n.kind === 'location') ||
          cam.zoom > 2.2;

        if (showLabel) {
          ctx.font =
            n.kind === 'nucleus' || isSelected
              ? '600 12px "Inter", system-ui, sans-serif'
              : '500 10.5px "Inter", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = n.kind === 'nucleus' || isSelected || onPath ? '#f0f9ff' : 'rgba(226, 232, 240, 0.86)';
          ctx.fillText(n.label, n.x, n.y + n.radius + (isSelected ? 9 : 6));
        }

        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [graph, selectedId, neighborhood, pathSets, activePath]);

  // Coordinate helpers for hit testing & cursor-centered zoom.
  const screenToWorld = (clientX, clientY) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width * 0.5 - cam.x) / cam.zoom,
      y: (clientY - rect.top - rect.height * 0.5 - cam.y) / cam.zoom,
    };
  };

  const findNodeAt = (wx, wy) => {
    let best = null;
    let bestDist = Infinity;
    for (let i = graph.nodes.length - 1; i >= 0; i -= 1) {
      const n = graph.nodes[i];
      const hitRadius = Math.max(11, n.radius + 6) / Math.max(0.8, cameraRef.current.zoom * 0.7);
      const d = Math.hypot(wx - n.x, wy - n.y);
      if (d <= hitRadius && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const cam = cameraRef.current;
    const rect = canvasRef.current.getBoundingClientRect();
    const mx = e.clientX - rect.left - rect.width * 0.5;
    const my = e.clientY - rect.top - rect.height * 0.5;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.28, Math.min(4.2, cam.zoom * factor));
    const scaleRatio = nextZoom / cam.zoom;
    cam.x = mx - (mx - cam.x) * scaleRatio;
    cam.y = my - (my - cam.y) * scaleRatio;
    cam.zoom = nextZoom;
  };

  const handlePointerDown = (e) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      camX: cameraRef.current.x,
      camY: cameraRef.current.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      cameraRef.current.x = dragRef.current.camX + dx;
      cameraRef.current.y = dragRef.current.camY + dy;
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);
    const node = findNodeAt(pt.x, pt.y);
    hoverIdRef.current = node?.id ?? null;
    if (node && node.id !== NUCLEUS_ID) {
      setHoveredInfo({
        label: node.label,
        sub: node.kind === 'person' ? `${node.meta.occupation}${node.alive ? '' : ' (Deceased)'}` : `${LOCATION_KINDS[node.locationKind]?.label ?? 'Location'} · ${node.meta.district}`,
        x: e.clientX,
        y: e.clientY,
      });
    } else {
      setHoveredInfo(null);
    }
  };

  const handlePointerUp = (e) => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (wasClick) {
      const pt = screenToWorld(e.clientX, e.clientY);
      const node = findNodeAt(pt.x, pt.y);
      if (node && node.id !== NUCLEUS_ID) {
        selectEntity(node.id);
      } else {
        selectEntity(null);
      }
    }
  };

  const resetCamera = () => {
    cameraRef.current = { x: 0, y: 0, zoom: 1.05 };
  };

  const zoomStep = (multiplier) => {
    cameraRef.current.zoom = Math.max(0.28, Math.min(4.2, cameraRef.current.zoom * multiplier));
  };

  const toggleLayer = useWorldStore((s) => s.toggleLayer);
  const setRelationshipFilter = useWorldStore((s) => s.setRelationshipFilter);
  const clearPath = useWorldStore((s) => s.clearPath);

  return (
    <div ref={containerRef} className="canvas-stage">
      <canvas
        ref={canvasRef}
        className="interactive-canvas"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          hoverIdRef.current = null;
          setHoveredInfo(null);
        }}
      />

      {/* Top-left floating layer controls */}
      <div className="canvas-overlay top-left">
        <div className="chip-row">
          <button
            type="button"
            className={`chip ${showLocations ? 'active' : ''}`}
            onClick={() => toggleLayer('showLocations')}
          >
            Structures
          </button>
          <button
            type="button"
            className={`chip ${showAffiliations ? 'active' : ''}`}
            onClick={() => toggleLayer('showAffiliations')}
          >
            Shared Ties
          </button>
          <button
            type="button"
            className={`chip ${showDeceased ? 'active' : ''}`}
            onClick={() => toggleLayer('showDeceased')}
          >
            Historical
          </button>
        </div>
        <div className="chip-row">
          <select
            className="mini-select"
            aria-label="Filter relationship type"
            value={relationshipFilter}
            onChange={(e) => setRelationshipFilter(e.target.value)}
          >
            <option value="all">All Relationships</option>
            {Object.entries(RELATIONSHIP_TYPES).map(([key, info]) => (
              <option key={key} value={key}>{info.label}</option>
            ))}
          </select>
          {activePath && (
            <button type="button" className="chip accent" onClick={clearPath}>
              Clear Path ({activePath.steps.length} hops)
            </button>
          )}
        </div>
      </div>

      {/* Bottom-left legend */}
      <div className="canvas-overlay bottom-left legend-box">
        <span className="legend-item"><i className="dot living" /> Living</span>
        <span className="legend-item"><i className="dot deceased" /> Deceased</span>
        <span className="legend-item"><i className="dot structural" /> Structure</span>
        <span className="legend-item"><i className="line direct" /> Direct</span>
        <span className="legend-item"><i className="line indirect" /> Shared Place</span>
      </div>

      {/* Bottom-right zoom controls */}
      <div className="canvas-overlay bottom-right zoom-controls">
        <button type="button" className="icon-btn" onClick={() => zoomStep(1.25)} title="Zoom in" aria-label="Zoom in">
          <Plus size={15} />
        </button>
        <button type="button" className="icon-btn" onClick={() => zoomStep(0.8)} title="Zoom out" aria-label="Zoom out">
          <Minus size={15} />
        </button>
        <button type="button" className="icon-btn" onClick={resetCamera} title="Reset view" aria-label="Reset view">
          <RotateCcw size={14} />
        </button>
        <button type="button" className="icon-btn" onClick={() => { cameraRef.current.zoom = 0.72; cameraRef.current.x = 0; cameraRef.current.y = 0; }} title="Zoom to full network" aria-label="Zoom to full network">
          <Maximize2 size={14} />
        </button>
      </div>

      {hoveredInfo && (
        <div
          className="canvas-tooltip"
          style={{ left: Math.min(window.innerWidth - 220, hoveredInfo.x + 14), top: hoveredInfo.y + 14 }}
        >
          <div className="tooltip-title">{hoveredInfo.label}</div>
          <div className="tooltip-sub">{hoveredInfo.sub}</div>
        </div>
      )}
    </div>
  );
}
