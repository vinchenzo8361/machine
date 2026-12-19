/**
 * IndexedDB database via Dexie.js.
 * Separates current world metadata, living/structural entities, relationships,
 * append-only historical events, and periodic population snapshots.
 */

import Dexie from 'dexie';

export const db = new Dexie('TheMachineDB');

db.version(1).stores({
  meta: 'key',
  people: 'id, alive, familyId, residenceId, workplaceId, currentLocationId',
  families: 'id, surname',
  locations: 'id, locationKind, district, active',
  organizations: 'id, locationId, active',
  relationships: 'id, sourceId, targetId, type, active',
  events: 'id, tick, type, severity, locationId, *entityIds',
  snapshots: 'tick',
});
