import React, { useEffect, useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { exportWorldJson, importWorldJson, queryAllEvents } from '../../storage/persistence.js';
import { formatSimDate } from '../../simulation/timeUtils.js';
import { useWorldStore } from '../../store/useWorldStore.js';

export default function ArchivesView() {
  const world = useWorldStore((s) => s.world);
  const selectEntity = useWorldStore((s) => s.selectEntity);
  const replaceLoadedWorld = useWorldStore((s) => s.replaceLoadedWorld);

  const [section, setSection] = useState('events'); // events | deceased | families | locations | organizations
  const [dbEvents, setDbEvents] = useState({ total: 0, items: [] });
  const [offset, setOffset] = useState(0);
  const [backupMessage, setBackupMessage] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (section !== 'events' || !world) return;
    let active = true;
    queryAllEvents({ limit: 40, offset }).then((res) => {
      if (active) setDbEvents(res);
    });
    return () => { active = false; };
  }, [section, offset, world]);

  if (!world) return null;

  const deceased = Object.values(world.people).filter((p) => !p.alive);
  const families = Object.values(world.families);
  const locations = Object.values(world.locations);
  const organizations = Object.values(world.organizations);

  const handleExport = async () => {
    try {
      const json = await exportWorldJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `the-machine-${world.seed}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupMessage('Exported world backup JSON.');
    } catch (err) {
      setBackupMessage(`Export failed: ${err.message}`);
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = await importWorldJson(text);
      if (loaded) {
        replaceLoadedWorld(loaded);
        setBackupMessage(`Imported world "${loaded.name}" cleanly.`);
      }
    } catch (err) {
      setBackupMessage(`Import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section className="view-page scroller" aria-label="Historical archives">
      <div className="view-header">
        <div>
          <h1 className="view-title">Persistent Archives</h1>
          <p className="view-desc">
            Records stored permanently in IndexedDB — lazy-loaded directly from local storage without inflating live memory.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={handleExport}>
            <Download size={13} /> Export JSON
          </button>
          <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
            <Upload size={13} /> Import JSON
          </button>
          <input ref={fileInputRef} type="file" accept="application/json" hidden onChange={handleImport} />
        </div>
      </div>

      {backupMessage && (
        <div className="badge world" style={{ alignSelf: 'flex-start' }}>{backupMessage}</div>
      )}

      <div className="chip-row">
        {[
          ['events', `Events (${dbEvents.total || world.events.length})`],
          ['deceased', `Deceased (${deceased.length})`],
          ['families', `Families (${families.length})`],
          ['locations', `Locations (${locations.length})`],
          ['organizations', `Organizations (${organizations.length})`],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`chip ${section === id ? 'active' : ''}`}
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {section === 'events' && (
        <>
          <div className="card-list">
            {dbEvents.items.map((evt) => (
              <div key={evt.id} className="feed-card">
                <div className="feed-top">
                  <span className="feed-title">{evt.title}</span>
                  <span className="feed-date">{formatSimDate(evt.tick, world.startYear)}</span>
                </div>
                <p className="feed-summary">{evt.summary}</p>
              </div>
            ))}
          </div>
          {dbEvents.total > 40 && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button type="button" className="btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 40))}>
                Previous
              </button>
              <button type="button" className="btn" disabled={offset + 40 >= dbEvents.total} onClick={() => setOffset(offset + 40)}>
                Next page
              </button>
            </div>
          )}
        </>
      )}

      {section === 'deceased' && (
        <div className="person-grid">
          {deceased.length === 0 ? (
            <div className="view-desc">No deceased individuals recorded yet.</div>
          ) : (
            deceased.map((p) => (
              <button key={p.id} type="button" className="person-card" onClick={() => selectEntity(p.id)}>
                <span className="person-card-name">{p.name}</span>
                <span className="person-card-meta">
                  {formatSimDate(p.birthTick, world.startYear)} – {formatSimDate(p.deathTick ?? 0, world.startYear)}
                </span>
                <span className="person-card-meta" style={{ color: 'var(--text-muted)' }}>
                  {p.occupation} · {world.families[p.familyId]?.name ?? ''}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {section === 'families' && (
        <div className="person-grid">
          {families.map((fam) => (
            <div key={fam.id} className="section-card">
              <div style={{ fontWeight: 600 }}>{fam.name}</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                {fam.memberIds.length} recorded members
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {fam.memberIds.map((pid) => {
                  const p = world.people[pid];
                  if (!p) return null;
                  return (
                    <button key={pid} type="button" className="entity-link" style={{ fontSize: '0.72rem' }} onClick={() => selectEntity(pid)}>
                      {p.name}{p.alive ? '' : ' †'}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'locations' && (
        <div className="person-grid">
          {locations.map((loc) => (
            <button key={loc.id} type="button" className="person-card" onClick={() => selectEntity(loc.id, { switchTab: 'world', focusMap: true })}>
              <span className="person-card-name">{loc.name}</span>
              <span className="person-card-meta">{loc.locationKind} · {loc.district}</span>
              <span className="person-card-meta" style={{ color: 'var(--text-muted)' }}>
                Est. {formatSimDate(loc.builtTick ?? 0, world.startYear)}
              </span>
            </button>
          ))}
        </div>
      )}

      {section === 'organizations' && (
        <div className="person-grid">
          {organizations.length === 0 ? (
            <div className="view-desc">No formal organizations founded yet in this era.</div>
          ) : (
            organizations.map((org) => (
              <button key={org.id} type="button" className="person-card" onClick={() => org.locationId && selectEntity(org.locationId, { switchTab: 'world', focusMap: true })}>
                <span className="person-card-name">{org.name}</span>
                <span className="person-card-meta">{org.orgKind}</span>
                <span className="person-card-meta" style={{ color: 'var(--text-muted)' }}>
                  Founded {formatSimDate(org.foundedTick ?? 0, world.startYear)}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </section>
  );
}
