/**
 * Hourly simulation engine (1 tick = 1 simulated hour).
 * Local, deterministic-friendly, personality-driven, zero external AI APIs.
 *
 * Keeps ordinary routines lightweight while recording significant developments
 * with exact simulation causes.
 */

import { HOURS_PER_YEAR, MAX_LIVING_POPULATION } from '../data/constants.js';
import {
  ASPIRATIONS,
  FIRST_NAMES,
  HOBBIES,
  MODERN_OCCUPATIONS,
  ORIGIN_OCCUPATIONS,
  RESIDENCE_PREFIXES,
  RESIDENCE_SUFFIXES,
} from '../data/names.js';
import { createRng, getIdCounter, makeId } from '../data/rng.js';
import {
  computeAgeYears,
  createEvent,
  createPerson,
  createRelationship,
  makePersonality,
} from '../data/schemas.js';
import { tickToDateParts } from './timeUtils.js';
import { sampleRiverY } from '../worldgen/terrain.js';

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function findRelationship(relIndex, a, b) {
  return relIndex.get(pairKey(a, b)) ?? null;
}

function personalityCompatibility(a, b) {
  const pa = a.personality;
  const pb = b.personality;
  const diff =
    Math.abs(pa.openness - pb.openness) +
    Math.abs(pa.sociability - pb.sociability) +
    Math.abs(pa.curiosity - pb.curiosity);
  const sharedHobbyBonus = (a.hobbies ?? []).some((h) => (b.hobbies ?? []).includes(h)) ? 0.22 : 0;
  return Math.max(0.1, Math.min(1, 1 - diff / 3 + sharedHobbyBonus));
}

/**
 * Advances the world by exactly ONE simulated hour.
 * Returns { newEvents: Event[], changed: boolean, snapshot: Snapshot | null }.
 */
