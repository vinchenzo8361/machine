import React, { useMemo, useState } from 'react';
import { computeAgeYears } from '../../data/schemas.js';
import { useWorldStore } from '../../store/useWorldStore.js';

export default function IndividualsView() {
  const world = useWorldStore((s) => s.world);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const selectedId = useWorldStore((s) => s.selectedId);
  const selectEntity = useWorldStore((s) => s.selectEntity);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | living | deceased
  const [visibleCount, setVisibleCount] = useState(24);

  void tickVersion;
  const people = useMemo(() => {
    if (!world) return [];
    const q = query.trim().toLowerCase();
    return Object.values(world.people)
      .filter((p) => {
        if (statusFilter === 'living' && !p.alive) return false;
        if (statusFilter === 'deceased' && p.alive) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.occupation.toLowerCase().includes(q) ||
          (world.families[p.familyId]?.name ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.alive) - Number(a.alive) || a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, tickVersion, query, statusFilter]);

  if (!world) return null;

  return (
    <section className="view-page scroller" aria-label="Individuals directory">
      <div className="view-header">
        <div>
          <h1 className="view-title">Individuals & Families</h1>
          <p className="view-desc">
            {people.length} matching records across living and historical generations. Click any individual to inspect relationships and traits.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <input
            type="search"
            className="search-input"
            placeholder="Search name, job, family..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="chip-row">
            {['all', 'living', 'deceased'].map((st) => (
              <button
                key={st}
                type="button"
                className={`chip ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="person-grid">
        {people.slice(0, visibleCount).map((p) => {
          const age = computeAgeYears(p, world.currentTick);
          const fam = world.families[p.familyId]?.name ?? 'Unassigned';
          const loc = world.locations[p.currentLocationId]?.name;
          return (
            <button
              key={p.id}
              type="button"
              className={`person-card ${selectedId === p.id ? 'selected' : ''}`}
              onClick={() => selectEntity(p.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="person-card-name">{p.name}</span>
                <span className={`badge ${p.alive ? '' : 'deceased'}`}>
                  {p.alive ? `Age ${age}` : `† ${age}`}
                </span>
              </div>
              <div className="person-card-meta">{p.occupation} · {fam}</div>
              <div className="person-card-meta" style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                {p.alive ? `${p.currentActivity}${loc ? ` @ ${loc}` : ''}` : `Archived · Gen ${p.generation}`}
              </div>
            </button>
          );
        })}
      </div>

      {people.length > visibleCount && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button type="button" className="btn" onClick={() => setVisibleCount((c) => c + 24)}>
            Lazy-load next batch ({people.length - visibleCount} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
