/**
 * Local-first persistence helpers.
 * Never advances simulation time while closed: saves and restores exact tick & state.
 */

import { db } from './db.js';

export async function saveWorldToDb(world, { eventsToAppend = null, snapshot = null } = {}) {
  if (!world) return;

  await db.transaction(
    'rw',
    db.meta,
    db.people,
    db.families,
    db.locations,
    db.organizations,
    db.relationships,
    db.events,
    db.snapshots,
    async () => {
      await db.meta.put({
        key: 'activeWorld',
        name: world.name,
        seed: world.seed,
        startMode: world.startMode,
        startYear: world.startYear,
        currentTick: world.currentTick,
        speed: world.speed,
        idCounter: world.idCounter,
        lastSavedAt: Date.now(),
        originNodeActive: world.originNodeActive ?? true,
        schemaVersion: 1,
        // Reserved future collections (not simulated yet):
        animalsCount: 0,
        objectsCount: 0,
      });

      await db.people.bulkPut(Object.values(world.people));
      await db.families.bulkPut(Object.values(world.families));
      await db.locations.bulkPut(Object.values(world.locations));
      await db.organizations.bulkPut(Object.values(world.organizations));
      await db.relationships.bulkPut(Object.values(world.relationships));

      if (eventsToAppend && eventsToAppend.length > 0) {
        await db.events.bulkPut(eventsToAppend);
      }
      if (snapshot) {
        await db.snapshots.put(snapshot);
      }
    }
  );
}

export async function loadWorldFromDb() {
  const meta = await db.meta.get('activeWorld');
  if (!meta) return null;

  const [peopleArr, familiesArr, locationsArr, orgsArr, relsArr, eventsArr, snapshotsArr] =
    await Promise.all([
      db.people.toArray(),
      db.families.toArray(),
      db.locations.toArray(),
      db.organizations.toArray(),
      db.relationships.toArray(),
      db.events.orderBy('tick').reverse().limit(400).toArray(),
      db.snapshots.orderBy('tick').toArray(),
    ]);

  const toMap = (arr) => {
    const map = {};
    for (let i = 0; i < arr.length; i += 1) {
      map[arr[i].id] = arr[i];
    }
    return map;
  };

  return {
    name: meta.name,
    seed: meta.seed,
    startMode: meta.startMode,
    startYear: meta.startYear,
    currentTick: meta.currentTick,
    speed: meta.speed ?? 1,
    idCounter: meta.idCounter ?? 500,
    originNodeActive: meta.originNodeActive ?? true,
    people: toMap(peopleArr),
    families: toMap(familiesArr),
    locations: toMap(locationsArr),
    organizations: toMap(orgsArr),
    relationships: toMap(relsArr),
    // Keep most recent events in memory; older events are lazy-loaded from IndexedDB in Archives.
    events: eventsArr,
    snapshots: snapshotsArr,
  };
}

export async function queryAllEvents({ limit = 150, offset = 0, type = null, severity = null, entityId = null } = {}) {
  let collection;
  if (entityId) {
    collection = db.events.where('entityIds').equals(entityId);
  } else {
    collection = db.events.orderBy('tick').reverse();
  }

  const rows = await collection.toArray();
  const filtered = rows
    .filter((evt) => (!type || evt.type === type) && (!severity || evt.severity === severity))
    .sort((a, b) => b.tick - a.tick);

  return {
    total: filtered.length,
    items: filtered.slice(offset, offset + limit),
  };
}

export async function appendEventsToDb(events) {
  if (!events || events.length === 0) return;
  await db.events.bulkPut(events);
}

export async function clearWorldDb() {
  await db.transaction(
    'rw',
    db.meta,
    db.people,
    db.families,
    db.locations,
    db.organizations,
    db.relationships,
    db.events,
    db.snapshots,
    async () => {
      await Promise.all([
        db.meta.clear(),
        db.people.clear(),
        db.families.clear(),
        db.locations.clear(),
        db.organizations.clear(),
        db.relationships.clear(),
        db.events.clear(),
        db.snapshots.clear(),
      ]);
    }
  );
}

export async function exportWorldJson() {
  const [meta, people, families, locations, organizations, relationships, events, snapshots] =
    await Promise.all([
      db.meta.get('activeWorld'),
      db.people.toArray(),
      db.families.toArray(),
      db.locations.toArray(),
      db.organizations.toArray(),
      db.relationships.toArray(),
      db.events.toArray(),
      db.snapshots.toArray(),
    ]);

  return JSON.stringify(
    { version: 1, exportedAt: new Date().toISOString(), meta, people, families, locations, organizations, relationships, events, snapshots },
    null,
    2
  );
}

export async function importWorldJson(rawText) {
  const data = JSON.parse(rawText);
  if (!data?.meta || !Array.isArray(data.people)) {
    throw new Error('Invalid world backup file.');
  }

  await clearWorldDb();
  await db.transaction(
    'rw',
    db.meta,
    db.people,
    db.families,
    db.locations,
    db.organizations,
    db.relationships,
    db.events,
    db.snapshots,
    async () => {
      await db.meta.put(data.meta);
      if (data.people?.length) await db.people.bulkPut(data.people);
      if (data.families?.length) await db.families.bulkPut(data.families);
      if (data.locations?.length) await db.locations.bulkPut(data.locations);
      if (data.organizations?.length) await db.organizations.bulkPut(data.organizations);
      if (data.relationships?.length) await db.relationships.bulkPut(data.relationships);
      if (data.events?.length) await db.events.bulkPut(data.events);
      if (data.snapshots?.length) await db.snapshots.bulkPut(data.snapshots);
    }
  );
  return loadWorldFromDb();
}
