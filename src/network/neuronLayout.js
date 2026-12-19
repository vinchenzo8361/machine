/**
 * Biological Neuron-to-Plexus Layout Engine.
 *
 * Instead of placing nodes in a uniform circular graph, this assigns every
 * entity onto an organic brain-cell skeleton:
 *   - Central Soma (cell body) at (0, 0)
 *   - 6 organic curving primary Dendrites (with tapered widths & branching forks)
 *   - 1 longer primary Axon trunk reaching outward to terminal branches
 *
 * As society grows denser (e.g., Modern 2010 Era), nodes spread along outer
 * secondary/tertiary arbors so the underlying neuron silhouette stays visible
 * while cross-branch interpersonal synapses weave it into a living web.
 */

import { NUCLEUS_ID } from '../graph/graphBuilder.js';

/** Stable deterministic hash in [0, 1) from string ID. */
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Deterministic angular offset for organic curved dendrites. */
const BASE_BRANCH_ANGLES = [
  -2.55, // upper-left major dendrite
  -1.72, // top dendrite
  -0.78, // upper-right dendrite
   0.18, // long axon trunk (slightly downward-right)
   1.48, // lower dendrite
   2.35, // lower-left dendrite
];

/**
 * Generates a smooth multi-point curved filament path using deterministic waves.
 */
function buildFilamentPath(startX, startY, angle, length, curveSeed, segments = 14) {
  const pts = [];
  const freq1 = 1.6 + curveSeed * 1.4;
  const amp1 = (curveSeed > 0.5 ? 1 : -1) * (0.14 + (curveSeed % 0.25));
  let x = startX;
  let y = startY;
  let currAngle = angle;
  const stepLen = length / segments;

  pts.push({ x, y, t: 0, angle: currAngle });
  for (let i = 1; i <= segments; i += 1) {
    const t = i / segments;
    const bend = Math.sin(t * Math.PI * freq1 + curveSeed * 6.28) * amp1 * (0.4 + t * 0.9);
    currAngle = angle + bend;
    x += Math.cos(currAngle) * stepLen;
    y += Math.sin(currAngle) * stepLen;
    pts.push({ x, y, t, angle: currAngle });
  }
  return pts;
}

/** Interpolate position & angle along a filament path at t in [0, 1]. */
export function samplePath(pts, t) {
  if (!pts || pts.length === 0) return { x: 0, y: 0, angle: 0 };
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (pts.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const a = pts[idx];
  const b = pts[Math.min(pts.length - 1, idx + 1)];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    angle: a.angle,
  };
}

/**
 * Computes:
 *  - nodes / nodeMap / positions (for rendering & hit testing)
 *  - neuronSkeleton: organic soma lobes + primary/secondary/tertiary dendrite & axon filaments
 */
