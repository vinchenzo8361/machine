/**
 * Core constants for The Machine.
 * Centralising limits, visual colours, speeds, and eras makes tuning simple.
 */

export const MAX_LIVING_POPULATION = 100;

/** Simulated hours per real second at each speed multiplier. */
export const SPEED_OPTIONS = [
  { value: 1, label: '1×' },
  { value: 5, label: '5×' },
  { value: 20, label: '20×' },
  { value: 100, label: '100×' },
];

export const START_MODES = {
  origin: {
    id: 'origin',
    label: 'Origin Era',
    subtitle: 'Year 0001 — Earliest Humans',
    description:
      'Begin with a single central neuron and a small band of founding inhabitants beside an untouched river valley. Watch families, shelters, and social clusters emerge organically.',
    startYear: 1,
    initialPopulation: 8,
  },
  modern: {
    id: 'modern',
    label: 'Modern Era',
    subtitle: 'Year 2010 — Established Society',
    description:
      'Generate a coherent multi-generational history from early settlement up to 2010, then step directly into observing a living network of up to 100 differentiated individuals.',
    startYear: 2010,
    initialPopulation: 72,
  },
};

export const HISTORICAL_ERAS = [
  { id: 'origins', label: 'First Inhabitants', minYear: 1, maxYear: 120 },
  { id: 'shelters', label: 'Early Shelters', minYear: 121, maxYear: 400 },
  { id: 'village', label: 'River Villages', minYear: 401, maxYear: 1100 },
  { id: 'town', label: 'Market Town', minYear: 1101, maxYear: 1850 },
  { id: 'industrial', label: 'Civic Expansion', minYear: 1851, maxYear: 1975 },
  { id: 'modern', label: 'Modern Society', minYear: 1976, maxYear: 99999 },
];

export const ENTITY_CATEGORIES = {
  LIVING: 'living',
  STRUCTURAL: 'structural',
};

export const RELATIONSHIP_TYPES = {
  family: { label: 'Family', color: '#7dd3fc', dash: [] },
  romance: { label: 'Romance', color: '#f472b6', dash: [] },
  friend: { label: 'Friendship', color: '#38bdf8', dash: [] },
  colleague: { label: 'Colleague', color: '#818cf8', dash: [4, 4] },
  acquaintance: { label: 'Acquaintance', color: '#64748b', dash: [2, 4] },
};

export const AFFILIATION_TYPES = {
  livesAt: { label: 'Lives at', color: '#34d399' },
  worksAt: { label: 'Works at', color: '#fbbf24' },
  frequents: { label: 'Visits', color: '#22d3ee' },
  memberOf: { label: 'Member of', color: '#a78bfa' },
  owns: { label: 'Owns', color: '#fb923c' },
};

export const LOCATION_KINDS = {
  residence: { label: 'Residence', color: '#34d399', icon: 'home' },
  cafe: { label: 'Café', color: '#38bdf8', icon: 'coffee' },
  workplace: { label: 'Workplace', color: '#818cf8', icon: 'building' },
  park: { label: 'Park', color: '#4ade80', icon: 'trees' },
  school: { label: 'School', color: '#facc15', icon: 'book' },
  civic: { label: 'Civic', color: '#60a5fa', icon: 'landmark' },
  market: { label: 'Market', color: '#fb923c', icon: 'store' },
  shelter: { label: 'Shelter', color: '#2dd4bf', icon: 'tent' },
};

export const EVENT_SEVERITY = {
  milestone: { label: 'Milestone', color: '#f8fafc' },
  social: { label: 'Social', color: '#38bdf8' },
  life: { label: 'Life Event', color: '#f472b6' },
  career: { label: 'Career', color: '#fbbf24' },
  world: { label: 'World', color: '#34d399' },
};

export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 800;

/** Hours in simplified uniform calendar (30 days × 12 months = 360 days/yr). */
export const HOURS_PER_DAY = 24;
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const HOURS_PER_YEAR = HOURS_PER_DAY * DAYS_PER_MONTH * MONTHS_PER_YEAR;
