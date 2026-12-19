import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { buildGraphData, NUCLEUS_ID } from '../graph/graphBuilder.js';
import { getNeighborhood } from '../graph/pathfinder.js';
import { computeNeuronLayout, samplePath } from './neuronLayout.js';
import { useWorldStore } from '../store/useWorldStore.js';
import { LOCATION_KINDS, RELATIONSHIP_TYPES } from '../data/constants.js';

/**
 * Draws a tapered biological filament (thick root -> fine glowing tip)
 * using filled ribbons along normals so it genuinely looks like a brain cell dendrite!
 */
function drawTaperedFilament(ctx, pts, widthStart, widthEnd, fillStyle, glowColor = null, glowBlur = 0) {
  if (!pts || pts.length < 2) return;
  const left = [];
  const right = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const t = i / (pts.length - 1);
    const halfW = (widthStart + (widthEnd - widthStart) * Math.pow(t, 0.72)) * 0.5;
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push({ x: p.x + nx * halfW, y: p.y + ny * halfW });
    right.push({ x: p.x - nx * halfW, y: p.y - ny * halfW });
  }

  ctx.save();
  if (glowColor && glowBlur > 0) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
  }
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i += 1) {
    ctx.lineTo(left[i].x, left[i].y);
  }
  for (let i = right.length - 1; i >= 0; i -= 1) {
    ctx.lineTo(right[i].x, right[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.restore();
}

/** Draws a thin bright inner core line down the filament so light appears to travel inside it. */
function drawFilamentSpine(ctx, pts, color, lineWidth) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * Custom HTML5 Canvas 2D renderer for The Machine's biological neuron -> interconnected web.
 */
export default function NetworkCanvas() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const positionsRef = useRef(new Map());
  const cameraRef = useRef({ x: -24, y: 8, zoom: 0.96 });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, camX: 0, camY: 0 });
  const hoverIdRef = useRef(null);
  const actionPotentialsRef = useRef([]);
  const synapsePulsesRef = useRef([]);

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
    if (!world) return { nodes: [], edges: [], nodeMap: new Map(), neuronSkeleton: null };
    const { nodes, edges } = buildGraphData(world, {
      showDeceased,
      showLocations,
      showAffiliations,
      relationshipFilter,
    });
    const layout = computeNeuronLayout(nodes, edges, positionsRef.current);
    positionsRef.current = layout.positions;
    return {
      nodes: layout.nodes,
      edges,
      nodeMap: layout.nodeMap,
      neuronSkeleton: layout.neuronSkeleton,
    };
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

  // Seed smooth action potentials traveling along the neuron's dendrites & long axon!
  useEffect(() => {
    const skel = graph.neuronSkeleton;
    if (!skel) return;
    const activeFilaments = skel.filaments.filter((f) => f.hasPulse);
    actionPotentialsRef.current = activeFilaments.map((fil, idx) => ({
      fil,
      t: (idx * 0.27) % 1,
      speed: fil.isAxon ? 0.34 : 0.19 + (idx % 4) * 0.04,
      dir: fil.isAxon ? 1 : idx % 3 === 0 ? -1 : 1, // axon fires outward; dendrites also carry inward signals!
    }));

    const synPool = graph.edges.filter((e) => e.isDirect);
    const synCount = Math.min(24, Math.max(4, Math.floor(synPool.length * 0.12)));
    const nextSyn = [];
    for (let i = 0; i < synCount && synPool.length > 0; i += 1) {
      nextSyn.push({
        edge: synPool[i % synPool.length],
        t: Math.random(),
        speed: 0.18 + Math.random() * 0.24,
      });
    }
    synapsePulsesRef.current = nextSyn;
  }, [graph]);

  // Focus camera gently on the full neuron whenever a new world loads.
  const fittedSeedRef = useRef(null);
  useEffect(() => {
    if (!world || !graph.neuronSkeleton) return;
    const key = `${world.seed}_${world.startMode}`;
    if (fittedSeedRef.current === key) return;
    fittedSeedRef.current = key;
    cameraRef.current = graph.neuronSkeleton.isSparse
      ? { x: -30, y: 10, zoom: 0.92 }
      : { x: -45, y: 10, zoom: 0.62 };
  }, [world, graph.neuronSkeleton]);

  // Focus camera smoothly on a requested entity.
  useEffect(() => {
    if (!focusNetworkEntityId) return;
    const node = graph.nodeMap.get(focusNetworkEntityId);
    if (node) {
      cameraRef.current.x = -node.x * 1.1;
      cameraRef.current.y = -node.y * 1.1;
      cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 1.25);
    }
    clearFocusTriggers();
  }, [focusNetworkEntityId, graph.nodeMap, clearFocusTriggers]);

  // Main high-DPI Canvas render loop.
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
      return { cx: mx - (dy / len) * curveOffset, cy: my + (dx / len) * curveOffset };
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
      const skel = graph.neuronSkeleton;
      const breath = 0.5 + 0.5 * Math.sin(now * 0.0018);

      // Deep bioluminescent navy-obsidian background.
      const bg = ctx.createRadialGradient(w * 0.48, h * 0.5, 25, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
      bg.addColorStop(0, '#0a1b36');
      bg.addColorStop(0.45, '#040d1d');
      bg.addColorStop(1, '#010309');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w * 0.5 + cam.x, h * 0.5 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);

      const hasSelection = Boolean(selectedId && selectedId !== NUCLEUS_ID);
      const hasPath = pathSets.nodes.size > 0;
      const hoverId = hoverIdRef.current;

      // 1. Subtle distant background neurons (gives deep neural-tissue atmosphere).
      if (skel?.ambientFilaments) {
        ctx.save();
        ctx.globalAlpha = hasSelection ? 0.08 : 0.22;
        skel.ambientFilaments.forEach((an) => {
          an.branches.forEach((pts) => drawFilamentSpine(ctx, pts, 'rgba(30, 88, 150, 0.35)', 1.2));
          const ag = ctx.createRadialGradient(an.x, an.y, 1, an.x, an.y, an.r * 2.6);
          ag.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
          ag.addColorStop(1, 'rgba(14, 165, 233, 0)');
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.arc(an.x, an.y, an.r * 2.6, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
      }

      // 2. Hero biological neuron skeleton (soma, tapered dendrites, long myelinated axon, fine twigs).
      if (skel) {
        ctx.save();
        ctx.globalAlpha = hasSelection ? 0.28 : 1;

        // Ambient blue glow aura behind the entire soma.
        const auraR = skel.somaRadius * (4.1 + breath * 0.35);
        const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, auraR);
        aura.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
        aura.addColorStop(0.35, 'rgba(14, 165, 233, 0.13)');
        aura.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();

        // Draw tertiary -> secondary -> primary tapered filaments (outer soft membrane + inner glowing core).
        [3, 2, 1].forEach((tier) => {
          skel.filaments.forEach((f) => {
            if (f.tier !== tier) return;
            const outerColor = f.isAxon
              ? tier === 1 ? 'rgba(18, 118, 178, 0.62)' : 'rgba(34, 211, 238, 0.36)'
              : tier === 1
                ? 'rgba(20, 108, 172, 0.62)'
                : tier === 2
                  ? 'rgba(30, 134, 198, 0.44)'
                  : 'rgba(56, 189, 248, 0.26)';
            drawTaperedFilament(ctx, f.pts, f.widthStart, f.widthEnd, outerColor, tier === 1 ? 'rgba(34, 211, 238, 0.4)' : null, tier === 1 ? 10 : 0);

            const innerColor = f.isAxon
              ? 'rgba(186, 230, 253, 0.45)'
              : tier === 1
                ? 'rgba(125, 211, 252, 0.5)'
                : tier === 2
                  ? 'rgba(125, 211, 252, 0.34)'
                  : 'rgba(125, 211, 252, 0.22)';
            drawFilamentSpine(ctx, f.pts, innerColor, tier === 1 ? 1.8 : tier === 2 ? 1.05 : 0.65);
          });
        });

        // Subtle translucent myelin sheath beads along the long axon trunk!
        skel.myelinSegments.forEach((seg) => {
          ctx.save();
          ctx.translate(seg.x, seg.y);
          ctx.rotate(seg.angle);
          ctx.fillStyle = 'rgba(14, 116, 144, 0.28)';
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.38)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(-seg.len * 0.5, -seg.width * 0.5, seg.len, seg.width, seg.width * 0.5);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });

        // Undulating biological soma (cell body) membrane flaring seamlessly into every dendrite!
        const outline = skel.somaOutline;
        if (outline.length > 3) {
          ctx.save();
          ctx.beginPath();
          const last = outline[outline.length - 1];
          const first = outline[0];
          ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
          for (let i = 0; i < outline.length; i += 1) {
            const p = outline[i];
            const next = outline[(i + 1) % outline.length];
            const wobble = 1 + Math.sin(now * 0.002 + p.angle * 3) * 0.018;
            ctx.quadraticCurveTo(p.x * wobble, p.y * wobble, ((p.x + next.x) * 0.5) * wobble, ((p.y + next.y) * 0.5) * wobble);
          }
          ctx.closePath();

          // Semi-translucent glowing cytoplasm fill.
          const somaGrad = ctx.createRadialGradient(-6, -6, 3, 0, 0, skel.somaRadius * 1.45);
          somaGrad.addColorStop(0, 'rgba(186, 230, 253, 0.42)');
          somaGrad.addColorStop(0.42, 'rgba(14, 116, 178, 0.56)');
          somaGrad.addColorStop(0.82, 'rgba(8, 47, 94, 0.72)');
          somaGrad.addColorStop(1, 'rgba(12, 74, 128, 0.5)');
          ctx.fillStyle = somaGrad;
          ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
          ctx.shadowBlur = 22;
          ctx.fill();

          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.62)';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          // Subtle internal organelle specs drifting calmly in the cytoplasm.
          for (let k = 0; k < 10; k += 1) {
            const oa = (k / 10) * Math.PI * 2 + now * 0.00018 * (k % 2 === 0 ? 1 : -1);
            const od = skel.somaRadius * (0.58 + (k % 3) * 0.13);
            ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
            ctx.beginPath();
            ctx.arc(Math.cos(oa) * od, Math.sin(oa) * od, 1.4 + (k % 2) * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }

          // Bright biological nucleus + nucleolus core!
          const nucR = skel.somaRadius * (0.43 + breath * 0.03);
          const nucGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, nucR * 2.1);
          nucGlow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          nucGlow.addColorStop(0.32, 'rgba(125, 211, 252, 0.8)');
          nucGlow.addColorStop(0.68, 'rgba(14, 165, 233, 0.28)');
          nucGlow.addColorStop(1, 'rgba(14, 165, 233, 0)');
          ctx.fillStyle = nucGlow;
          ctx.beginPath();
          ctx.arc(0, 0, nucR * 2.1, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#e0f2fe';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, nucR * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-1.5, -1.5, nucR * 0.24, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Animated glowing action-potential pulses traveling along dendrites & long axon!
        const aps = actionPotentialsRef.current;
        for (let i = 0; i < aps.length; i += 1) {
          const ap = aps[i];
          ap.t += ap.speed * dt * ap.dir;
          if (ap.t > 1) ap.t = 0;
          if (ap.t < 0) ap.t = 1;

          const head = samplePath(ap.fil.pts, ap.t);
          const tail = samplePath(ap.fil.pts, ap.t - ap.dir * 0.06);
          const stroke = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
          stroke.addColorStop(0, 'rgba(34, 211, 238, 0)');
          stroke.addColorStop(1, ap.fil.isAxon ? 'rgba(255, 255, 255, 0.95)' : 'rgba(186, 230, 253, 0.88)');
          ctx.strokeStyle = stroke;
          ctx.lineWidth = ap.fil.isAxon ? 3.2 : 2.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tail.x, tail.y);
          ctx.lineTo(head.x, head.y);
          ctx.stroke();

          const g = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, ap.fil.isAxon ? 12 : 8.5);
          g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          g.addColorStop(0.4, 'rgba(56, 189, 248, 0.55)');
          g.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(head.x, head.y, ap.fil.isAxon ? 12 : 8.5, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // 3. Draw society relationship & affiliation synapses (delicate web woven across the neuron).
      for (let i = 0; i < graph.edges.length; i += 1) {
        const edge = graph.edges[i];
        // Skip ugly radial hub spokes from nucleus — the organic dendrites ARE the nucleus anchor now!
        if (edge.edgeType === 'core') continue;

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

        let alpha = edge.isDirect ? 0.34 : 0.16;
        let lineWidth = edge.isDirect ? 0.8 + (edge.strength ?? 0.3) * 0.95 : 0.65;

        if (onPath) {
          alpha = 1;
          lineWidth = 2.6;
        } else if (hasSelection) {
          if (touchesSelected) {
            alpha = 0.95;
            lineWidth = edge.isDirect ? 1.9 : 1.4;
          } else if (touchesSecondary) {
            alpha = 0.3;
            lineWidth = 0.9;
          } else {
            alpha = 0.03;
            lineWidth = 0.4;
          }
        } else if (hoverId && (edge.source === hoverId || edge.target === hoverId)) {
          alpha = 0.9;
          lineWidth = 1.65;
        }

        const curveSign = (i % 2 === 0 ? 1 : -1) * Math.min(28, Math.hypot(b.x - a.x, b.y - a.y) * 0.14);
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

      // Synaptic sparks jumping between connected people.
      const synPulses = synapsePulsesRef.current;
      for (let i = 0; i < synPulses.length; i += 1) {
        const sp = synPulses[i];
        sp.t += sp.speed * dt;
        if (sp.t > 1) sp.t = 0;
        const e = sp.edge;
        const a = graph.nodeMap.get(e.source);
        const b = graph.nodeMap.get(e.target);
        if (!a || !b) continue;
        const pairKey = e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`;
        const onPath = hasPath && pathSets.edgePairs.has(pairKey);
        const touchesSelected = hasSelection && (e.source === selectedId || e.target === selectedId);
        if (hasSelection && !touchesSelected && !onPath) continue;

        const pt = pointOnQuad(a.x, a.y, e._cx ?? (a.x + b.x) / 2, e._cy ?? (a.y + b.y) / 2, b.x, b.y, sp.t);
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 6);
        g.addColorStop(0, 'rgba(255,255,255,0.92)');
        g.addColorStop(0.5, 'rgba(56,189,248,0.4)');
        g.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Highlighted fast pulse along discovered BFS connection path.
      if (hasPath && activePath.nodeIds.length > 1) {
        const segCount = activePath.nodeIds.length - 1;
        const phase = (now * 0.00058 * segCount) % segCount;
        const segIdx = Math.floor(phase);
        const localT = phase - segIdx;
        const a = graph.nodeMap.get(activePath.nodeIds[segIdx]);
        const b = graph.nodeMap.get(activePath.nodeIds[segIdx + 1]);
        if (a && b) {
          const px = a.x + (b.x - a.x) * localT;
          const py = a.y + (b.y - a.y) * localT;
          const g = ctx.createRadialGradient(px, py, 0, px, py, 14);
          g.addColorStop(0, 'rgba(255,255,255,1)');
          g.addColorStop(0.35, 'rgba(56,189,248,0.85)');
          g.addColorStop(1, 'rgba(56,189,248,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, 14, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Draw entity nodes (synaptic hubs & buds on the neuron branches).
      for (let i = 0; i < graph.nodes.length; i += 1) {
        const n = graph.nodes[i];
        // Soma nucleus is already lovingly painted above!
        if (n.kind === 'nucleus') {
          if (!hasSelection && cam.zoom >= 0.65) {
            ctx.save();
            ctx.font = '600 10.5px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
            ctx.fillText(n.label.toUpperCase(), 0, (skel?.somaRadius ?? 38) + 12);
            ctx.restore();
          }
          continue;
        }

        const isSelected = n.id === selectedId;
        const isHovered = n.id === hoverId;
        const isDirect = neighborhood.direct.has(n.id);
        const isSecondary = neighborhood.secondary.has(n.id);
        const onPath = pathSets.nodes.has(n.id);

        let alpha = 1;
        if (hasSelection && !isSelected && !isDirect && !isSecondary && !onPath) {
          alpha = 0.12;
        } else if (hasSelection && isSecondary && !onPath) {
          alpha = 0.5;
        }

        ctx.save();
        ctx.globalAlpha = alpha;

        if (n.kind === 'location') {
          const locMeta = LOCATION_KINDS[n.locationKind] ?? { color: '#38bdf8' };
          const r = n.radius * (isSelected ? 1.45 : isHovered ? 1.25 : 0.96);

          const g = ctx.createRadialGradient(n.x, n.y, 1, n.x, n.y, r * 3.1);
          g.addColorStop(0, isSelected || onPath ? 'rgba(255,255,255,0.72)' : `${locMeta.color}55`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r * 3.1, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isSelected || onPath ? '#ffffff' : locMeta.color;
          ctx.strokeStyle = '#040a16';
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
          // Living synaptic bud.
          const r = n.radius * (isSelected ? 1.6 : isHovered ? 1.32 : 0.92);
          const color = n.alive ? (isSelected || onPath ? '#ffffff' : isDirect ? '#bae6fd' : '#38bdf8') : '#64748b';

          if (n.alive) {
            const haloR = r * (isSelected ? 4.2 : 2.9);
            const g = ctx.createRadialGradient(n.x, n.y, 0.5, n.x, n.y, haloR);
            g.addColorStop(0, isSelected || onPath ? 'rgba(255,255,255,0.85)' : 'rgba(125,211,252,0.52)');
            g.addColorStop(1, 'rgba(56,189,248,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(n.x, n.y, haloR, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = n.alive ? color : '#0b1220';
          ctx.strokeStyle = n.alive ? '#e0f2fe' : '#94a3b8';
          ctx.lineWidth = n.alive ? (isSelected ? 2 : 0.9) : 1.3;
          ctx.beginPath();
          ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (isSelected) {
            ctx.strokeStyle = 'rgba(125,211,252,0.9)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(n.x, n.y, r + 5.5 + breath * 2.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        const showLabel =
          isSelected ||
          isHovered ||
          onPath ||
          (hasSelection && isDirect) ||
          graph.nodes.length <= 24 ||
          (cam.zoom > 1.4 && n.kind === 'location') ||
          cam.zoom > 2.15;

        if (showLabel) {
          ctx.font = isSelected
            ? '600 12px "Inter", system-ui, sans-serif'
            : '500 10.5px "Inter", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isSelected || onPath ? '#f0f9ff' : 'rgba(226, 232, 240, 0.88)';
          ctx.fillText(n.label, n.x, n.y + n.radius + (isSelected ? 8 : 5));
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
      if (n.kind === 'nucleus') continue;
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
    if (node) {
      setHoveredInfo({
        label: node.label,
        sub: node.kind === 'person'
          ? `${node.meta.occupation}${node.alive ? '' : ' (Deceased)'}`
          : `${LOCATION_KINDS[node.locationKind]?.label ?? 'Location'} · ${node.meta.district}`,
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
      selectEntity(node?.id ?? null);
    }
  };

  const resetCamera = () => {
    cameraRef.current = graph.neuronSkeleton?.isSparse
      ? { x: -30, y: 10, zoom: 0.92 }
      : { x: -45, y: 10, zoom: 0.62 };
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
        <button type="button" className="icon-btn" onClick={() => { cameraRef.current.zoom = 0.68; cameraRef.current.x = -20; cameraRef.current.y = 0; }} title="Zoom to full neuron" aria-label="Zoom to full neuron">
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
