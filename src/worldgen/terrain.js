/**
 * Deterministic procedural 2D terrain foundation for the geographical world.
 * Generates river centerline, lake, forest zones, elevation contours, and road segments.
 * Shared across all views so every building sits on valid ground.
 */

import { WORLD_HEIGHT, WORLD_WIDTH } from '../data/constants.js';
import { createRng } from '../data/rng.js';

export function generateTerrain(seed) {
  const rng = createRng(`${seed}_terrain`);

  // Gentle winding river flowing west-to-east across the valley.
  const riverPoints = [];
  const riverBaseY = rng.float(WORLD_HEIGHT * 0.44, WORLD_HEIGHT * 0.58);
  const phase1 = rng.float(0, Math.PI * 2);
  const phase2 = rng.float(0, Math.PI * 2);
  const steps = 32;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = -20 + t * (WORLD_WIDTH + 40);
    const y =
      riverBaseY +
      Math.sin(t * Math.PI * 2.1 + phase1) * 58 +
      Math.sin(t * Math.PI * 4.7 + phase2) * 20;
    riverPoints.push({ x, y });
  }

  // Secondary lake connected off the valley edge.
  const lake = {
    x: rng.float(WORLD_WIDTH * 0.72, WORLD_WIDTH * 0.84),
    y: riverBaseY + rng.float(-105, 95),
    rx: rng.float(68, 92),
    ry: rng.float(40, 56),
    rotation: rng.float(-0.35, 0.35),
  };

  // Forest groves scattered along outer ridges and riverbanks.
  const forests = [];
  for (let i = 0; i < 16; i += 1) {
    const fx = rng.float(70, WORLD_WIDTH - 70);
    const fy = rng.float(60, WORLD_HEIGHT - 60);
    const r = rng.float(42, 95);
    const ryDist = Math.abs(fy - sampleRiverY(riverPoints, fx));
    if (ryDist < 42) continue;
    const trees = [];
    const treeCount = Math.floor(rng.float(10, 22));
    for (let j = 0; j < treeCount; j += 1) {
      const a = rng.float(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * r;
      trees.push({
        x: fx + Math.cos(a) * d,
        y: fy + Math.sin(a) * d,
        r: rng.float(3, 7),
      });
    }
    forests.push({ x: fx, y: fy, r, trees });
  }

  // Subtle topographic hill contours.
  const hills = [];
  for (let i = 0; i < 8; i += 1) {
    hills.push({
      x: rng.float(80, WORLD_WIDTH - 80),
      y: rng.float(70, WORLD_HEIGHT - 70),
      rx: rng.float(80, 175),
      ry: rng.float(50, 115),
      rotation: rng.float(-0.7, 0.7),
      rings: rng.int(2, 4),
    });
  }

  // District anchors around the river crossing.
  const bridgeX = WORLD_WIDTH * 0.48 + rng.float(-40, 40);
  const bridgeY = sampleRiverY(riverPoints, bridgeX);
  const districts = [
    { name: 'Meridian Quarter', x: bridgeX - 10, y: bridgeY - 125, r: 120 },
    { name: 'Alder Bend', x: bridgeX - 230, y: bridgeY - 80, r: 115 },
    { name: 'Northgate', x: bridgeX + 200, y: bridgeY - 140, r: 110 },
    { name: 'Riverfront', x: bridgeX + 40, y: bridgeY + 100, r: 120 },
    { name: 'Glassworks', x: bridgeX - 205, y: bridgeY + 135, r: 105 },
    { name: 'Oakhollow', x: bridgeX + 245, y: bridgeY + 125, r: 115 },
  ];

  // Main arterial roads connecting districts across the bridge.
  const roads = [
    { from: districts[0], to: districts[3], isBridge: true },
    { from: districts[0], to: districts[1] },
    { from: districts[0], to: districts[2] },
    { from: districts[3], to: districts[4] },
    { from: districts[3], to: districts[5] },
    { from: districts[1], to: districts[4] },
    { from: districts[2], to: districts[5] },
  ];

  return { riverPoints, lake, forests, hills, districts, roads, bridge: { x: bridgeX, y: bridgeY } };
}

export function sampleRiverY(riverPoints, x) {
  for (let i = 0; i < riverPoints.length - 1; i += 1) {
    const a = riverPoints[i];
    const b = riverPoints[i + 1];
    if (x >= a.x && x <= b.x) {
      const t = (x - a.x) / Math.max(1, b.x - a.x);
      return a.y + (b.y - a.y) * t;
    }
  }
  return WORLD_HEIGHT * 0.5;
}
