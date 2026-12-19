/**
 * Deterministic seeded random number generator (Mulberry32).
 * Using a seeded PRNG lets the same world seed reproduce the same
 * terrain, founders, and initial history.
 */

export function hashSeed(input) {
  const str = String(input ?? 'the-machine');
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return (h ^ (h >>> 16)) >>> 0;
}

export function createRng(seed) {
  let state = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  if (state === 0) state = 0x9e3779b9;

  const next = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    float: (min = 0, max = 1) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    chance: (probability) => next() < probability,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    pickMany: (arr, count) => {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.slice(0, Math.min(count, copy.length));
    },
    /** Returns a random sample biased slightly around 0.5 (bell-like). */
    normal01: () => (next() + next() + next()) / 3,
  };
}

let idCounter = 0;

export function makeId(prefix, seedTag = '') {
  idCounter += 1;
  const suffix = idCounter.toString(36).padStart(3, '0');
  const tag = seedTag ? `${seedTag}_` : '';
  return `${prefix}_${tag}${suffix}`;
}

export function resetIdCounter(value = 0) {
  idCounter = value;
}

export function getIdCounter() {
  return idCounter;
}
