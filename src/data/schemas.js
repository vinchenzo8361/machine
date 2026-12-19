/**
 * Entity & event factory functions.
 * Every living entity, structural entity, relationship, and event uses a single
 * permanent ID shared by the simulation, neural network, and 2D world map.
 *
 * NOTE: Fields for animals, possessions, and inheritance are intentionally
 * reserved in the schema so future phases can activate them without migrating data.
 */

import { ENTITY_CATEGORIES, HOURS_PER_YEAR } from './constants.js';
import { makeId } from './rng.js';

export function createPerson({
  id = makeId('person'),
  name,
  gender = 'unspecified',
  birthTick = 0,
  deathTick = null,
  birthplaceId = null,
  familyId = null,
  residenceId = null,
  workplaceId = null,
  currentLocationId = null,
  occupation = 'Unassigned',
  employmentStatus = 'active',
  personality,
  hobbies = [],
  aspiration = '',
  frequentLocationIds = [],
  memories = [],
  parents = [],
  children = [],
  siblings = [],
  originBranch = 0,
  generation = 1,
}) {
  return {
    id,
    kind: 'person',
    category: ENTITY_CATEGORIES.LIVING,
    name,
    gender,
    alive: deathTick === null,
    birthTick,
    deathTick,
    birthplaceId,
    familyId,
    residenceId,
    workplaceId,
    currentLocationId: currentLocationId ?? residenceId,
    currentActivity: 'resting',
    occupation,
    employmentStatus,
    careerHistory: [{ occupation, workplaceId, startedTick: birthTick, endedTick: null }],
    personality, // { extroversion, sociability, curiosity, ambition, openness, reliability, emotionality, riskTolerance }
    hobbies,
    aspiration,
    frequentLocationIds,
    memories, // [{ tick, summary, eventId, entityIds }]
    parents,
    children,
    siblings,
    originBranch,
    generation,
    // Reserved for later phases (not actively simulated in v1):
    possessions: [], // [{ objectId, role: 'owner' | 'shared' | 'inherited' }]
    animalIds: [],   // linked pet/animal entities
    lastInteractionTick: -100,
    lastMajorChangeTick: birthTick,
  };
}

export function createFamily({ id = makeId('family'), surname, foundedTick = 0, memberIds = [], homeLocationId = null, generation = 1 }) {
  return {
    id,
    kind: 'family',
    category: ENTITY_CATEGORIES.LIVING,
    name: `${surname} Family`,
    surname,
    foundedTick,
    memberIds,
    homeLocationId,
    generation,
    // Reserved for later phases:
    sharedObjectIds: [],
  };
}

export function createLocation({
  id = makeId('loc'),
  name,
  locationKind = 'residence',
  district = 'Central Valley',
  x = 600,
  y = 400,
  builtTick = 0,
  closedTick = null,
  capacity = 12,
  description = '',
  organizationId = null,
  originBranch = 0,
}) {
  return {
    id,
    kind: 'location',
    category: ENTITY_CATEGORIES.STRUCTURAL,
    name,
    locationKind,
    district,
    x,
    y,
    builtTick,
    closedTick,
    active: closedTick === null,
    capacity,
    description,
    organizationId,
    originBranch,
    // Reserved for later phases:
    ownerIds: [],
  };
}

export function createOrganization({
  id = makeId('org'),
  name,
  orgKind = 'business',
  locationId = null,
  foundedTick = 0,
  closedTick = null,
}) {
  return {
    id,
    kind: 'organization',
    category: ENTITY_CATEGORIES.STRUCTURAL,
    name,
    orgKind,
    locationId,
    foundedTick,
    closedTick,
    active: closedTick === null,
  };
}

export function createRelationship({
  id = makeId('rel'),
  sourceId,
  targetId,
  type = 'acquaintance',
  strength = 0.2,
  formedTick = 0,
  endedTick = null,
  sharedExperiences = 0,
  interactionCount = 0,
  lastInteractionTick = formedTick,
  history = [],
}) {
  return {
    id,
    sourceId,
    targetId,
    type, // family | friend | romance | colleague | acquaintance
    strength: Math.max(0, Math.min(1, strength)),
    formedTick,
    endedTick,
    active: endedTick === null,
    sharedExperiences,
    interactionCount,
    lastInteractionTick,
    history, // [{ tick, change, note }]
  };
}

/**
 * Records a significant world event with exact simulation causes.
 * Never fabricate causal text after the fact—pass real cause objects here.
 */
export function createEvent({
  id = makeId('evt'),
  tick,
  type,
  severity = 'social',
  title,
  summary,
  entityIds = [],
  locationId = null,
  causes = [],
  changes = [],
}) {
  return {
    id,
    tick,
    type,
    severity,
    title,
    summary,
    entityIds,
    locationId,
    causes,  // [{ kind, detail, refId? }]
    changes, // [{ targetId, field, from, to }]
  };
}

export function computeAgeYears(person, currentTick) {
  const endTick = person.alive ? currentTick : (person.deathTick ?? currentTick);
  return Math.max(0, Math.floor((endTick - person.birthTick) / HOURS_PER_YEAR));
}

export function makePersonality(rng) {
  return {
    extroversion: Number(rng.normal01().toFixed(2)),
    sociability: Number(rng.normal01().toFixed(2)),
    curiosity: Number(rng.normal01().toFixed(2)),
    ambition: Number(rng.normal01().toFixed(2)),
    openness: Number(rng.normal01().toFixed(2)),
    reliability: Number(rng.normal01().toFixed(2)),
    emotionality: Number(rng.normal01().toFixed(2)),
    riskTolerance: Number(rng.normal01().toFixed(2)),
  };
}