export function advanceOneHour(world) {
  world.currentTick += 1;
  const tick = world.currentTick;
  const rng = createRng(`${world.seed}_tick_${tick}`);
  const { hour, day, year } = tickToDateParts(tick, world.startYear);
  const newEvents = [];
  let changed = false;

  const livingPeople = Object.values(world.people).filter((p) => p.alive);
  const activeLocs = Object.values(world.locations).filter((l) => l.active);
  const hangouts = activeLocs.filter((l) =>
    l.locationKind === 'cafe' || l.locationKind === 'park' || l.locationKind === 'market' || l.locationKind === 'civic' || l.locationKind === 'shelter'
  );
  const workplaces = activeLocs.filter((l) => l.locationKind !== 'residence' && l.locationKind !== 'park');

  // Index relationships quickly by pair key.
  const relIndex = new Map();
  for (const rel of Object.values(world.relationships)) {
    relIndex.set(pairKey(rel.sourceId, rel.targetId), rel);
  }

  // 1. Update routines and current locations (without logging mundane movements).
  const occupants = new Map();
  for (let i = 0; i < livingPeople.length; i += 1) {
    const p = livingPeople[i];
    const age = computeAgeYears(p, tick);
    let targetLoc = p.residenceId;
    let activity = 'resting';

    if (hour >= 23 || hour < 6) {
      targetLoc = p.residenceId;
      activity = 'sleeping';
    } else if (hour >= 8 && hour < 16 && p.workplaceId && age >= 6 && age < 68) {
      targetLoc = p.workplaceId;
      activity = age < 18 ? 'studying' : 'working';
    } else if ((hour === 12 || hour === 17 || hour === 18 || hour === 19) && rng.chance(0.28 + p.personality.extroversion * 0.25)) {
      const pool = p.frequentLocationIds?.length ? p.frequentLocationIds : hangouts.map((l) => l.id);
      if (pool.length > 0) {
        const picked = rng.pick(pool);
        if (world.locations[picked]?.active) {
          targetLoc = picked;
          activity = world.locations[picked].locationKind === 'cafe' ? 'visiting café' : 'out in community';
        }
      }
    } else if (hour >= 16 && hour < 22 && rng.chance(0.18 + p.personality.sociability * 0.22)) {
      if (hangouts.length > 0) {
        const pickedLoc = rng.pick(hangouts);
        targetLoc = pickedLoc.id;
        activity = 'socializing';
      }
    } else {
      targetLoc = p.residenceId ?? p.currentLocationId;
      activity = hour >= 6 && hour < 8 ? 'morning routine' : 'at home';
    }

    p.currentLocationId = targetLoc;
    p.currentActivity = activity;
    if (targetLoc) {
      if (!occupants.has(targetLoc)) occupants.set(targetLoc, []);
      occupants.get(targetLoc).push(p);
    }
  }

  // 2. Sample social interactions at shared locations (lightweight, max 4 pairs/tick).
  let interactionChecks = 0;
  for (const [locId, group] of occupants.entries()) {
    if (group.length < 2 || interactionChecks >= 5) continue;
    const loc = world.locations[locId];
    if (!loc || loc.locationKind === 'residence') continue;

    // Only evaluate up to 1 random pair per busy location per hour to stay calm and realistic.
    if (!rng.chance(0.32)) continue;
    const pair = rng.pickMany(group, 2);
    const [a, b] = pair;
    if (!a || !b || a.id === b.id) continue;
    interactionChecks += 1;

    const compat = personalityCompatibility(a, b);
    const existing = findRelationship(relIndex, a.id, b.id);
    const chanceToInteract = (a.personality.sociability + b.personality.sociability) * 0.3 + (existing ? 0.28 : 0.08);
    if (!rng.chance(Math.min(0.85, chanceToInteract))) continue;

    a.lastInteractionTick = tick;
    b.lastInteractionTick = tick;

    if (!existing) {
      // Only sometimes form a new acquaintance.
      if (rng.chance(0.16 * compat)) {
        const rel = createRelationship({
          id: makeId('rel'),
          sourceId: a.id,
          targetId: b.id,
          type: 'acquaintance',
          strength: Number(rng.float(0.18, 0.32).toFixed(2)),
          formedTick: tick,
          sharedExperiences: 1,
          interactionCount: 1,
          lastInteractionTick: tick,
          history: [{ tick, change: 0.24, note: `First met at ${loc.name}.` }],
        });
        world.relationships[rel.id] = rel;
        relIndex.set(pairKey(a.id, b.id), rel);
        changed = true;

        const evt = createEvent({
          tick,
          type: 'new_connection',
          severity: 'social',
          title: `${a.name} met ${b.name}`,
          summary: `Their paths crossed at ${loc.name} (${a.currentActivity}). Compatibility alignment led to a new acquaintance.`,
          entityIds: [a.id, b.id, loc.id],
          locationId: loc.id,
          causes: [
            { kind: 'shared_location', detail: `Both were present at ${loc.name}.`, refId: loc.id },
            { kind: 'personality_alignment', detail: `Compatibility score ${(compat * 100).toFixed(0)}%.` },
          ],
          changes: [{ targetId: rel.id, field: 'relationship', from: 'none', to: 'acquaintance' }],
        });
        newEvents.push(evt);
        a.memories.unshift({ tick, summary: `Met ${b.name} at ${loc.name}.`, eventId: evt.id, entityIds: [b.id, loc.id] });
        b.memories.unshift({ tick, summary: `Met ${a.name} at ${loc.name}.`, eventId: evt.id, entityIds: [a.id, loc.id] });
      }
    } else if (existing.active) {
      existing.interactionCount += 1;
      existing.lastInteractionTick = tick;
      const gain = rng.float(0.015, 0.05) * compat;
      const prevType = existing.type;
      existing.strength = Number(Math.min(1, existing.strength + gain).toFixed(3));
      if (rng.chance(0.18)) existing.sharedExperiences += 1;

      // Upgrade acquaintance/colleague -> friend when interaction threshold reached.
      if ((existing.type === 'acquaintance' || existing.type === 'colleague') && existing.strength >= 0.56 && existing.interactionCount >= 4) {
        existing.type = 'friend';
        existing.history.push({ tick, change: gain, note: `Friendship developed after meeting at ${loc.name}.` });
        changed = true;

        const evt = createEvent({
          tick,
          type: 'new_friendship',
          severity: 'social',
          title: `${a.name} & ${b.name} became friends`,
          summary: `After ${existing.interactionCount} interactions, their ${prevType} tie grew into a friendship at ${loc.name}.`,
          entityIds: [a.id, b.id, loc.id],
          locationId: loc.id,
          causes: [
            { kind: 'interaction_threshold', detail: `Reached ${existing.interactionCount} shared interactions.` },
            { kind: 'shared_location', detail: `Most recent encounter at ${loc.name}.`, refId: loc.id },
          ],
          changes: [{ targetId: existing.id, field: 'type', from: prevType, to: 'friend' }],
        });
        newEvents.push(evt);
        a.memories.unshift({ tick, summary: `Became friends with ${b.name}.`, eventId: evt.id, entityIds: [b.id, loc.id] });
        b.memories.unshift({ tick, summary: `Became friends with ${a.name}.`, eventId: evt.id, entityIds: [a.id, loc.id] });
      } else if (
        existing.type === 'friend' &&
        existing.strength >= 0.8 &&
        a.familyId !== b.familyId &&
        computeAgeYears(a, tick) >= 18 &&
        computeAgeYears(b, tick) >= 18 &&
        rng.chance(0.06)
      ) {
        // Rare romantic development between close adult friends without existing active romance.
        const hasPartner = (id) =>
          Object.values(world.relationships).some(
            (r) => r.active && r.type === 'romance' && (r.sourceId === id || r.targetId === id)
          );
        if (!hasPartner(a.id) && !hasPartner(b.id)) {
          existing.type = 'romance';
          existing.history.push({ tick, change: gain, note: `Romantic bond formed at ${loc.name}.` });
          changed = true;
          const evt = createEvent({
            tick,
            type: 'romance_formed',
            severity: 'life',
            title: `${a.name} & ${b.name} began a relationship`,
            summary: `A close friendship deepened into a romantic relationship after spending time at ${loc.name}.`,
            entityIds: [a.id, b.id, loc.id],
            locationId: loc.id,
            causes: [
              { kind: 'strength_threshold', detail: `Friendship strength reached ${(existing.strength * 100).toFixed(0)}%.` },
              { kind: 'shared_location', detail: `Shared time at ${loc.name}.`, refId: loc.id },
            ],
            changes: [{ targetId: existing.id, field: 'type', from: 'friend', to: 'romance' }],
          });
          newEvents.push(evt);
        }
      }
    }
  }

  // 3. Daily subtle events (once per simulated day at 10:00).
  if (hour === 10) {
    // Gradual weakening of neglected acquaintances.
    for (const rel of Object.values(world.relationships)) {
      if (!rel.active || rel.type === 'family' || rel.type === 'romance') continue;
      if (tick - rel.lastInteractionTick > 24 * 45) {
        rel.strength = Number(Math.max(0.05, rel.strength - 0.01).toFixed(3));
        if (rel.strength <= 0.08 && rel.type === 'acquaintance') {
          rel.active = false;
          rel.endedTick = tick;
          changed = true;
        }
      }
    }

    // Occasional career change or relocation.
    if (livingPeople.length > 0 && workplaces.length > 1 && rng.chance(0.06)) {
      const candidate = rng.pick(livingPeople);
      const age = computeAgeYears(candidate, tick);
      if (age >= 19 && age <= 62 && tick - candidate.lastMajorChangeTick > 24 * 90) {
        const nextWork = rng.pick(workplaces.filter((w) => w.id !== candidate.workplaceId));
        if (nextWork) {
          const oldWork = world.locations[candidate.workplaceId];
          const oldOcc = candidate.occupation;
          const occPool = world.startMode === 'origin' && year < 1850 ? ORIGIN_OCCUPATIONS : MODERN_OCCUPATIONS;
          const nextOcc = nextWork.locationKind === 'cafe' ? 'Barista' : rng.pick(occPool);
          candidate.careerHistory.push({ occupation: nextOcc, workplaceId: nextWork.id, startedTick: tick, endedTick: null });
          candidate.workplaceId = nextWork.id;
          candidate.occupation = nextOcc;
          candidate.lastMajorChangeTick = tick;
          changed = true;

          const evt = createEvent({
            tick,
            type: 'career_change',
            severity: 'career',
            title: `${candidate.name} joined ${nextWork.name}`,
            summary: `Changed role from ${oldOcc} to ${nextOcc}${oldWork ? ` (previously at ${oldWork.name})` : ''}.`,
            entityIds: [candidate.id, nextWork.id, oldWork?.id].filter(Boolean),
            locationId: nextWork.id,
            causes: [
              { kind: 'ambition_roll', detail: `Ambition trait ${(candidate.personality.ambition * 100).toFixed(0)}% triggered a role transition.` },
            ],
            changes: [{ targetId: candidate.id, field: 'occupation', from: oldOcc, to: nextOcc }],
          });
          newEvents.push(evt);
          candidate.memories.unshift({ tick, summary: `Started working as ${nextOcc} at ${nextWork.name}.`, eventId: evt.id, entityIds: [nextWork.id] });
        }
      }
    }

    // Occasional new shelter / building in Origin Era as population grows.
    if (world.startMode === 'origin' && activeLocs.length < 24 && rng.chance(0.015)) {
      const center = world.terrain.bridge;
      const angle = rng.float(0, Math.PI * 2);
      const dist = rng.float(65, 220);
      const x = Math.round(Math.max(80, Math.min(1120, center.x + Math.cos(angle) * dist)));
      let y = Math.round(Math.max(80, Math.min(720, center.y + Math.sin(angle) * dist)));
      const ry = sampleRiverY(world.terrain.riverPoints, x);
      if (Math.abs(y - ry) < 30) y = Math.round(ry - 50);

      const newLocId = makeId('loc');
      const newLoc = {
        id: newLocId,
        kind: 'location',
        category: 'structural',
        name: `${rng.pick(RESIDENCE_PREFIXES)} ${year < 400 ? 'Shelter' : rng.pick(RESIDENCE_SUFFIXES)}`,
        locationKind: rng.chance(0.6) ? 'residence' : 'market',
        district: 'Expanding Crossing',
        x,
        y,
        builtTick: tick,
        closedTick: null,
        active: true,
        capacity: 10,
        description: `Built in Year ${year} as the settlement expanded.`,
        organizationId: null,
        originBranch: rng.int(0, 5),
        ownerIds: [],
      };
      world.locations[newLocId] = newLoc;
      changed = true;
      newEvents.push(
        createEvent({
          tick,
          type: 'building_constructed',
          severity: 'world',
          title: `New structure: ${newLoc.name}`,
          summary: `Community growth led to constructing ${newLoc.name} in ${newLoc.district}.`,
          entityIds: [newLoc.id],
          locationId: newLoc.id,
          causes: [{ kind: 'settlement_growth', detail: `Living population reached ${livingPeople.length}.` }],
        })
      );
    }
  }

  // 4. Monthly generational checks (births & natural deaths — day 1, 09:00).
  if (day === 1 && hour === 9) {
    // Natural aging deaths.
    for (const p of livingPeople) {
      const age = computeAgeYears(p, tick);
      let deathChance = 0;
      if (age >= 92) deathChance = 0.25;
      else if (age >= 82) deathChance = 0.08;
      else if (age >= 72) deathChance = 0.025;
      if (deathChance > 0 && rng.chance(deathChance)) {
        p.alive = false;
        p.deathTick = tick;
        p.employmentStatus = 'deceased';
        p.currentActivity = 'deceased';
        changed = true;
        newEvents.push(
          createEvent({
            tick,
            type: 'death',
            severity: 'life',
            title: `${p.name} passed away`,
            summary: `${p.name} died of natural causes at age ${age}. Their relationships and life history remain preserved in the Archives.`,
            entityIds: [p.id, p.residenceId].filter(Boolean),
            locationId: p.residenceId,
            causes: [{ kind: 'natural_aging', detail: `Age reached ${age} years.` }],
            changes: [{ targetId: p.id, field: 'alive', from: true, to: false }],
          })
        );
      }
    }

    // Births for living romantic couples (capped at MAX_LIVING_POPULATION = 100).
    const currentLivingCount = Object.values(world.people).filter((p) => p.alive).length;
    if (currentLivingCount < MAX_LIVING_POPULATION) {
      const romances = Object.values(world.relationships).filter((r) => r.active && r.type === 'romance');
      for (const rel of romances) {
        if (Object.values(world.people).filter((p) => p.alive).length >= MAX_LIVING_POPULATION) break;
        const pA = world.people[rel.sourceId];
        const pB = world.people[rel.targetId];
        if (!pA?.alive || !pB?.alive) continue;
        const ageA = computeAgeYears(pA, tick);
        const ageB = computeAgeYears(pB, tick);
        if (ageA < 20 || ageA > 44 || ageB < 20 || ageB > 44) continue;
        if (pA.children.length >= 4) continue;
        if (!rng.chance(0.014)) continue;

        const family = world.families[pA.familyId];
        const surname = family?.surname ?? pA.name.split(' ').slice(-1)[0];
        const child = createPerson({
          id: makeId('person'),
          name: `${rng.pick(FIRST_NAMES)} ${surname}`,
          gender: rng.pick(['female', 'male', 'nonbinary']),
          birthTick: tick,
          birthplaceId: pA.residenceId,
          familyId: pA.familyId,
          residenceId: pA.residenceId,
          workplaceId: null,
          currentLocationId: pA.residenceId,
          occupation: 'Child',
          employmentStatus: 'youth',
          personality: makePersonality(rng),
          hobbies: rng.pickMany(HOBBIES, 1),
          aspiration: rng.pick(ASPIRATIONS),
          frequentLocationIds: pA.frequentLocationIds?.slice(0, 1) ?? [],
          parents: [pA.id, pB.id],
          originBranch: pA.originBranch,
          generation: Math.max(pA.generation, pB.generation) + 1,
        });
        world.people[child.id] = child;
        if (family) family.memberIds.push(child.id);
        pA.children.push(child.id);
        pB.children.push(child.id);

        for (const parent of [pA, pB]) {
          const famRel = createRelationship({
            id: makeId('rel'),
            sourceId: parent.id,
            targetId: child.id,
            type: 'family',
            strength: 0.9,
            formedTick: tick,
            sharedExperiences: 1,
            interactionCount: 1,
            lastInteractionTick: tick,
            history: [{ tick, change: 0.9, note: 'Born into the family.' }],
          });
          world.relationships[famRel.id] = famRel;
        }
        changed = true;

        const evt = createEvent({
          tick,
          type: 'birth',
          severity: 'life',
          title: `${child.name} was born`,
          summary: `Born to ${pA.name} and ${pB.name} at ${world.locations[pA.residenceId]?.name ?? 'home'}.`,
          entityIds: [child.id, pA.id, pB.id, pA.residenceId].filter(Boolean),
          locationId: pA.residenceId,
          causes: [
            { kind: 'family_growth', detail: `Active romantic partnership (${(rel.strength * 100).toFixed(0)}% strength).`, refId: rel.id },
          ],
        });
        newEvents.push(evt);
        child.memories.push({ tick, summary: `Born to ${pA.name} and ${pB.name}.`, eventId: evt.id, entityIds: [pA.id, pB.id] });
      }
    }
  }

  // Keep memory footprint tidy (older events stay in IndexedDB).
  if (newEvents.length > 0) {
    world.events = [...newEvents.reverse(), ...world.events].slice(0, 400);
  }
  world.idCounter = getIdCounter();

  // Trim per-person memory buffer in live RAM.
  for (const p of livingPeople) {
    if (p.memories.length > 24) p.memories.length = 24;
  }

  // Record a lightweight yearly snapshot for the Timeline chart.
  let snapshot = null;
  if (day === 1 && hour === 0) {
    snapshot = {
      tick,
      year,
      living: Object.values(world.people).filter((p) => p.alive).length,
      total: Object.keys(world.people).length,
      relationships: Object.values(world.relationships).filter((r) => r.active).length,
      locations: Object.values(world.locations).filter((l) => l.active).length,
    };
    world.snapshots.push(snapshot);
  }

  return { newEvents, changed, snapshot };
}