export function computeNeuronLayout(nodes, edges, previousPositions = new Map()) {
  void previousPositions;

  const isSparse = nodes.length <= 28;
  const scale = isSparse ? 1.0 : Math.min(1.48, 1.0 + (nodes.length - 28) * 0.0052);
  const somaRadius = isSparse ? 38 : 42;

  // Group non-nucleus nodes onto the 6 major branches (branch 3 = longer axon).
  const branches = Array.from({ length: 6 }, (_, i) => ({
    index: i,
    isAxon: i === 3,
    baseAngle: BASE_BRANCH_ANGLES[i],
    locations: [],
    people: [],
  }));

  let nucleusNode = null;
  nodes.forEach((n) => {
    if (n.id === NUCLEUS_ID) {
      nucleusNode = { ...n, x: 0, y: 0, radius: somaRadius * 0.56 };
      return;
    }
    const bIdx = Math.abs(n.branch ?? Math.floor(hash01(n.id) * 6)) % 6;
    if (n.kind === 'location') branches[bIdx].locations.push(n);
    else branches[bIdx].people.push(n);
  });

  // Sort deterministically so nodes don't shuffle positions when an unrelated node arrives.
  branches.forEach((b) => {
    b.locations.sort((a, c) => hash01(a.id) - hash01(c.id));
    b.people.sort((a, c) => hash01(a.id) - hash01(c.id));
  });

  const filaments = []; // { pts, widthStart, widthEnd, isAxon, tier, branchIndex }
  const myelinSegments = []; // subtle sheath beads along the axon
  const somaAnchors = []; // root points where dendrites flare seamlessly out of the soma
  const placedNodes = nucleusNode ? [nucleusNode] : [];

  branches.forEach((b) => {
    const memberCount = b.locations.length + b.people.length;
    const primaryLen = b.isAxon
      ? (isSparse ? 310 : 340) * scale + Math.min(90, memberCount * 6)
      : (isSparse ? 215 : 235) * scale + Math.min(115, memberCount * 8);

    const anchorX = Math.cos(b.baseAngle) * (somaRadius * 0.72);
    const anchorY = Math.sin(b.baseAngle) * (somaRadius * 0.72);
    somaAnchors.push({ angle: b.baseAngle, x: anchorX, y: anchorY, isAxon: b.isAxon });

    const seed = 0.15 + hash01(`branch_${b.index}`) * 0.75;
    const mainPts = buildFilamentPath(anchorX, anchorY, b.baseAngle, primaryLen, seed, b.isAxon ? 18 : 14);

    filaments.push({
      pts: mainPts,
      widthStart: b.isAxon ? 10.5 : 13.5,
      widthEnd: b.isAxon ? 2.4 : 1.1,
      isAxon: b.isAxon,
      tier: 1,
      branchIndex: b.index,
      hasPulse: true,
    });

    // Subtle myelin beads along the primary axon (classic biological neuron signature!).
    if (b.isAxon) {
      for (const mt of [0.22, 0.38, 0.54, 0.7]) {
        const p = samplePath(mainPts, mt);
        myelinSegments.push({ x: p.x, y: p.y, angle: p.angle, len: 26 * scale, width: 11.5 });
      }
    }

    // Build secondary & tertiary dendritic forks (or terminal arborizations at axon tip).
    const forkSpots = b.isAxon
      ? [
          { t: 0.78, side: -1, spread: 0.58, lenFactor: 0.36 },
          { t: 0.84, side: 1, spread: 0.52, lenFactor: 0.38 },
          { t: 0.92, side: -1, spread: 0.34, lenFactor: 0.28 },
          { t: 0.94, side: 1, spread: 0.32, lenFactor: 0.28 },
        ]
      : [
          { t: 0.3, side: -1, spread: 0.62, lenFactor: 0.54 },
          { t: 0.38, side: 1, spread: 0.56, lenFactor: 0.5 },
          { t: 0.58, side: -1, spread: 0.52, lenFactor: 0.46 },
          { t: 0.64, side: 1, spread: 0.48, lenFactor: 0.44 },
          { t: 0.8, side: -1, spread: 0.44, lenFactor: 0.32 },
          { t: 0.82, side: 1, spread: 0.42, lenFactor: 0.3 },
        ];

    const subBranches = [];
    forkSpots.forEach((f, fIdx) => {
      const origin = samplePath(mainPts, f.t);
      const subAngle = origin.angle + f.side * f.spread;
      const subLen = primaryLen * f.lenFactor * (0.85 + hash01(`sub_${b.index}_${fIdx}`) * 0.3);
      const subPts = buildFilamentPath(
        origin.x,
        origin.y,
        subAngle,
        subLen,
        hash01(`curve_${b.index}_${fIdx}`),
        9
      );
      filaments.push({
        pts: subPts,
        widthStart: b.isAxon ? 3.2 : Math.max(2.2, 7.2 * (1 - f.t * 0.55)),
        widthEnd: 0.75,
        isAxon: b.isAxon,
        tier: 2,
        branchIndex: b.index,
        hasPulse: fIdx % 2 === 0,
      });
      subBranches.push(subPts);

      // Tiny tertiary dendritic twigs to give that unmistakable brain-cell silhouette.
      const twigCount = isSparse ? 2 : 2;
      for (let tw = 0; tw < twigCount; tw += 1) {
        const tt = 0.42 + tw * 0.32;
        const twOrigin = samplePath(subPts, tt);
        const twSide = tw % 2 === 0 ? -f.side : f.side;
        const twAngle = twOrigin.angle + twSide * (0.45 + hash01(`twa_${b.index}_${fIdx}_${tw}`) * 0.35);
        const twLen = subLen * (0.34 + hash01(`twl_${b.index}_${fIdx}_${tw}`) * 0.22);
        const twPts = buildFilamentPath(
          twOrigin.x,
          twOrigin.y,
          twAngle,
          twLen,
          hash01(`twc_${b.index}_${fIdx}_${tw}`),
          5
        );
        filaments.push({
          pts: twPts,
          widthStart: 1.55,
          widthEnd: 0.45,
          isAxon: b.isAxon,
          tier: 3,
          branchIndex: b.index,
          hasPulse: false,
        });
      }
    });

    // Place structural locations right along the major dendrite spine (like synaptic hubs).
    b.locations.forEach((loc, i) => {
      const t = b.locations.length === 1
        ? 0.42
        : 0.26 + (i / Math.max(1, b.locations.length - 1)) * 0.58;
      const pt = samplePath(mainPts, t);
      const jitter = (hash01(`lj_${loc.id}`) - 0.5) * 18;
      const nx = pt.x + Math.cos(pt.angle + Math.PI * 0.5) * jitter;
      const ny = pt.y + Math.sin(pt.angle + Math.PI * 0.5) * jitter;
      placedNodes.push({ ...loc, x: nx, y: ny });
    });

    // Place living individuals like glowing synaptic buds / dendritic spines along main + secondary branches!
    b.people.forEach((person, i) => {
      const useSub = subBranches.length > 0 && (isSparse ? i >= 0 : i >= 1);
      if (useSub) {
        const subPts = subBranches[i % subBranches.length];
        const ring = Math.floor(i / subBranches.length);
        const t = Math.min(0.96, 0.25 + ((ring * 0.31 + hash01(`pt_${person.id}`) * 0.24) % 0.72));
        const pt = samplePath(subPts, t);
        const side = hash01(`ps_${person.id}`) > 0.5 ? 1 : -1;
        const offset = (isSparse ? 10 : 12 + ring * 13) * side;
        placedNodes.push({
          ...person,
          x: pt.x + Math.cos(pt.angle + Math.PI * 0.5) * offset,
          y: pt.y + Math.sin(pt.angle + Math.PI * 0.5) * offset,
        });
      } else {
        const t = 0.28 + ((i * 0.22 + hash01(`pm_${person.id}`) * 0.14) % 0.62);
        const pt = samplePath(mainPts, t);
        const side = i % 2 === 0 ? 1 : -1;
        const offset = (14 + hash01(`po_${person.id}`) * 14) * side;
        placedNodes.push({
          ...person,
          x: pt.x + Math.cos(pt.angle + Math.PI * 0.5) * offset,
          y: pt.y + Math.sin(pt.angle + Math.PI * 0.5) * offset,
        });
      }
    });
  });

  // Gentle collision separation so close people nodes never overlap into one blob.
  const minGap = isSparse ? 22 : 17;
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 1; i < placedNodes.length; i += 1) {
      const a = placedNodes[i];
      for (let j = i + 1; j < placedNodes.length; j += 1) {
        const b = placedNodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        if (dist < minGap) {
          const push = (minGap - dist) * 0.45;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }
  }

  // Keep nodes comfortably outside the soma nucleus core.
  for (let i = 1; i < placedNodes.length; i += 1) {
    const n = placedNodes[i];
    const d = Math.hypot(n.x, n.y) || 0.01;
    const minFromCore = somaRadius + 22;
    if (d < minFromCore) {
      n.x = (n.x / d) * minFromCore;
      n.y = (n.y / d) * minFromCore;
    }
  }

  const nextPositions = new Map();
  const nodeMap = new Map();
  for (let i = 0; i < placedNodes.length; i += 1) {
    const n = placedNodes[i];
    nextPositions.set(n.id, { x: n.x, y: n.y });
    nodeMap.set(n.id, n);
  }

  const somaOutline = buildSomaOutline(somaRadius, somaAnchors);

  // Subtle background ambient distant-neuron constellation (atmospheric depth).
  const ambientFilaments = buildAmbientNeurons(isSparse ? 5 : 7);

  return {
    nodes: placedNodes,
    nodeMap,
    positions: nextPositions,
    neuronSkeleton: {
      somaRadius,
      somaOutline,
      somaAnchors,
      filaments,
      myelinSegments,
      ambientFilaments,
      isSparse,
      nodeCount: placedNodes.length,
    },
  };
}

