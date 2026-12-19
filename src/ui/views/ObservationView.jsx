import React, { useMemo, useState } from 'react';
import { EVENT_SEVERITY } from '../../data/constants.js';
import { getEntityById } from '../../graph/pathfinder.js';
import { formatSimDateTime } from '../../simulation/timeUtils.js';
import { useWorldStore } from '../../store/useWorldStore.js';

export default function ObservationView() {
  const world = useWorldStore((s) => s.world);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const selectEntity = useWorldStore((s) => s.selectEntity);

  const [severityFilter, setSeverityFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(25);

  void tickVersion;
  const filteredEvents = useMemo(() => {
    if (!world) return [];
    return world.events.filter((e) => severityFilter === 'all' || e.severity === severityFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, tickVersion, severityFilter]);

  if (!world) return null;

  return (
    <section className="view-page scroller" aria-label="Observation feed">
      <div className="view-header">
        <div>
          <h1 className="view-title">Observation Feed</h1>
          <p className="view-desc">
            Selective log of meaningful developments across {world.name}. Every entry displays its recorded simulation causes.
          </p>
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip ${severityFilter === 'all' ? 'active' : ''}`}
            onClick={() => setSeverityFilter('all')}
          >
            All
          </button>
          {Object.entries(EVENT_SEVERITY).map(([key, info]) => (
            <button
              key={key}
              type="button"
              className={`chip ${severityFilter === key ? 'active' : ''}`}
              onClick={() => setSeverityFilter(key)}
            >
              {info.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card-list">
        {filteredEvents.slice(0, visibleCount).map((evt) => {
          const dt = formatSimDateTime(evt.tick, world.startYear);
          return (
            <article key={evt.id} className="feed-card">
              <div className="feed-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className={`badge ${evt.severity}`}>{EVENT_SEVERITY[evt.severity]?.label ?? evt.severity}</span>
                  <span className="feed-title">{evt.title}</span>
                </div>
                <span className="feed-date">{dt.date} · {dt.time}</span>
              </div>
              <p className="feed-summary">{evt.summary}</p>
              {evt.entityIds?.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: '0.74rem' }}>
                  {evt.entityIds.map((id) => {
                    const ent = getEntityById(world, id);
                    if (!ent) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        className="entity-link"
                        onClick={() => selectEntity(id, { switchTab: 'network', focusNetwork: true })}
                      >
                        ↗ {ent.name}
                      </button>
                    );
                  })}
                </div>
              )}
              {evt.causes?.length > 0 && (
                <div className="feed-causes">
                  {evt.causes.map((c, idx) => (
                    <span key={idx}>cause: {c.detail}</span>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {filteredEvents.length > visibleCount && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button type="button" className="btn" onClick={() => setVisibleCount((c) => c + 25)}>
            Load more events ({filteredEvents.length - visibleCount} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
