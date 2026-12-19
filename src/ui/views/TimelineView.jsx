import React, { useMemo } from 'react';
import { HISTORICAL_ERAS, MAX_LIVING_POPULATION } from '../../data/constants.js';
import { computeWorldStats } from '../../graph/graphBuilder.js';
import { formatSimDate, getEraForYear, tickToDateParts } from '../../simulation/timeUtils.js';
import { useWorldStore } from '../../store/useWorldStore.js';

export default function TimelineView() {
  const world = useWorldStore((s) => s.world);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const selectEntity = useWorldStore((s) => s.selectEntity);

  void tickVersion;
  const stats = useMemo(() => (world ? computeWorldStats(world) : null), [world, tickVersion]);

  if (!world || !stats) return null;

  const currentParts = tickToDateParts(world.currentTick, world.startYear);
  const activeEra = getEraForYear(currentParts.year);
  const milestones = world.events.filter((e) => e.severity === 'milestone' || e.severity === 'world').slice(0, 20);
  const snaps = world.snapshots ?? [];

  // Build simple inline SVG polyline for living population history.
  const chartW = 680;
  const chartH = 160;
  const pad = 24;
  const maxPop = Math.max(MAX_LIVING_POPULATION, ...snaps.map((s) => s.living), 10);
  const points = snaps.map((s, idx) => {
    const x = snaps.length <= 1 ? chartW * 0.5 : pad + (idx / (snaps.length - 1)) * (chartW - pad * 2);
    const y = chartH - pad - (s.living / maxPop) * (chartH - pad * 2);
    return { x, y, s };
  });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <section className="view-page scroller" aria-label="Historical timeline">
      <div className="view-header">
        <div>
          <h1 className="view-title">Society Timeline & Overview</h1>
          <p className="view-desc">
            All metrics are computed live from simulation data · Era: {activeEra.label} · Year {currentParts.year}
          </p>
        </div>
        <span className="badge milestone">Seed: {world.seed}</span>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Living Population</div>
          <div className="stat-value">{stats.livingPopulation} <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>/ {MAX_LIVING_POPULATION}</span></div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total Historical</div>
          <div className="stat-value">{stats.totalHistoricalPopulation}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Families</div>
          <div className="stat-value">{stats.families}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active Relationships</div>
          <div className="stat-value">{stats.activeRelationships}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Friendships</div>
          <div className="stat-value">{stats.friendships}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Locations & Places</div>
          <div className="stat-value">{stats.locations}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Workplaces</div>
          <div className="stat-value">{stats.workplaces}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Organizations</div>
          <div className="stat-value">{stats.organizations}</div>
        </div>
      </div>

      <div className="section-card">
        <div className="section-label">Historical Progression</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {HISTORICAL_ERAS.map((era) => {
            const reached = currentParts.year >= era.minYear;
            const current = activeEra.id === era.id;
            return (
              <div
                key={era.id}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: `1px solid ${current ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                  background: current ? 'rgba(14,165,233,0.18)' : reached ? 'rgba(56,189,248,0.06)' : 'rgba(2,6,23,0.4)',
                  opacity: reached ? 1 : 0.45,
                  fontSize: '0.74rem',
                }}
              >
                <div style={{ fontWeight: 600 }}>{era.label}</div>
                <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  Yr {era.minYear}{era.maxYear > 9000 ? '+' : `–${era.maxYear}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="section-card">
        <div className="section-label">Population Evolution</div>
        <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: '100%', maxWidth: 720, height: 'auto' }}>
          <line x1={pad} y1={chartH - pad} x2={chartW - pad} y2={chartH - pad} stroke="rgba(56,189,248,0.22)" />
          <line x1={pad} y1={pad} x2={pad} y2={chartH - pad} stroke="rgba(56,189,248,0.22)" />
          {points.length > 1 && (
            <polyline fill="none" stroke="#38bdf8" strokeWidth="2.4" points={polyline} />
          )}
          {points.map((p, idx) => (
            <g key={idx}>
              <circle cx={p.x} cy={p.y} r="4" fill="#e0f2fe" stroke="#0ea5e9" strokeWidth="2" />
              <text x={p.x} y={chartH - 6} fontSize="10" fill="#6c84a3" textAnchor="middle">
                {p.s.year}
              </text>
              <text x={p.x} y={p.y - 9} fontSize="10" fill="#bae6fd" textAnchor="middle">
                {p.s.living}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <div className="section-card">
        <div className="section-label">Recorded Milestones & World Events</div>
        <div className="card-list">
          {milestones.map((m) => (
            <div key={m.id} className="feed-card" style={{ background: 'rgba(8,18,36,0.6)' }}>
              <div className="feed-top">
                <span className="feed-title">{m.title}</span>
                <span className="feed-date">{formatSimDate(m.tick, world.startYear)}</span>
              </div>
              <p className="feed-summary">{m.summary}</p>
              {m.locationId && world.locations[m.locationId] && (
                <button type="button" className="entity-link" style={{ fontSize: '0.73rem' }} onClick={() => selectEntity(m.locationId, { switchTab: 'world', focusMap: true })}>
                  ↗ Locate {world.locations[m.locationId].name}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