/** Builds an organic undulating cell-body membrane that flares toward each primary dendrite. */
function buildSomaOutline(somaRadius, anchors) {
  const samples = 72;
  const outline = [];
  for (let i = 0; i < samples; i += 1) {
    const a = (i / samples) * Math.PI * 2;
    let r = somaRadius + Math.sin(a * 3 + 0.4) * 3.5 + Math.cos(a * 5 - 0.8) * 2.2;
    // Flare the soma membrane smoothly outward toward every dendrite & axon root!
    for (let k = 0; k < anchors.length; k += 1) {
      let diff = Math.abs(Math.atan2(Math.sin(a - anchors[k].angle), Math.cos(a - anchors[k].angle)));
      if (diff < 0.52) {
        const pull = Math.cos((diff / 0.52) * Math.PI * 0.5);
        r += pull * pull * (anchors[k].isAxon ? 19 : 22);
      }
    }
    outline.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, angle: a });
  }
  return outline;
}

/** Very faint distant neural threads behind the hero brain cell for rich depth. */
function buildAmbientNeurons(count) {
  const bg = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + 0.42;
    const dist = 420 + (i % 3) * 95;
    const cx = Math.cos(angle) * dist;
    const cy = Math.sin(angle) * dist;
    const branches = [];
    for (let b = 0; b < 4; b += 1) {
      const ba = angle + Math.PI + (b - 1.5) * 0.95;
      branches.push(buildFilamentPath(cx, cy, ba, 120 + ((i + b) % 3) * 45, ((i * 7 + b) % 10) / 10, 8));
    }
    bg.push({ x: cx, y: cy, r: 9 + (i % 3) * 4, branches });
  }
  return bg;
}
