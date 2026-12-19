/**
 * Central Zustand store bridging:
 *   - Shared world entities (single source of truth)
 *   - Simulation engine (1 hr / 1s at 1× speed; 5×, 20×, 100×)
 *   - Dexie.js IndexedDB autosave (no offline clock advancement!)
 *   - Cross-view selection (Network <-> World Map <-> Profiles <-> Feed)
 */

import { create } from 'zustand';
import { advanceOneHour } from '../simulation/tickEngine.js';
import { generateWorld } from '../worldgen/worldGenerator.js';
import { generateTerrain } from '../worldgen/terrain.js';
import { resetIdCounter } from '../data/rng.js';
import {
  clearWorldDb,
  loadWorldFromDb,
  saveWorldToDb,
} from '../storage/persistence.js';
import { findConnectionPath } from '../graph/pathfinder.js';

let simTimer = null;
let saveTimer = null;
let pendingEvents = [];
let pendingSnapshot = null;
let mutableWorld = null;

function stopTimers() {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
}

export const useWorldStore = create((set, get) => ({
  initialized: false,
  loading: true,
  world: null,
  /** Version counter bumped whenever graph topology changes (new node/rel/death). */
  graphVersion: 0,
  /** Version counter bumped for lightweight UI updates (clock/feed/stats). */
  tickVersion: 0,

  isRunning: false,
  speed: 1,

  activeTab: 'network', // 'network' | 'world' | 'observation' | 'individuals' | 'timeline' | 'archives'
  selectedId: null,
  pathStartId: null,
  pathEndId: null,
  activePath: null,
  focusMapEntityId: null,
  focusNetworkEntityId: null,

  // Network layer toggles
  showDeceased: true,
  showLocations: true,
  showAffiliations: true,
  relationshipFilter: 'all',

  showWelcome: false,
  statusMessage: 'Initializing observation network...',

  /** Load saved world from IndexedDB (never advancing offline time!). */
  bootstrap: async () => {
    try {
      const saved = await loadWorldFromDb();
      if (saved && Object.keys(saved.people).length > 0) {
        resetIdCounter(saved.idCounter ?? 500);
        saved.terrain = generateTerrain(saved.seed);
        mutableWorld = saved;
        set({
          world: saved,
          speed: saved.speed ?? 1,
          isRunning: false,
          loading: false,
          initialized: true,
          showWelcome: false,
          statusMessage: 'Restored saved world state',
          graphVersion: 1,
          tickVersion: 1,
        });
      } else {
        set({
          loading: false,
          initialized: true,
          showWelcome: true,
          statusMessage: 'Awaiting world initialization',
        });
      }
    } catch (err) {
      console.error('Failed to load saved world:', err);
      set({
        loading: false,
        initialized: true,
        showWelcome: true,
        statusMessage: 'Ready to initialize a new world',
      });
    }
  },

  /** Create a brand-new world in Origin Era (Year 1) or Modern Era (2010). */
  createNewWorld: async ({ startMode = 'origin', seed = '' } = {}) => {
    stopTimers();
    const cleanSeed = seed.trim() || `MCH-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    set({ loading: true, statusMessage: `Generating ${startMode === 'origin' ? 'Origin Era' : 'Modern 2010'} society...` });

    await clearWorldDb();
    const newWorld = generateWorld({ seed: cleanSeed, startMode });
    mutableWorld = newWorld;
    await saveWorldToDb(newWorld, {
      eventsToAppend: newWorld.events,
      snapshot: newWorld.snapshots[newWorld.snapshots.length - 1] ?? null,
    });

    set({
      world: newWorld,
      speed: 1,
      isRunning: true,
      loading: false,
      showWelcome: false,
      selectedId: null,
      pathStartId: null,
      pathEndId: null,
      activePath: null,
      activeTab: 'network',
      statusMessage: `Observing ${newWorld.name}`,
      graphVersion: get().graphVersion + 1,
      tickVersion: get().tickVersion + 1,
    });

    get()._restartLoop();
  },

  openNewWorldDialog: () => {
    get().pause();
    set({ showWelcome: true });
  },

  closeWelcomeDialog: () => {
    if (get().world) set({ showWelcome: false });
  },

  /** Simulation clock control: 1× = 1 simulated hour / 1 real second. */
  _restartLoop: () => {
    stopTimers();
    const { isRunning, speed, world } = get();
    if (!isRunning || !world || !mutableWorld) return;

    // For 1×/5×/20× run crisp individual ticks; for 100× batch 5 ticks every 50ms (=100 hr/s!).
    const batchSize = speed === 100 ? 5 : speed === 20 ? 2 : 1;
    const intervalMs = Math.max(40, Math.round((1000 * batchSize) / speed));

    let lastUiSync = performance.now();

    simTimer = setInterval(() => {
      if (!mutableWorld || !get().isRunning) return;

      let anyTopologyChange = false;
      for (let i = 0; i < batchSize; i += 1) {
        const res = advanceOneHour(mutableWorld);
        if (res.newEvents.length > 0) pendingEvents.push(...res.newEvents);
        if (res.snapshot) pendingSnapshot = res.snapshot;
        if (res.changed) anyTopologyChange = true;
      }

      const now = performance.now();
      // Batch UI updates so React never chokes at 100× speed.
      if (anyTopologyChange || now - lastUiSync >= 180) {
        lastUiSync = now;
        set((state) => ({
          graphVersion: anyTopologyChange ? state.graphVersion + 1 : state.graphVersion,
          tickVersion: state.tickVersion + 1,
        }));
      }

      // Schedule throttled IndexedDB autosave (every ~4s of active ticking).
      if (!saveTimer) {
        saveTimer = setTimeout(() => {
          saveTimer = null;
          get().persistNow();
        }, 4000);
      }
    }, intervalMs);
  },

  toggleRunning: () => {
    const next = !get().isRunning;
    set({
      isRunning: next,
      statusMessage: next ? `Running at ${get().speed}×` : 'Simulation paused',
    });
    if (next) get()._restartLoop();
    else {
      stopTimers();
      get().persistNow();
    }
  },

  pause: () => {
    if (!get().isRunning) return;
    set({ isRunning: false, statusMessage: 'Simulation paused' });
    stopTimers();
    get().persistNow();
  },

  setSpeed: (speed) => {
    if (!mutableWorld) return;
    mutableWorld.speed = speed;
    set({ speed, statusMessage: get().isRunning ? `Running at ${speed}×` : `Speed set to ${speed}× (paused)` });
    if (get().isRunning) get()._restartLoop();
  },

  /** Step manually forward by 1 hour when paused. */
  stepOneHour: () => {
    if (!mutableWorld) return;
    const res = advanceOneHour(mutableWorld);
    if (res.newEvents.length > 0) pendingEvents.push(...res.newEvents);
    if (res.snapshot) pendingSnapshot = res.snapshot;
    set((state) => ({
      graphVersion: res.changed ? state.graphVersion + 1 : state.graphVersion,
      tickVersion: state.tickVersion + 1,
      statusMessage: 'Advanced +1 hour',
    }));
    get().persistNow();
  },

  persistNow: async () => {
    if (!mutableWorld) return;
    const toAppend = pendingEvents.slice();
    const snap = pendingSnapshot;
    pendingEvents = [];
    pendingSnapshot = null;
    try {
      await saveWorldToDb(mutableWorld, { eventsToAppend: toAppend, snapshot: snap });
    } catch (err) {
      console.error('Autosave failed:', err);
    }
  },

  replaceLoadedWorld: (loadedWorld) => {
    stopTimers();
    resetIdCounter(loadedWorld.idCounter ?? 500);
    loadedWorld.terrain = generateTerrain(loadedWorld.seed);
    mutableWorld = loadedWorld;
    set((state) => ({
      world: loadedWorld,
      speed: loadedWorld.speed ?? 1,
      isRunning: false,
      selectedId: null,
      activePath: null,
      pathStartId: null,
      pathEndId: null,
      graphVersion: state.graphVersion + 1,
      tickVersion: state.tickVersion + 1,
      statusMessage: `Imported ${loadedWorld.name}`,
    }));
  },

  // Navigation & cross-view selection
  setActiveTab: (tab) => set({ activeTab: tab }),

  selectEntity: (id, { switchTab = null, focusMap = false, focusNetwork = false } = {}) =>
    set((state) => ({
      selectedId: id,
      activeTab: switchTab ?? state.activeTab,
      focusMapEntityId: focusMap ? id : state.focusMapEntityId,
      focusNetworkEntityId: focusNetwork ? id : state.focusNetworkEntityId,
    })),

  clearFocusTriggers: () => set({ focusMapEntityId: null, focusNetworkEntityId: null }),

  // Pathfinder (connection discovery)
  setPathStart: (id) => {
    const end = get().pathEndId;
    const path = id && end && mutableWorld ? findConnectionPath(mutableWorld, id, end) : null;
    set({ pathStartId: id, activePath: path, activeTab: 'network' });
  },

  setPathTarget: (id) => {
    const start = get().pathStartId ?? get().selectedId;
    const path = start && id && mutableWorld ? findConnectionPath(mutableWorld, start, id) : null;
    set({
      pathStartId: start,
      pathEndId: id,
      activePath: path,
      activeTab: 'network',
      statusMessage: path ? `Connection path discovered (${path.steps.length} hops)` : 'No path found between selected entities',
    });
  },

  clearPath: () => set({ pathStartId: null, pathEndId: null, activePath: null }),

  // Network layer toggles
  toggleLayer: (key) => set((state) => ({ [key]: !state[key] })),
  setRelationshipFilter: (filter) => set({ relationshipFilter: filter }),
}));
