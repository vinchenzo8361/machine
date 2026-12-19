/**
 * Growth-stage graph layout engine powered by d3-force (math only, zero DOM).
 *
 * Small societies (Origin Era) radiate naturally like a biological neuron with
 * organic dendrite branches around the central nucleus. As nodes and cross-links
 * accumulate, d3-force clusters connected communities smoothly without jumping.
 */

import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceRadial,
  forceSimulation,
} from 'd3-force';
import { NUCLEUS_ID } from '../graph/graphBuilder.js';

export function computeNeuronLayout(nodes, edges, previousPositions = new Map()) {
  const isSparse = nodes.length <= 28;
  const branchCount = 6;

  // Seed positions along organic radial branches if node is brand new.
  const simNodes = nodes.map((n, idx) => {
    const prev = previousPositions.get(n.id);
    if (n.id === NUCLEUS_ID) {
      return { ...n, x: 0, y: 0, fx: 0, fy: 0 };
    }
    if (prev) {
      return { ...n, x: prev.x, y: prev.y };
    }
    const branch = n.branch ?? (idx % branchCount);
    const angle = (branch / branchCount) * Math.PI * 2 + ((idx % 7) - 3) * 0.14;
    const baseDist = n.kind === 'location'
      ? (isSparse ? 115 + (idx % 3) * 48 : 135 + (idx % 4) * 58)
      : (isSparse ? 165 + (idx % 4) * 46 : 200 + (idx % 5) * 44);
    return {
      ...n,
      x: Math.cos(angle) * baseDist,
      y: Math.sin(angle) * baseDist,
    };
  });

  const simLinks = edges.map((e) => ({
    source: e.source,
    target: e.target,
    strength: e.edgeType === 'core' ? 0.16 : e.isDirect ? 0.28 + (e.strength ?? 0.3) * 0.35 : 0.18,
    distance:
      e.edgeType === 'core'
        ? (isSparse ? 120 : 155)
        : e.isDirect
          ? 74 + (1 - (e.strength ?? 0.4)) * 46
          : 92,
  }));

  const sim = forceSimulation(simNodes)
    .stop()
    .force('center', forceCenter(0, 0).strength(0.02))
    .force(
      'link',
      forceLink(simLinks)
        .id((d) => d.id)
        .distance((l) => l.distance)
        .strength((l) => l.strength)
    )
    .force(
      'charge',
      forceManyBody()
        .strength((d) => (d.id === NUCLEUS_ID ? -680 : d.kind === 'location' ? -240 : -155))
        .distanceMax(520)
    )
    .force(
      'radial',
      forceRadial(
        (d) => (d.id === NUCLEUS_ID ? 0 : d.kind === 'location' ? (isSparse ? 125 : 165) : isSparse ? 195 : 240),
        0,
        0
      ).strength((d) => (d.id === NUCLEUS_ID ? 0 : isSparse ? 0.14 : 0.06))
    )
    .force(
      'collide',
      forceCollide()
        .radius((d) => (d.radius ?? 6) + (isSparse ? 16 : 12))
        .iterations(2)
    );

  // Run fixed synchronous iterations so Canvas renders immediately in a settled state.
  const iterations = previousPositions.size > 0 ? 70 : isSparse ? 140 : 160;
  for (let i = 0; i < iterations; i += 1) {
    sim.tick();
  }

  const nextPositions = new Map();
  const nodeMap = new Map();
  for (let i = 0; i < simNodes.length; i += 1) {
    const n = simNodes[i];
    nextPositions.set(n.id, { x: n.x, y: n.y });
    nodeMap.set(n.id, n);
  }

  return { nodes: simNodes, nodeMap, positions: nextPositions };
}
