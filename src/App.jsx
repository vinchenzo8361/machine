import React, { lazy, Suspense, useEffect, useMemo } from 'react';
import { computeWorldStats } from './graph/graphBuilder.js';
import NetworkCanvas from './network/NetworkCanvas.jsx';
import { useWorldStore } from './store/useWorldStore.js';
import InspectorPanel from './ui/InspectorPanel.jsx';
import TopBar from './ui/TopBar.jsx';
import WelcomeModal from './ui/WelcomeModal.jsx';

// Lazy-load secondary heavy views so initial startup stays fast and lightweight.
const WorldMapCanvas = lazy(() => import('./worldmap/WorldMapCanvas.jsx'));
const ObservationView = lazy(() => import('./ui/views/ObservationView.jsx'));
const IndividualsView = lazy(() => import('./ui/views/IndividualsView.jsx'));
const TimelineView = lazy(() => import('./ui/views/TimelineView.jsx'));
const ArchivesView = lazy(() => import('./ui/views/ArchivesView.jsx'));

function LazyFallback({ label }) {
  return (
    <div className="lazy-fallback">
      <span className="pulse-dot" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export default function App() {
  const bootstrap = useWorldStore((s) => s.bootstrap);
  const persistNow = useWorldStore((s) => s.persistNow);
  const loading = useWorldStore((s) => s.loading);
  const world = useWorldStore((s) => s.world);
  const activeTab = useWorldStore((s) => s.activeTab);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const statusMessage = useWorldStore((s) => s.statusMessage);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Reliably persist state when tab is hidden or closed (never advancing offline time).
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') persistNow();
    };
    const handleBeforeUnload = () => {
      persistNow();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [persistNow]);

  void tickVersion;
  const stats = useMemo(() => (world ? computeWorldStats(world) : null), [world, tickVersion]);

  return (
    <div className="app-shell">
      <TopBar />

      <div className="app-workspace">
        <main className="main-pane">
          {loading ? (
            <LazyFallback label="Initializing artificial life network..." />
          ) : !world ? (
            <LazyFallback label="Awaiting world selection..." />
          ) : activeTab === 'network' ? (
            <NetworkCanvas />
          ) : activeTab === 'world' ? (
            <Suspense fallback={<LazyFallback label="Loading geographical surface..." />}>
              <WorldMapCanvas />
            </Suspense>
          ) : activeTab === 'observation' ? (
            <Suspense fallback={<LazyFallback label="Loading observation feed..." />}>
              <ObservationView />
            </Suspense>
          ) : activeTab === 'individuals' ? (
            <Suspense fallback={<LazyFallback label="Loading individuals directory..." />}>
              <IndividualsView />
            </Suspense>
          ) : activeTab === 'timeline' ? (
            <Suspense fallback={<LazyFallback label="Loading historical timeline..." />}>
              <TimelineView />
            </Suspense>
          ) : (
            <Suspense fallback={<LazyFallback label="Loading persistent archives..." />}>
              <ArchivesView />
            </Suspense>
          )}
        </main>

        <InspectorPanel />
      </div>

      <footer className="status-bar">
        <span>{statusMessage}</span>
        {stats && (
          <div className="status-stats">
            <span>Living <strong>{stats.livingPopulation}/100</strong></span>
            <span>Historical <strong>{stats.totalHistoricalPopulation}</strong></span>
            <span>Ties <strong>{stats.activeRelationships}</strong></span>
            <span>Places <strong>{stats.locations}</strong></span>
            <span>Events <strong>{stats.totalEvents}</strong></span>
          </div>
        )}
      </footer>

      <WelcomeModal />
    </div>
  );
}
