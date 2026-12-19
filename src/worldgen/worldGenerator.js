/**
 * Epoch-based procedural world generator.
 * Supports two starting experiences chosen by the observer:
 *   1. 'origin' — Year 0001, earliest inhabitants & simple shelters beside the river.
 *   2. 'modern' — Year 2010, pre-generated multi-generational history & modern town (~72 living + archived ancestors).
 */

import { HOURS_PER_YEAR, MAX_LIVING_POPULATION } from '../data/constants.js';
import {
  ASPIRATIONS,
  FIRST_NAMES,
  HOBBIES,
  LAST_NAMES,
  MODERN_LOCATIONS,
  MODERN_OCCUPATIONS,
  ORIGIN_LOCATION_NAMES,
  ORIGIN_OCCUPATIONS,
  RESIDENCE_PREFIXES,
  RESIDENCE_SUFFIXES,
  WORLD_NAMES,
} from '../data/names.js';
import { createRng, getIdCounter, makeId, resetIdCounter } from '../data/rng.js';
import {
  createEvent,
  createFamily,
  createLocation,
  createOrganization,
  createPerson,
  createRelationship,
  makePersonality,
} from '../data/schemas.js';
import { generateTerrain, sampleRiverY } from './terrain.js';

function linkKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function addRel(relationships, existingSet, params) {
  if (params.sourceId === params.targetId) return null;
  const key = linkKey(params.sourceId, params.targetId);
  if (existingSet.has(key)) return null;
  existingSet.add(key);
  const rel = createRelationship(params);
  relationships[rel.id] = rel;
  return rel;
}

function pickValidPoint(rng, terrain, district, fallbackX, fallbackY, radius = 90) {
  const cx = district?.x ?? fallbackX;
  const cy = district?.y ?? fallbackY;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const angle = rng.float(0, Math.PI * 2);
    const dist = rng.float(14, radius);
    const x = Math.max(70, Math.min(1130, cx + Math.cos(angle) * dist));
    const y = Math.max(65, Math.min(735, cy + Math.sin(angle) * dist));
    const riverY = sampleRiverY(terrain.riverPoints, x);
    if (Math.abs(y - riverY) > 28) {
      return { x: Math.round(x), y: Math.round(y) };
    }
  }
  return { x: Math.round(cx), y: Math.round(cy - 40) };
}

function pickUnusedName(rng, usedFullNames, surname) {
  for (let i = 0; i < 40; i += 1) {
    const first = rng.pick(FIRST_NAMES);
    const full = `${first} ${surname}`;
    if (!usedFullNames.has(full)) {
      usedFullNames.add(full);
      return full;
    }
  }
  const fallback = `${rng.pick(FIRST_NAMES)} ${surname} ${rng.int(2, 9)}`;
  usedFullNames.add(fallback);
  return fallback;
}

