/**
 * On-demand connection discovery (BFS shortest path & neighborhood layers).
 * Finds both direct relationships and indirect links through shared places/people.
 */

export function buildAdjacency(world, { includeLocations = true, includeDeceased = true } = {}) {
  const adj = new Map();

  const addEdge = (a, b, meta) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ to: b, ...meta });
    adj.get(b).push({ to: a, ...meta });
  };

  for (const rel of Object.values(world.relationships)) {
    const pA = world.people[rel.sourceId];
    const pB = world.people[rel.targetId];
    if (!pA || !pB) continue;
    if (!includeDeceased && (!pA.alive || !pB.alive)) continue;
    addEdge(rel.sourceId, rel.targetId, {
      kind: 'relationship',
      label: rel.type,
      active: rel.active,
      strength: rel.strength,
      refId: rel.id,
    });
  }

  if (includeLocations) {
    for (const p of Object.values(world.people)) {
      if (!includeDeceased && !p.alive) continue;
      if (p.residenceId && world.locations[p.residenceId]) {
        addEdge(p.id, p.residenceId, { kind: 'affiliation', label: 'lives at', active: true, strength: 0.5 });
      }
      if (p.workplaceId && world.locations[p.workplaceId] && p.workplaceId !== p.residenceId) {
        addEdge(p.id, p.workplaceId, { kind: 'affiliation', label: 'works at', active: true, strength: 0.45 });
      }
      for (const locId of p.frequentLocationIds ?? []) {
        if (locId !== p.residenceId && locId !== p.workplaceId && world.locations[locId]) {
          addEdge(p.id, locId, { kind: 'affiliation', label: 'visits', active: true, strength: 0.3 });
        }
      }
    }
  }

  return adj;
}

/**
 * Shortest path between any two entities (people or locations).
 * Returns { nodeIds: string[], steps: [{ from, to, kind, label }] } or null.
 */
export function findConnectionPath(world, startId, endId, options = {}) {
  if (!startId || !endId || startId === endId) return null;
  const adj = buildAdjacency(world, options);
  if (!adj.has(startId) || !adj.has(endId)) return null;

  const queue = [startId];
  const visited = new Set([startId]);
  const parent = new Map();

  while (queue.length > 0) {
    const curr = queue.shift();
    if (curr === endId) break;
    const neighbors = adj.get(curr) ?? [];
    for (const edge of neighbors) {
      if (!visited.has(edge.to)) {
        visited.add(edge.to);
        parent.set(edge.to, { from: curr, edge });
        queue.push(edge.to);
      }
    }
  }

  if (!visited.has(endId)) return null;

  const nodeIds = [];
  const steps = [];
  let cursor = endId;
  while (cursor !== startId) {
    nodeIds.unshift(cursor);
    const step = parent.get(cursor);
    steps.unshift({ from: step.from, to: cursor, ...step.edge });
    cursor = step.from;
  }
  nodeIds.unshift(startId);

  return { nodeIds, steps };
}

/**
 * Computes direct (hop 1) and secondary (hop 2) neighbors for highlighting
 * in the neural network and inspector panel.
 */
export function getNeighborhood(world, entityId) {
  const adj = buildAdjacency(world, { includeLocations: true, includeDeceased: true });
  const direct = new Set();
  const secondary = new Set();

  const firstHop = adj.get(entityId) ?? [];
  for (const edge of firstHop) {
    direct.add(edge.to);
  }
  for (const midId of direct) {
    const secondHop = adj.get(midId) ?? [];
    for (const edge of secondHop) {
      if (edge.to !== entityId && !direct.has(edge.to)) {
        secondary.add(edge.to);
      }
    }
  }
  return { direct, secondary };
}

/**
 * Finds people indirectly linked to an individual via shared locations
 * who do NOT yet have a direct relationship with them.
 */
export function getIndirectLocationPeers(world, personId) {
  const person = world.people[personId];
  if (!person) return [];

  const directPeople = new Set();
  for (const rel of Object.values(world.relationships)) {
    if (rel.sourceId === personId) directPeople.add(rel.targetId);
    else if (rel.targetId === personId) directPeople.add(rel.sourceId);
  }

  const myPlaces = new Set([
    person.residenceId,
    person.workplaceId,
    ...(person.frequentLocationIds ?? []),
  ].filter(Boolean));

  const matches = [];
  for (const other of Object.values(world.people)) {
    if (other.id === personId || directPeople.has(other.id)) continue;
    const sharedLocations = [];
    for (const locId of myPlaces) {
      const otherUses =
        other.residenceId === locId ||
        other.workplaceId === locId ||
        (other.frequentLocationIds ?? []).includes(locId);
      if (otherUses && world.locations[locId]) {
        sharedLocations.push(world.locations[locId]);
      }
    }
    if (sharedLocations.length > 0) {
      matches.push({ person: other, sharedLocations });
    }
  }

  return matches.slice(0, 12);
}

/** Helper to look up any entity label cleanly. */
export function getEntityById(world, id) {
  if (!world || !id) return null;
  return (
    world.people[id] ??
    world.locations[id] ??
    world.families[id] ??
    world.organizations[id] ??
    null
  );
}
