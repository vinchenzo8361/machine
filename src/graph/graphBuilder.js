/**
 * Builds the graph representation (nodes + edges) from shared underlying entities.
 * Indirect connections (e.g. Daniel <-> Café <-> Sophia) are derived cleanly
 * from structural affiliations without inventing fake direct relationships.
 */

import { AFFILIATION_TYPES, RELATIONSHIP_TYPES } from '../data/constants.js';

export const NUCLEUS_ID = 'machine_nucleus';

export function buildGraphData(world, options = {}) {
  const {
    showDeceased = true,
    showLocations = true,
    showAffiliations = true,
    relationshipFilter = 'all', // 'all' | 'family' | 'friend' | 'romance' | 'colleague' | 'acquaintance'
  } = options;

  const nodes = [];
  const edges = [];
  const nodeIds = new Set();

  // Central neuron nucleus representing the society's origin core.
  nodes.push({
    id: NUCLEUS_ID,
    label: world.name,
    kind: 'nucleus',
    category: 'core',
    radius: 14,
    branch: 0,
    alive: true,
    meta: { subtitle: 'Central Origin Nucleus' },
  });
  nodeIds.add(NUCLEUS_ID);

  // Structural nodes (locations & places where lives intersect).
  if (showLocations) {
    const locations = Object.values(world.locations);
    for (let i = 0; i < locations.length; i += 1) {
      const loc = locations[i];
      nodes.push({
        id: loc.id,
        label: loc.name,
        kind: 'location',
        locationKind: loc.locationKind,
        category: 'structural',
        radius: loc.locationKind === 'cafe' || loc.locationKind === 'civic' || loc.locationKind === 'shelter' ? 8.5 : 6.5,
        branch: loc.originBranch ?? (i % 6),
        alive: loc.active,
        worldX: loc.x,
        worldY: loc.y,
        meta: loc,
      });
      nodeIds.add(loc.id);

      // Anchor primary locations to the origin nucleus subtly so the early neuron looks organic.
      edges.push({
        id: `core_${loc.id}`,
        source: NUCLEUS_ID,
        target: loc.id,
        kind: 'structural',
        edgeType: 'core',
        color: 'rgba(56, 189, 248, 0.22)',
        strength: 0.45,
        isDirect: false,
      });
    }
  }

  // Living nodes (individuals).
  const people = Object.values(world.people);
  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];
    if (!showDeceased && !p.alive) continue;

    nodes.push({
      id: p.id,
      label: p.name,
      kind: 'person',
      category: 'living',
      radius: p.alive ? (p.generation === 1 ? 6.8 : 5.6) : 4.6,
      branch: p.originBranch ?? (i % 6),
      alive: p.alive,
      meta: p,
    });
    nodeIds.add(p.id);

    // If no residence/locations are visible, link to nucleus so the graph never disconnects into dots.
    if (!showLocations || (!p.residenceId && !p.workplaceId)) {
      edges.push({
        id: `core_${p.id}`,
        source: NUCLEUS_ID,
        target: p.id,
        kind: 'structural',
        edgeType: 'core',
        color: 'rgba(56, 189, 248, 0.25)',
        strength: 0.4,
        isDirect: false,
      });
    }

    // Affiliations connect living entities to structural entities (home, workplace, frequented places).
    if (showLocations && showAffiliations) {
      if (p.residenceId && nodeIds.has(p.residenceId)) {
        edges.push({
          id: `aff_home_${p.id}_${p.residenceId}`,
          source: p.id,
          target: p.residenceId,
          kind: 'affiliation',
          edgeType: 'livesAt',
          label: AFFILIATION_TYPES.livesAt.label,
          color: 'rgba(52, 211, 153, 0.28)',
          strength: 0.5,
          isDirect: false,
        });
      }
      if (p.workplaceId && nodeIds.has(p.workplaceId) && p.workplaceId !== p.residenceId) {
        edges.push({
          id: `aff_work_${p.id}_${p.workplaceId}`,
          source: p.id,
          target: p.workplaceId,
          kind: 'affiliation',
          edgeType: 'worksAt',
          label: AFFILIATION_TYPES.worksAt.label,
          color: 'rgba(251, 191, 36, 0.28)',
          strength: 0.45,
          isDirect: false,
        });
      }
      if (Array.isArray(p.frequentLocationIds)) {
        for (let j = 0; j < p.frequentLocationIds.length; j += 1) {
          const locId = p.frequentLocationIds[j];
          if (locId !== p.residenceId && locId !== p.workplaceId && nodeIds.has(locId)) {
            edges.push({
              id: `aff_freq_${p.id}_${locId}`,
              source: p.id,
              target: locId,
              kind: 'affiliation',
              edgeType: 'frequents',
              label: AFFILIATION_TYPES.frequents.label,
              color: 'rgba(34, 211, 238, 0.22)',
              strength: 0.28,
              isDirect: false,
            });
          }
        }
      }
    }
  }

  // Direct interpersonal relationships.
  const rels = Object.values(world.relationships);
  for (let i = 0; i < rels.length; i += 1) {
    const rel = rels[i];
    if (!nodeIds.has(rel.sourceId) || !nodeIds.has(rel.targetId)) continue;
    if (relationshipFilter !== 'all' && rel.type !== relationshipFilter) continue;

    const meta = RELATIONSHIP_TYPES[rel.type] ?? RELATIONSHIP_TYPES.acquaintance;
    edges.push({
      id: rel.id,
      source: rel.sourceId,
      target: rel.targetId,
      kind: 'relationship',
      edgeType: rel.type,
      label: meta.label,
      color: rel.active ? meta.color : 'rgba(100, 116, 139, 0.28)',
      strength: rel.active ? Math.max(0.18, rel.strength) : 0.12,
      active: rel.active,
      isDirect: true,
      rel,
    });
  }

  return { nodes, edges };
}

/** Counts actual society statistics strictly from simulation data. */
export function computeWorldStats(world) {
  const people = Object.values(world.people);
  const living = people.filter((p) => p.alive);
  const deceased = people.length - living.length;
  const families = Object.values(world.families).length;
  const locations = Object.values(world.locations);
  const activeLocations = locations.filter((l) => l.active).length;
  const workplaces = locations.filter((l) => l.active && l.locationKind !== 'residence' && l.locationKind !== 'park').length;
  const organizations = Object.values(world.organizations).filter((o) => o.active).length;
  const rels = Object.values(world.relationships);
  const activeRels = rels.filter((r) => r.active).length;
  const friendships = rels.filter((r) => r.active && r.type === 'friend').length;
  const romances = rels.filter((r) => r.active && r.type === 'romance').length;
  const districts = new Set(locations.map((l) => l.district)).size;

  return {
    livingPopulation: living.length,
    totalHistoricalPopulation: people.length,
    deceasedPopulation: deceased,
    families,
    communities: districts,
    activeRelationships: activeRels,
    totalRelationships: rels.length,
    friendships,
    romances,
    organizations,
    workplaces,
    locations: activeLocations,
    totalEvents: world.events.length,
  };
}