export function generateWorld({ seed = 'VESPER-01', startMode = 'origin' } = {}) {
  resetIdCounter(0);
  const rng = createRng(`${seed}_${startMode}`);
  const terrain = generateTerrain(seed);
  const worldName = rng.pick(WORLD_NAMES);

  const people = {};
  const families = {};
  const locations = {};
  const organizations = {};
  const relationships = {};
  const events = [];
  const snapshots = [];
  const relSet = new Set();
  const usedNames = new Set();

  if (startMode === 'origin') {
    const startYear = 1;
    const currentTick = 8; // 08:00, Day 1, Year 1

    // Create initial organic settlement spots near the river crossing.
    const center = terrain.bridge;
    const originLocs = [];
    ORIGIN_LOCATION_NAMES.forEach((def, idx) => {
      const pt = idx === 0
        ? { x: Math.round(center.x), y: Math.round(center.y - 46) }
        : pickValidPoint(rng, terrain, { x: center.x, y: center.y - 40 }, center.x, center.y - 40, 150);
      const loc = createLocation({
        id: makeId('loc'),
        name: def.name,
        locationKind: def.kind,
        district: 'First Crossing',
        x: pt.x,
        y: pt.y,
        builtTick: 0,
        capacity: def.kind === 'shelter' ? 14 : 8,
        description: `Early ${def.kind} established beside the river valley.`,
        originBranch: idx,
      });
      locations[loc.id] = loc;
      originLocs.push(loc);
    });

    const residences = originLocs.filter((l) => l.locationKind === 'residence' || l.locationKind === 'shelter');
    const gathering = originLocs.filter((l) => l.locationKind === 'park' || l.locationKind === 'market' || l.locationKind === 'shelter');

    const surnames = rng.pickMany(LAST_NAMES, 3);
    const createdPeople = [];

    surnames.forEach((surname, fIdx) => {
      const home = residences[fIdx % residences.length];
      const family = createFamily({
        id: makeId('family'),
        surname,
        foundedTick: 0,
        homeLocationId: home.id,
        generation: 1,
      });
      families[family.id] = family;

      const memberCount = fIdx === 0 ? 3 : fIdx === 1 ? 3 : 2;
      const members = [];

      for (let m = 0; m < memberCount; m += 1) {
        const isChild = m === 2;
        const ageYears = isChild ? rng.int(4, 12) : rng.int(22, 34);
        const birthTick = -(ageYears * HOURS_PER_YEAR);
        const workplace = rng.pick(gathering);
        const occupation = isChild ? 'Apprentice' : rng.pick(ORIGIN_OCCUPATIONS);
        const person = createPerson({
          id: makeId('person'),
          name: pickUnusedName(rng, usedNames, surname),
          gender: rng.pick(['female', 'male', 'nonbinary']),
          birthTick,
          birthplaceId: home.id,
          familyId: family.id,
          residenceId: home.id,
          workplaceId: isChild ? null : workplace.id,
          currentLocationId: m === 0 ? originLocs[0].id : home.id,
          occupation,
          employmentStatus: isChild ? 'youth' : 'active',
          personality: makePersonality(rng),
          hobbies: rng.pickMany(HOBBIES, 2),
          aspiration: rng.pick(ASPIRATIONS),
          frequentLocationIds: rng.pickMany(gathering, 2).map((l) => l.id),
          originBranch: fIdx * 2 + (m % 2),
          generation: isChild ? 2 : 1,
          memories: [
            {
              tick: 0,
              summary: `Arrived at ${worldName} and settled near ${home.name}.`,
              eventId: null,
              entityIds: [home.id],
            },
          ],
        });
        people[person.id] = person;
        family.memberIds.push(person.id);
        members.push(person);
        createdPeople.push(person);
      }

      // Link founding family members.
      if (members.length >= 2) {
        addRel(relationships, relSet, {
          sourceId: members[0].id,
          targetId: members[1].id,
          type: 'romance',
          strength: rng.float(0.68, 0.9),
          formedTick: -HOURS_PER_YEAR * 3,
          sharedExperiences: 18,
          interactionCount: 120,
          history: [{ tick: 0, change: 0, note: 'Founding partners of the settlement.' }],
        });
      }
      if (members.length >= 3) {
        const child = members[2];
        child.parents = [members[0].id, members[1].id];
        members[0].children.push(child.id);
        members[1].children.push(child.id);
        for (let pIdx = 0; pIdx < 2; pIdx += 1) {
          addRel(relationships, relSet, {
            sourceId: members[pIdx].id,
            targetId: child.id,
            type: 'family',
            strength: rng.float(0.78, 0.95),
            formedTick: child.birthTick,
            sharedExperiences: 12,
            interactionCount: 90,
            history: [{ tick: child.birthTick, change: 0, note: 'Parent-child bond.' }],
          });
        }
      }
    });

    // Sparse early links between families so it starts neuron-like and branches outward.
    addRel(relationships, relSet, {
      sourceId: createdPeople[0].id,
      targetId: createdPeople[3].id,
      type: 'acquaintance',
      strength: 0.34,
      formedTick: 0,
      sharedExperiences: 2,
      interactionCount: 4,
      history: [{ tick: 0, change: 0.34, note: 'Met while establishing the central hearth.' }],
    });
    if (createdPeople.length > 6) {
      addRel(relationships, relSet, {
        sourceId: createdPeople[1].id,
        targetId: createdPeople[6].id,
        type: 'friend',
        strength: 0.52,
        formedTick: -HOURS_PER_YEAR,
        sharedExperiences: 5,
        interactionCount: 14,
        history: [{ tick: 0, change: 0.52, note: 'Travelled to the valley together.' }],
      });
    }

    events.push(
      createEvent({
        tick: 0,
        type: 'settlement_founded',
        severity: 'milestone',
        title: `First hearth lit in ${worldName}`,
        summary: `${createdPeople.length} founding inhabitants across ${surnames.length} families settled around ${originLocs[0].name}.`,
        entityIds: [originLocs[0].id, ...createdPeople.slice(0, 4).map((p) => p.id)],
        locationId: originLocs[0].id,
        causes: [{ kind: 'world_genesis', detail: `Seeded Origin Era (${seed}) at Year 0001.` }],
      }),
      createEvent({
        tick: 4,
        type: 'gathering',
        severity: 'world',
        title: 'Riverbank clearing mapped',
        summary: `Early settlers gathered near ${originLocs[4]?.name ?? originLocs[0].name} to share tools and survey the river crossing.`,
        entityIds: [originLocs[4]?.id ?? originLocs[0].id, createdPeople[0].id, createdPeople[3].id],
        locationId: originLocs[4]?.id ?? originLocs[0].id,
        causes: [{ kind: 'initial_exploration', detail: 'Settlers surveyed adjacent river valley landmarks.' }],
      })
    );

    snapshots.push({
      tick: currentTick,
      year: startYear,
      living: createdPeople.length,
      total: createdPeople.length,
      relationships: Object.keys(relationships).length,
      locations: originLocs.length,
    });

    return {
      name: worldName,
      seed,
      startMode: 'origin',
      startYear,
      currentTick,
      speed: 1,
      idCounter: getIdCounter(),
      originNodeActive: true,
      terrain,
      people,
      families,
      locations,
      organizations,
      relationships,
      events,
      snapshots,
    };
  }

  // ==========================================================
  // MODERN ERA (Year 2010) — Pre-generated coherent history
  // ==========================================================
  const startYear = 2010;
  const currentTick = 8; // 08:00, 1 Jan 2010

  // 1. Place civic, workplace, café, market, school & park structural entities.
  const publicLocs = [];
  const districtMap = new Map(terrain.districts.map((d) => [d.name, d]));

  MODERN_LOCATIONS.forEach((def, idx) => {
    const district = districtMap.get(def.district) ?? terrain.districts[idx % terrain.districts.length];
    const pt = pickValidPoint(rng, terrain, district, district.x, district.y, 92);
    const builtYear = def.kind === 'civic' || def.kind === 'park' ? rng.int(1840, 1960) : rng.int(1965, 2008);
    const builtTick = (builtYear - startYear) * HOURS_PER_YEAR;
    const loc = createLocation({
      id: makeId('loc'),
      name: def.name,
      locationKind: def.kind,
      district: def.district,
      x: pt.x,
      y: pt.y,
      builtTick,
      capacity: def.kind === 'workplace' || def.kind === 'school' ? 28 : 16,
      description: `${def.district} ${def.kind} established in ${builtYear}.`,
      originBranch: idx % 6,
    });
    locations[loc.id] = loc;
    publicLocs.push(loc);

    if (def.kind === 'cafe' || def.kind === 'workplace' || def.kind === 'market' || def.kind === 'school') {
      const org = createOrganization({
        id: makeId('org'),
        name: def.name,
        orgKind: def.kind,
        locationId: loc.id,
        foundedTick: builtTick,
      });
      organizations[org.id] = org;
      loc.organizationId = org.id;
    }
  });

  const workplaces = publicLocs.filter((l) => l.locationKind === 'workplace' || l.locationKind === 'cafe' || l.locationKind === 'school' || l.locationKind === 'market' || l.locationKind === 'civic');
  const hangouts = publicLocs.filter((l) => l.locationKind === 'cafe' || l.locationKind === 'park' || l.locationKind === 'market' || l.locationKind === 'civic');

  // 2. Historical milestone events from Year 1 -> 2009.
  const historicalMilestones = [
    { year: 12, title: `Earliest river settlement at ${worldName}`, summary: 'Small family groups established permanent timber shelters near the central river crossing.' },
    { year: 280, title: 'Stone ford & riverbank market founded', summary: 'Traders and growers began meeting regularly on the south bank, forming the first district.' },
    { year: 1180, title: 'Market town charter recorded', summary: 'Surrounding river hamlets merged into a single civic settlement spanning both banks.' },
    { year: 1894, title: 'Glassworks & engineering quarter expanded', summary: 'Workshops and public institutions drew new families across the northern bridge.' },
    { year: 1968, title: 'Meridian Quarter civic renewal', summary: 'Parks, transit links, and neighborhood cafés reshaped everyday social life.' },
  ];
  historicalMilestones.forEach((m) => {
    events.push(
      createEvent({
        tick: (m.year - startYear) * HOURS_PER_YEAR,
        type: 'historical_milestone',
        severity: 'milestone',
        title: m.title,
        summary: m.summary,
        entityIds: [publicLocs[0].id],
        locationId: publicLocs[0].id,
        causes: [{ kind: 'epoch_generation', detail: `Recorded historical epoch (${m.year}) leading to 2010.` }],
      })
    );
  });

  // 3. Create 18 families (with residences + archived ancestors + living multi-gen members).
  const targetSurnames = rng.pickMany(LAST_NAMES, 18);
  const livingPeople = [];
  let deceasedCount = 0;

  targetSurnames.forEach((surname, fIdx) => {
    const district = terrain.districts[fIdx % terrain.districts.length];
    const pt = pickValidPoint(rng, terrain, district, district.x, district.y, 100);
    const homeName = `${rng.pick(RESIDENCE_PREFIXES)} ${rng.pick(RESIDENCE_SUFFIXES)}`;
    const home = createLocation({
      id: makeId('loc'),
      name: `${homeName} #${fIdx + 1}`,
      locationKind: 'residence',
      district: district.name,
      x: pt.x,
      y: pt.y,
      builtTick: (rng.int(1955, 2005) - startYear) * HOURS_PER_YEAR,
      capacity: 6,
      description: `Residential home in ${district.name}.`,
      originBranch: fIdx % 6,
    });
    locations[home.id] = home;

    const family = createFamily({
      id: makeId('family'),
      surname,
      foundedTick: (rng.int(1930, 1985) - startYear) * HOURS_PER_YEAR,
      homeLocationId: home.id,
      generation: 1,
    });
    families[family.id] = family;

    // Add 1 deceased grandparent ancestor for first 12 families so history/archives feel rich immediately.
    let ancestorId = null;
    if (fIdx < 12) {
      const birthYr = rng.int(1920, 1938);
      const deathYr = rng.int(1992, 2009);
      const ancestor = createPerson({
        id: makeId('person'),
        name: pickUnusedName(rng, usedNames, surname),
        gender: rng.pick(['female', 'male']),
        birthTick: (birthYr - startYear) * HOURS_PER_YEAR,
        deathTick: (deathYr - startYear) * HOURS_PER_YEAR,
        birthplaceId: home.id,
        familyId: family.id,
        residenceId: home.id,
        workplaceId: rng.pick(workplaces).id,
        currentLocationId: home.id,
        occupation: rng.pick(MODERN_OCCUPATIONS),
        employmentStatus: 'deceased',
        personality: makePersonality(rng),
        hobbies: rng.pickMany(HOBBIES, 2),
        aspiration: rng.pick(ASPIRATIONS),
        originBranch: fIdx % 6,
        generation: 1,
        memories: [
          {
            tick: (deathYr - startYear) * HOURS_PER_YEAR,
            summary: `Passed away peacefully in ${deathYr} at age ${deathYr - birthYr}.`,
            eventId: null,
            entityIds: [home.id],
          },
        ],
      });
      people[ancestor.id] = ancestor;
      family.memberIds.push(ancestor.id);
      ancestorId = ancestor.id;
      deceasedCount += 1;

      events.push(
        createEvent({
          tick: (deathYr - startYear) * HOURS_PER_YEAR + 14,
          type: 'death',
          severity: 'life',
          title: `${ancestor.name} passed away`,
          summary: `${ancestor.name} (${birthYr}–${deathYr}) died of natural causes in ${district.name}. Their record remains preserved.`,
          entityIds: [ancestor.id, home.id],
          locationId: home.id,
          causes: [{ kind: 'natural_aging', detail: `Reached age ${deathYr - birthYr} during pre-2010 history.` }],
        })
      );
    }

    // Create 3–5 living members per family (staying comfortably under 100 living limit).
    const size = fIdx < 14 ? rng.int(3, 5) : rng.int(2, 4);
    const famMembers = [];
    for (let m = 0; m < size && livingPeople.length < 76; m += 1) {
      const isParent = m < 2;
      const isYouth = !isParent && m >= 3;
      const age = isParent ? rng.int(32, 62) : isYouth ? rng.int(6, 17) : rng.int(19, 31);
      const birthTick = -(age * HOURS_PER_YEAR) - rng.int(0, HOURS_PER_YEAR - 1);
      const isSchoolAge = age >= 6 && age <= 17;
      const schoolLoc = publicLocs.find((l) => l.locationKind === 'school');
      const workplace = isSchoolAge ? schoolLoc : rng.pick(workplaces);
      const occupation = isSchoolAge
        ? 'Student'
        : age < 6
          ? 'Child'
          : workplace.locationKind === 'cafe'
            ? 'Barista'
            : rng.pick(MODERN_OCCUPATIONS);

      const freq = rng.pickMany(hangouts, rng.int(1, 3)).map((l) => l.id);
      const person = createPerson({
        id: makeId('person'),
        name: pickUnusedName(rng, usedNames, surname),
        gender: rng.pick(['female', 'male', 'nonbinary']),
        birthTick,
        birthplaceId: home.id,
        familyId: family.id,
        residenceId: home.id,
        workplaceId: workplace?.id ?? null,
        currentLocationId: rng.chance(0.55) && workplace ? workplace.id : home.id,
        occupation,
        employmentStatus: isSchoolAge ? 'student' : age < 6 ? 'youth' : 'active',
        personality: makePersonality(rng),
        hobbies: rng.pickMany(HOBBIES, rng.int(2, 3)),
        aspiration: rng.pick(ASPIRATIONS),
        frequentLocationIds: freq,
        originBranch: fIdx % 6,
        generation: ancestorId ? (isParent ? 2 : 3) : (isParent ? 1 : 2),
        memories: [
          {
            tick: birthTick,
            summary: `Born in ${district.name} (${startYear - age}).`,
            eventId: null,
            entityIds: [home.id],
          },
        ],
      });
      people[person.id] = person;
      family.memberIds.push(person.id);
      famMembers.push(person);
      livingPeople.push(person);

      // Connect first parent to ancestor.
      if (m === 0 && ancestorId) {
        person.parents.push(ancestorId);
        people[ancestorId].children.push(person.id);
        addRel(relationships, relSet, {
          sourceId: ancestorId,
          targetId: person.id,
          type: 'family',
          strength: rng.float(0.8, 0.96),
          formedTick: birthTick,
          sharedExperiences: 25,
          interactionCount: 200,
          history: [{ tick: birthTick, change: 0, note: 'Parent-child bond.' }],
        });
      }
    }

    // Intra-family links.
    if (famMembers.length >= 2) {
      addRel(relationships, relSet, {
        sourceId: famMembers[0].id,
        targetId: famMembers[1].id,
        type: 'romance',
        strength: rng.float(0.6, 0.94),
        formedTick: -HOURS_PER_YEAR * rng.int(8, 22),
        sharedExperiences: rng.int(12, 40),
        interactionCount: rng.int(80, 320),
        history: [{ tick: 0, change: 0, note: 'Long-term partners.' }],
      });
    }
    for (let c = 2; c < famMembers.length; c += 1) {
      const child = famMembers[c];
      child.parents = [famMembers[0].id, famMembers[1].id];
      famMembers[0].children.push(child.id);
      famMembers[1].children.push(child.id);
      for (let pIdx = 0; pIdx < 2; pIdx += 1) {
        addRel(relationships, relSet, {
          sourceId: famMembers[pIdx].id,
          targetId: child.id,
          type: 'family',
          strength: rng.float(0.72, 0.95),
          formedTick: child.birthTick,
          sharedExperiences: rng.int(10, 30),
          interactionCount: rng.int(60, 260),
          history: [{ tick: child.birthTick, change: 0, note: 'Family bond.' }],
        });
      }
      for (let s = 2; s < c; s += 1) {
        child.siblings.push(famMembers[s].id);
        famMembers[s].siblings.push(child.id);
        addRel(relationships, relSet, {
          sourceId: famMembers[s].id,
          targetId: child.id,
          type: 'family',
          strength: rng.float(0.6, 0.9),
          formedTick: child.birthTick,
          sharedExperiences: rng.int(8, 25),
          interactionCount: rng.int(40, 200),
          history: [{ tick: child.birthTick, change: 0, note: 'Sibling bond.' }],
        });
      }
    }
  });

  // 4. Create realistic colleague, friendship, and acquaintance links across families.
  const byWorkplace = new Map();
  livingPeople.forEach((p) => {
    if (!p.workplaceId) return;
    if (!byWorkplace.has(p.workplaceId)) byWorkplace.set(p.workplaceId, []);
    byWorkplace.get(p.workplaceId).push(p);
  });

  byWorkplace.forEach((group, wpId) => {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (group[i].familyId === group[j].familyId) continue;
        if (rng.chance(0.58)) {
          const isFriend = rng.chance(0.24);
          addRel(relationships, relSet, {
            sourceId: group[i].id,
            targetId: group[j].id,
            type: isFriend ? 'friend' : 'colleague',
            strength: isFriend ? rng.float(0.52, 0.78) : rng.float(0.32, 0.62),
            formedTick: -HOURS_PER_YEAR * rng.int(1, 7),
            sharedExperiences: rng.int(2, 14),
            interactionCount: rng.int(8, 65),
            history: [{ tick: 0, change: 0, note: `Connected through ${locations[wpId]?.name ?? 'shared workplace'}.` }],
          });
        }
      }
    }
  });

  // Cross-circle friendships & acquaintances via shared interests/hangouts.
  const extraLinks = Math.min(70, livingPeople.length);
  for (let i = 0; i < extraLinks; i += 1) {
    const a = rng.pick(livingPeople);
    const b = rng.pick(livingPeople);
    if (a.id === b.id || a.familyId === b.familyId) continue;
    const sharedHobby = a.hobbies.find((h) => b.hobbies.includes(h));
    const type = sharedHobby && rng.chance(0.6) ? 'friend' : rng.chance(0.45) ? 'friend' : 'acquaintance';
    addRel(relationships, relSet, {
      sourceId: a.id,
      targetId: b.id,
      type,
      strength: type === 'friend' ? rng.float(0.45, 0.78) : rng.float(0.18, 0.42),
      formedTick: -HOURS_PER_YEAR * rng.int(1, 9),
      sharedExperiences: rng.int(1, 10),
      interactionCount: rng.int(3, 40),
      history: [
        {
          tick: 0,
          change: 0,
          note: sharedHobby ? `Bonded over shared interest in ${sharedHobby}.` : 'Crossed paths around the valley.',
        },
      ],
    });
  }

  // Recent 2009 events so the Observation Feed is immediately alive on load.
  for (let i = 0; i < 6; i += 1) {
    const p = rng.pick(livingPeople);
    const loc = locations[p.frequentLocationIds[0] ?? p.workplaceId ?? p.residenceId];
    const rels = Object.values(relationships).filter((r) => r.sourceId === p.id || r.targetId === p.id);
    const chosen = rels.length > 0 ? rng.pick(rels) : null;
    const otherId = chosen ? (chosen.sourceId === p.id ? chosen.targetId : chosen.sourceId) : null;
    const other = otherId ? people[otherId] : null;
    events.push(
      createEvent({
        tick: -rng.int(24, 1800),
        type: other ? 'friendship_strengthened' : 'community_activity',
        severity: 'social',
        title: other ? `${p.name} & ${other.name} grew closer` : `${p.name} frequented ${loc?.name ?? 'the district'}`,
        summary: other
          ? `Repeated conversations at ${loc?.name ?? 'a shared location'} strengthened their ${chosen.type} tie.`
          : `${p.name} settled into regular routines around ${loc?.name ?? 'the valley'}.`,
        entityIds: [p.id, other?.id, loc?.id].filter(Boolean),
        locationId: loc?.id ?? null,
        causes: [
          {
            kind: 'pre_history_routine',
            detail: other ? `Shared location activity and personality alignment.` : `Regular neighborhood routine.`,
            refId: loc?.id,
          },
        ],
      })
    );
  }

  // Build initial population history snapshots for the Timeline chart.
  const histYears = [1890, 1920, 1950, 1970, 1990, 2000, 2010];
  const histCounts = [18, 28, 39, 48, 57, 65, livingPeople.length];
  histYears.forEach((yr, idx) => {
    snapshots.push({
      tick: (yr - startYear) * HOURS_PER_YEAR,
      year: yr,
      living: Math.min(MAX_LIVING_POPULATION, histCounts[idx]),
      total: histCounts[idx] + Math.floor(idx * 2),
      relationships: Math.round((Object.keys(relationships).length * (idx + 1)) / histYears.length),
      locations: Math.round((Object.keys(locations).length * (idx + 2)) / (histYears.length + 1)),
    });
  });

  events.sort((a, b) => b.tick - a.tick);

  return {
    name: worldName,
    seed,
    startMode: 'modern',
    startYear,
    currentTick,
    speed: 1,
    idCounter: getIdCounter(),
    originNodeActive: true,
    terrain,
    people,
    families,
    locations,
    organizations,
    relationships,
    events,
    snapshots,
    deceasedSeedCount: deceasedCount,
  };
}
