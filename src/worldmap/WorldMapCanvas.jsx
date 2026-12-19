import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { LOCATION_KINDS, WORLD_HEIGHT, WORLD_WIDTH } from '../data/constants.js';
import { useWorldStore } from '../store/useWorldStore.js';

/**
 * Separate procedural 2D geographical map for The Machine.
 * Shares exact entity IDs with the neural network:
 *   - Selecting a building highlights its location & occupants
 *   - Selecting a person in the Network illuminates their home, workplace & current location here
 */
export default function WorldMapCanvas() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const cameraRef = useRef({ x: 0, y: 0, zoom: 0.92 });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, camX: 0, camY: 0 });
  const hoverIdRef = useRef(null);

  const world = useWorldStore((s) => s.world);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const selectedId = useWorldStore((s) => s.selectedId);
  const focusMapEntityId = useWorldStore((s) => s.focusMapEntityId);
  const selectEntity = useWorldStore((s) => s.selectEntity);
  const clearFocusTriggers = useWorldStore((s) => s.clearFocusTriggers);

  const [hovered, setHovered] = useState(null);

  // Center map camera when triggered from Network / Inspector ("Locate on Map").
  useEffect(() => {
    if (!focusMapEntityId || !world) return;
    const loc = world.locations[focusMapEntityId] ?? world.locations[world.people[focusMapEntityId]?.currentLocationId];
    if (loc) {
      cameraRef.current.x = (WORLD_WIDTH * 0.5 - loc.x) * 1.1;
      cameraRef.current.y = (WORLD_HEIGHT * 0.5 - loc.y) * 1.1;
      cameraRef.current.zoom = Math.max(cameraRef.current.zoom, 1.35);
    }
    clearFocusTriggers();
  }, [focusMapEntityId, world, clearFocusTriggers]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !world) return undefined;

    const ctx = canvas.getContext('2d');
    let rafId = 0;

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

    const draw = (now) => {
      const rect = container.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cam = cameraRef.current;

      // Dark blueprint terrain base.
      ctx.fillStyle = '#040b17';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w * 0.5 + cam.x, h * 0.5 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-WORLD_WIDTH * 0.5, -WORLD_HEIGHT * 0.5);

      // Subtle map frame & grid.
      ctx.fillStyle = '#071222';
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= WORLD_WIDTH; gx += 80) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, WORLD_HEIGHT);
        ctx.stroke();
      }
      for (let gy = 0; gy <= WORLD_HEIGHT; gy += 80) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(WORLD_WIDTH, gy);
        ctx.stroke();
      }

      const terrain = world.terrain;
      if (terrain) {
        // Elevation contour hills.
        terrain.hills.forEach((hill) => {
          for (let r = hill.rings; r >= 1; r -= 1) {
            const scale = r / hill.rings;
            ctx.save();
            ctx.translate(hill.x, hill.y);
            ctx.rotate(hill.rotation);
            ctx.strokeStyle = `rgba(56, 189, 248, ${0.06 + (1 - scale) * 0.05})`;
            ctx.fillStyle = `rgba(14, 116, 144, ${0.02 + (1 - scale) * 0.02})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(0, 0, hill.rx * scale, hill.ry * scale, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        });

        // Forest groves.
        terrain.forests.forEach((grove) => {
          grove.trees.forEach((tree) => {
            ctx.fillStyle = 'rgba(20, 83, 72, 0.58)';
            ctx.beginPath();
            ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
            ctx.fill();
          });
        });

        // Lake.
        ctx.save();
        ctx.translate(terrain.lake.x, terrain.lake.y);
        ctx.rotate(terrain.lake.rotation);
        ctx.fillStyle = 'rgba(12, 74, 110, 0.65)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, terrain.lake.rx, terrain.lake.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Winding river.
        const drawRiver = (width, color) => {
          ctx.beginPath();
          terrain.riverPoints.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
        };
        drawRiver(38, 'rgba(14, 116, 144, 0.2)');
        drawRiver(24, 'rgba(12, 74, 110, 0.85)');
        drawRiver(10, 'rgba(56, 189, 248, 0.2)');

        // Show districts & roads more prominently in Modern Era (or once settled).
        const locCount = Object.keys(world.locations).length;
        if (world.startMode === 'modern' || locCount >= 10) {
          terrain.roads.forEach((road) => {
            ctx.strokeStyle = road.isBridge ? 'rgba(186, 230, 253, 0.5)' : 'rgba(148, 163, 184, 0.26)';
            ctx.lineWidth = road.isBridge ? 6 : 3.2;
            ctx.beginPath();
            ctx.moveTo(road.from.x, road.from.y);
            ctx.lineTo(road.to.x, road.to.y);
            ctx.stroke();
          });

          terrain.districts.forEach((d) => {
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
            ctx.setLineDash([5, 6]);
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = '600 11px "Inter", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(125, 211, 252, 0.46)';
            ctx.fillText(d.name.toUpperCase(), d.x, d.y - d.r + 16);
            ctx.restore();
          });
        } else {
          ctx.font = '600 12px "Inter", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
          ctx.fillText('FIRST CROSSING SETTLEMENT', terrain.bridge.x, terrain.bridge.y - 165);
        }
      }

      // Count current occupants per location.
      const occupantCounts = new Map();
      const people = Object.values(world.people);
      for (let i = 0; i < people.length; i += 1) {
        const p = people[i];
        if (!p.alive || !p.currentLocationId) continue;
        occupantCounts.set(p.currentLocationId, (occupantCounts.get(p.currentLocationId) ?? 0) + 1);
      }

      // Determine locations related to a selected person.
      const selectedPerson = selectedId ? world.people[selectedId] : null;
      const relatedLocs = new Set();
      if (selectedPerson) {
        if (selectedPerson.residenceId) relatedLocs.add(selectedPerson.residenceId);
        if (selectedPerson.workplaceId) relatedLocs.add(selectedPerson.workplaceId);
        if (selectedPerson.currentLocationId) relatedLocs.add(selectedPerson.currentLocationId);
        (selectedPerson.frequentLocationIds ?? []).forEach((id) => relatedLocs.add(id));
      }

      // Draw subtle lines connecting home -> workplace -> current location for selected person.
      if (selectedPerson) {
        const home = world.locations[selectedPerson.residenceId];
        const work = world.locations[selectedPerson.workplaceId];
        const curr = world.locations[selectedPerson.currentLocationId];
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        if (home && work) {
          ctx.beginPath();
          ctx.moveTo(home.x, home.y);
          ctx.lineTo(work.x, work.y);
          ctx.stroke();
        }
        if (curr && curr !== home && curr !== work && home) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
          ctx.beginPath();
          ctx.moveTo(home.x, home.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw location buildings / landmarks.
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.003);
      const locs = Object.values(world.locations);
      locs.forEach((loc) => {
        const meta = LOCATION_KINDS[loc.locationKind] ?? { color: '#38bdf8', label: 'Location' };
        const occ = occupantCounts.get(loc.id) ?? 0;
        const isSelected = loc.id === selectedId;
        const isHovered = loc.id === hoverIdRef.current;
        const isRelated = relatedLocs.has(loc.id);
        const isCurrentForPerson = selectedPerson?.currentLocationId === loc.id;
        const size = loc.locationKind === 'residence' ? 8 : 11;

        ctx.save();
        if (isSelected || isCurrentForPerson || isRelated) {
          ctx.strokeStyle = isCurrentForPerson ? 'rgba(251, 191, 36, 0.85)' : 'rgba(56, 189, 248, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(loc.x, loc.y, size + 6 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Glow intensity reflects live occupancy.
        if (occ > 0 || isSelected || isHovered) {
          const glow = ctx.createRadialGradient(loc.x, loc.y, 1, loc.x, loc.y, size * 2.7);
          glow.addColorStop(0, `${meta.color}${occ > 0 ? '66' : '44'}`);
          glow.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(loc.x, loc.y, size * 2.7, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = isSelected ? '#f8fafc' : meta.color;
        ctx.strokeStyle = '#040a16';
        ctx.lineWidth = 1.6;
        if (loc.locationKind === 'residence') {
          ctx.fillRect(loc.x - size * 0.7, loc.y - size * 0.7, size * 1.4, size * 1.4);
          ctx.strokeRect(loc.x - size * 0.7, loc.y - size * 0.7, size * 1.4, size * 1.4);
        } else {
          ctx.beginPath();
          ctx.arc(loc.x, loc.y, size * 0.75, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (occ > 0) {
          ctx.font = '700 9px "Inter", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#020617';
          ctx.fillText(String(occ), loc.x, loc.y + 0.5);
        }

        if (isSelected || isHovered || isRelated || loc.locationKind !== 'residence' || cam.zoom > 1.35) {
          ctx.font = isSelected || isHovered ? '600 11px "Inter", system-ui, sans-serif' : '500 9.5px "Inter", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isSelected || isRelated ? '#f8fafc' : 'rgba(226, 232, 240, 0.8)';
          ctx.fillText(loc.name, loc.x, loc.y + size + 3);
        }

        ctx.restore();
      });

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [world, selectedId, tickVersion]);

  const screenToMap = (clientX, clientY) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const cam = cameraRef.current;
    return {
      x: (clientX - rect.left - rect.width * 0.5 - cam.x) / cam.zoom + WORLD_WIDTH * 0.5,
      y: (clientY - rect.top - rect.height * 0.5 - cam.y) / cam.zoom + WORLD_HEIGHT * 0.5,
    };
  };

  const findLocAt = (mx, my) => {
    if (!world) return null;
    for (const loc of Object.values(world.locations)) {
      if (Math.hypot(mx - loc.x, my - loc.y) <= 16) return loc;
    }
    return null;
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const cam = cameraRef.current;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    cam.zoom = Math.max(0.55, Math.min(3.2, cam.zoom * factor));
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
    const pt = screenToMap(e.clientX, e.clientY);
    const loc = findLocAt(pt.x, pt.y);
    hoverIdRef.current = loc?.id ?? null;
    if (loc) {
      const occ = Object.values(world.people).filter((p) => p.alive && p.currentLocationId === loc.id).length;
      setHovered({
        label: loc.name,
        sub: `${LOCATION_KINDS[loc.locationKind]?.label ?? 'Location'} · ${loc.district} · ${occ} here`,
        x: e.clientX,
        y: e.clientY,
      });
    } else {
      setHovered(null);
    }
  };

  const handlePointerUp = (e) => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (wasClick) {
      const pt = screenToMap(e.clientX, e.clientY);
      const loc = findLocAt(pt.x, pt.y);
      selectEntity(loc?.id ?? null);
    }
  };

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
          setHovered(null);
        }}
      />

      <div className="canvas-overlay top-left">
        <div className="map-badge">
          {world?.name} — Geographical Surface View
        </div>
      </div>

      <div className="canvas-overlay bottom-left legend-box">
        <span className="legend-item"><i className="dot" style={{ background: '#34d399' }} /> Residence</span>
        <span className="legend-item"><i className="dot" style={{ background: '#38bdf8' }} /> Café</span>
        <span className="legend-item"><i className="dot" style={{ background: '#818cf8' }} /> Workplace</span>
        <span className="legend-item"><i className="dot" style={{ background: '#fb923c' }} /> Market</span>
        <span className="legend-item"><i className="dot" style={{ background: '#4ade80' }} /> Park</span>
      </div>

      <div className="canvas-overlay bottom-right zoom-controls">
        <button type="button" className="icon-btn" onClick={() => { cameraRef.current.zoom = Math.min(3.2, cameraRef.current.zoom * 1.2); }} aria-label="Zoom in">
          <Plus size={15} />
        </button>
        <button type="button" className="icon-btn" onClick={() => { cameraRef.current.zoom = Math.max(0.55, cameraRef.current.zoom * 0.82); }} aria-label="Zoom out">
          <Minus size={15} />
        </button>
        <button type="button" className="icon-btn" onClick={() => { cameraRef.current = { x: 0, y: 0, zoom: 0.92 }; }} aria-label="Reset map view">
          <RotateCcw size={14} />
        </button>
      </div>

      {hovered && (
        <div className="canvas-tooltip" style={{ left: Math.min(window.innerWidth - 240, hovered.x + 14), top: hovered.y + 14 }}>
          <div className="tooltip-title">{hovered.label}</div>
          <div className="tooltip-sub">{hovered.sub}</div>
        </div>
      )}
    </div>
  );
}
