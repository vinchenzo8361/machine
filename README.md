# The Machine — Artificial Life Observation Network

A local-first artificial society simulator and evolving neural-network observatory built with React, Vite, HTML5 Canvas 2D, `d3-force`, Zustand, and Dexie.js (IndexedDB). No paid APIs, external AI models, or backend servers required.

## Features Implemented

- **Starting Point Choice**: Begin from **Origin Era (Year 0001)** with a small founding band at the central neuron, or **Modern Era (Year 2010)** with a pre-generated multi-generational history and up to 100 living individuals.
- **Evolving Neural Network (Canvas 2D + `d3-force`)**: Central nucleus, organic curved dendrite branches, animated electrical light pulses, cursor-centered zoom/pan, living vs. structural vs. deceased nodes, relationship filters, direct/secondary highlighting, and BFS shortest-path connection discovery.
- **Separate Procedural 2D Geographical World**: Seeded dark-cartographic valley map (winding river, lake, contour hills, forest groves, arterial roads, districts, and buildings) linked two-way by shared entity IDs with the network.
- **Hourly Simulation Engine**: `1× = 1 simulated hour / 1 real second` (with `5×`, `20×`, `100×`, Pause/Resume, and manual `+1h` step). Personality-driven routines, shared-location social interactions, evolving friendships/romances, career changes, natural aging, births, and deaths. Never advances while the browser is closed.
- **Lazy-Loaded Observation Views**: Code-split routes (`React.lazy` + `Suspense`) and incremental pagination for Observation Feed, Individuals Directory, Timeline & Population Chart, and Persistent IndexedDB Archives (with JSON export/import).
- **Reserved Data Model Fields**: Schema slots for possessions, shared/inherited objects, and animals are already reserved for future expansion without active simulation yet.

## Running Locally

```bash
npm install
npm run dev
```

Open the printed local URL in your browser.
