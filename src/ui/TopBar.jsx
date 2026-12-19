import React from 'react';
import {
  Activity,
  Archive,
  Clock,
  Globe2,
  Network,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Users,
} from 'lucide-react';
import { SPEED_OPTIONS } from '../data/constants.js';
import { formatSimDateTime, getEraForYear } from '../simulation/timeUtils.js';
import { useWorldStore } from '../store/useWorldStore.js';

const TABS = [
  { id: 'network', label: 'Network', icon: Network },
  { id: 'world', label: 'World', icon: Globe2 },
  { id: 'observation', label: 'Observation', icon: Activity },
  { id: 'individuals', label: 'Individuals', icon: Users },
  { id: 'timeline', label: 'Timeline', icon: Clock },
  { id: 'archives', label: 'Archives', icon: Archive },
];

export default function TopBar() {
  const world = useWorldStore((s) => s.world);
  const tickVersion = useWorldStore((s) => s.tickVersion);
  const isRunning = useWorldStore((s) => s.isRunning);
  const speed = useWorldStore((s) => s.speed);
  const activeTab = useWorldStore((s) => s.activeTab);
  const setActiveTab = useWorldStore((s) => s.setActiveTab);
  const toggleRunning = useWorldStore((s) => s.toggleRunning);
  const setSpeed = useWorldStore((s) => s.setSpeed);
  const stepOneHour = useWorldStore((s) => s.stepOneHour);
  const openNewWorldDialog = useWorldStore((s) => s.openNewWorldDialog);

  void tickVersion;
  const clock = world ? formatSimDateTime(world.currentTick, world.startYear) : { date: '--', time: '--:--', year: 1 };
  const era = getEraForYear(clock.year);

  return (
    <header className="topbar">
      <div className="brand-group">
        <div className="brand-mark" aria-hidden="true" />
        <div>
          <div className="brand-title">The Machine</div>
          <div className="brand-sub">{world ? `${world.name} · ${era.label}` : 'Observation Network'}</div>
        </div>
      </div>

      <nav className="nav-tabs" aria-label="Primary observation sections">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={`nav-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="sim-controls">
        {world && (
          <>
            <div className="sim-clock" title="1× = 1 simulated hour per real second">
              <span className="sim-date">{clock.date}</span>
              <span className="sim-time-row">
                <i className={`status-dot ${isRunning ? 'running' : ''}`} />
                <span>{clock.time}</span>
                <span>· {isRunning ? `${speed}×` : 'PAUSED'}</span>
              </span>
            </div>

            <button
              type="button"
              className="icon-btn primary"
              onClick={toggleRunning}
              title={isRunning ? 'Pause simulation' : 'Resume simulation'}
              aria-label={isRunning ? 'Pause simulation' : 'Resume simulation'}
            >
              {isRunning ? <Pause size={14} /> : <Play size={14} />}
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={stepOneHour}
              disabled={isRunning}
              title="Advance 1 simulated hour"
              aria-label="Advance 1 simulated hour"
            >
              <StepForward size={14} />
            </button>

            <div className="speed-group" role="group" aria-label="Simulation speed">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`speed-btn ${speed === opt.value ? 'active' : ''}`}
                  onClick={() => setSpeed(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </>
        )}

        <button
          type="button"
          className="icon-btn"
          onClick={openNewWorldDialog}
          title="Initialize new world"
          aria-label="Initialize new world"
        >
          <RotateCcw size={14} />
        </button>
      </div>
    </header>
  );
}
