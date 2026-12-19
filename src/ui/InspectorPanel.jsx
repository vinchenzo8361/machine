import React, { useMemo, useState } from 'react';
import { Crosshair, Globe2, Network, Route, X } from 'lucide-react';
import { LOCATION_KINDS, RELATIONSHIP_TYPES } from '../data/constants.js';
import { computeAgeYears } from '../data/schemas.js';
import { getEntityById, getIndirectLocationPeers } from '../graph/pathfinder.js';
import { formatSimDate } from '../simulation/timeUtils.js';
import { useWorldStore } from '../store/useWorldStore.js';

/**
 * Contextual entity inspector shared across Network, World Map, and content views.
 * Shows a concise summary by default and lazily expands personality/memories on demand.
 */
export default function InspectorPanel() {
  const world = useWorldStore((s) => s.world);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const selectedId = useWorldStore((s) => s.selectedId);
  const pathStartId = useWorldStore((s) => s.pathStartId);
  const activePath = useWorldStore((s) => s.activePath);
  const selectEntity = useWorldStore((s) => s.selectEntity);
  const setPathStart = useWorldStore((s) => s.setPathStart);
  const setPathTarget = useWorldStore((s) => s.setPathTarget);
  const clearPath = useWorldStore((s) => s.clearPath);

  const [expanded, setExpanded] = useState(false);

  void tickVersion;
  const entity = world && selectedId ? getEntityById(world, selectedId) : null;

  const indirectPeers = useMemo(() => {
    if (!world || !entity || entity.kind !== 'person') return [];
    return getIndirectLocationPeers(world, entity.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, entity?.id, tickVersion]);

  if (!world || !entity) return null;

  const isPerson = entity.kind === 'person';
  const isLocation = entity.kind === 'location';

  const directRels = isPerson
    ? Object.values(world.relationships)
        .filter((r) => r.sourceId === entity.id || r.targetId === entity.id)
        .sort((a, b) => Number(b.active) - Number(a.active) || b.strength - a.strength)
    : [];

  const occupants = isLocation
    ? Object.values(world.people).filter((p) => p.alive && p.currentLocationId === entity.id)
    : [];

  const residents = isLocation
    ? Object.values(world.people).filter((p) => p.residenceId === entity.id)
    : [];

  const staff = isLocation
    ? Object.values(world.people).filter((p) => p.workplaceId === entity.id)
    : [];

  return (
    <aside className="inspector" aria-label="Selected entity inspector">
      <div className="inspector-header">
        <div>
          <div className="inspector-kicker">
            {isPerson ? (entity.alive ? 'Living Entity' : 'Historical Record') : `${LOCATION_KINDS[entity.locationKind]?.label ?? entity.kind} Entity`}
          </div>
          <h2 className="inspector-title">{entity.name}</h2>
          <div className="inspector-sub">
            {isPerson
              ? `${entity.occupation} · Age ${computeAgeYears(entity, world.currentTick)}${entity.alive ? ` · ${entity.currentActivity}` : ' (Deceased)'}`
              : `${entity.district} · Est. ${formatSimDate(entity.builtTick ?? 0, world.startYear)}`}
          </div>
        </div>
        <button type="button" className="icon-btn" onClick={() => selectEntity(null)} aria-label="Close inspector">
          <X size={15} />
        </button>
      </div>

      <div className="inspector-body scroller">
        <div className="action-row">
          <button
            type="button"
            className="btn"
            onClick={() => selectEntity(entity.id, { switchTab: 'network', focusNetwork: true })}
          >
            <Network size={13} /> Network
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => selectEntity(entity.id, { switchTab: 'world', focusMap: true })}
          >
            <Globe2 size={13} /> Locate on Map
          </button>
          {pathStartId && pathStartId !== entity.id ? (
            <button type="button" className="btn primary" onClick={() => setPathTarget(entity.id)}>
              <Route size={13} /> Find Path Here
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setPathStart(entity.id)}>
              <Crosshair size={13} /> Start Path
            </button>
          )}
        </div>

        {activePath && (
          <div className="section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="section-label">Discovered Path ({activePath.steps.length} hops)</span>
              <button type="button" className="entity-link" style={{ fontSize: '0.7rem' }} onClick={clearPath}>
                Clear
              </button>
            </div>
            <div className="rel-list">
              {activePath.steps.map((step, idx) => {
                const a = getEntityById(world, step.from);
                const b = getEntityById(world, step.to);
                return (
                  <div key={`${step.from}_${step.to}_${idx}`} className="rel-row" style={{ fontSize: '0.71rem' }}>
                    <span>{a?.name ?? step.from}</span>
                    <span className="badge">{step.label}</span>
                    <span>{b?.name ?? step.to}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isPerson && (
          <>
            <div className="section-card">
              <div className="section-label">Identity & Location</div>
              <div className="kv-grid">
                <span className="kv-key">Born</span>
                <span className="kv-val">{formatSimDate(entity.birthTick, world.startYear)}</span>
                {!entity.alive && entity.deathTick !== null && (
                  <>
                    <span className="kv-key">Deceased</span>
                    <span className="kv-val">{formatSimDate(entity.deathTick, world.startYear)}</span>
                  </>
                )}
                <span className="kv-key">Residence</span>
                <span className="kv-val">
                  {entity.residenceId && world.locations[entity.residenceId] ? (
                    <button type="button" className="entity-link" onClick={() => selectEntity(entity.residenceId)}>
                      {world.locations[entity.residenceId].name}
                    </button>
                  ) : '—'}
                </span>
                <span className="kv-key">Workplace</span>
                <span className="kv-val">
                  {entity.workplaceId && world.locations[entity.workplaceId] ? (
                    <button type="button" className="entity-link" onClick={() => selectEntity(entity.workplaceId)}>
                      {world.locations[entity.workplaceId].name}
                    </button>
                  ) : '—'}
                </span>
                {entity.alive && (
                  <>
                    <span className="kv-key">Currently</span>
                    <span className="kv-val">
                      {entity.currentLocationId && world.locations[entity.currentLocationId] ? (
                        <button type="button" className="entity-link" onClick={() => selectEntity(entity.currentLocationId)}>
                          {world.locations[entity.currentLocationId].name}
                        </button>
                      ) : '—'}
                    </span>
                  </>
                )}
                <span className="kv-key">Family</span>
                <span className="kv-val">{world.families[entity.familyId]?.name ?? '—'}</span>
                <span className="kv-key">Generation</span>
                <span className="kv-val">Gen {entity.generation}</span>
              </div>
            </div>

            <div className="section-card">
              <div className="section-label">Direct Relationships ({directRels.length})</div>
              {directRels.length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No direct ties recorded yet.</div>
              ) : (
                <div className="rel-list">
                  {directRels.slice(0, expanded ? 30 : 8).map((rel) => {
                    const otherId = rel.sourceId === entity.id ? rel.targetId : rel.sourceId;
                    const other = world.people[otherId];
                    if (!other) return null;
                    const typeInfo = RELATIONSHIP_TYPES[rel.type] ?? { label: rel.type };
                    return (
                      <div key={rel.id} className="rel-row">
                        <button type="button" className="entity-link" onClick={() => selectEntity(other.id)}>
                          {other.name}{other.alive ? '' : ' †'}
                        </button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="badge">{typeInfo.label}</span>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            {Math.round(rel.strength * 100)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {indirectPeers.length > 0 && (
              <div className="section-card">
                <div className="section-label">Indirect Shared-Place Links</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                  No direct tie yet, but overlapping locations:
                </div>
                <div className="rel-list">
                  {indirectPeers.slice(0, expanded ? 12 : 4).map(({ person, sharedLocations }) => (
                    <div key={person.id} className="rel-row">
                      <button type="button" className="entity-link" onClick={() => selectEntity(person.id)}>
                        {person.name}
                      </button>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', textAlign: 'right' }}>
                        via {sharedLocations[0]?.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button type="button" className="btn" onClick={() => setExpanded((v) => !v)}>
              {expanded ? 'Hide Deep Profile' : 'Load Deep Profile (Traits, Hobbies & Memories)'}
            </button>

            {expanded && (
              <>
                <div className="section-card">
                  <div className="section-label">Personality Profile</div>
                  {Object.entries(entity.personality).map(([trait, val]) => (
                    <div key={trait} className="trait-bar">
                      <span style={{ color: 'var(--text-secondary)', textTransform: 'capitalize' }}>{trait}</span>
                      <div className="trait-track">
                        <div className="trait-fill" style={{ width: `${Math.round(val * 100)}%` }} />
                      </div>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', textAlign: 'right' }}>
                        {Math.round(val * 100)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="section-card">
                  <div className="section-label">Interests & Aspiration</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {(entity.hobbies ?? []).map((h) => (
                      <span key={h} className="badge">{h}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    Goal: {entity.aspiration}
                  </div>
                </div>

                <div className="section-card">
                  <div className="section-label">Memories ({entity.memories?.length ?? 0})</div>
                  {(entity.memories ?? []).slice(0, 8).map((mem, idx) => (
                    <div key={`${mem.tick}_${idx}`} style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginRight: 6 }}>
                        {formatSimDate(mem.tick, world.startYear)}:
                      </span>
                      {mem.summary}
                    </div>
                  ))}
                </div>

                <div className="section-card">
                  <div className="section-label">Reserved Future Slots</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Possessions ({entity.possessions?.length ?? 0}) · Linked Animals ({entity.animalIds?.length ?? 0}) — schema reserved for a later phase.
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {isLocation && (
          <>
            <div className="section-card">
              <div className="section-label">Overview</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                {entity.description || 'Structural node within the society.'}
              </div>
              <div className="kv-grid" style={{ marginTop: 4 }}>
                <span className="kv-key">District</span>
                <span className="kv-val">{entity.district}</span>
                <span className="kv-key">Currently Here</span>
                <span className="kv-val">{occupants.length}</span>
                <span className="kv-key">Capacity</span>
                <span className="kv-val">{entity.capacity}</span>
              </div>
            </div>

            <div className="section-card">
              <div className="section-label">Currently Present ({occupants.length})</div>
              {occupants.length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Quiet right now.</div>
              ) : (
                <div className="rel-list">
                  {occupants.map((p) => (
                    <div key={p.id} className="rel-row">
                      <button type="button" className="entity-link" onClick={() => selectEntity(p.id)}>
                        {p.name}
                      </button>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{p.currentActivity}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {(staff.length > 0 || residents.length > 0) && (
              <div className="section-card">
                <div className="section-label">
                  {staff.length > 0 ? `Staff / Members (${staff.length})` : `Residents (${residents.length})`}
                </div>
                <div className="rel-list">
                  {(staff.length > 0 ? staff : residents).map((p) => (
                    <div key={p.id} className="rel-row">
                      <button type="button" className="entity-link" onClick={() => selectEntity(p.id)}>
                        {p.name}{p.alive ? '' : ' †'}
                      </button>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{p.occupation}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
