import React, { useEffect, useRef, useState } from 'react';
import { START_MODES } from '../data/constants.js';
import { useWorldStore } from '../store/useWorldStore.js';

/**
 * Native <dialog> modal letting the observer choose their starting point:
 *   - Origin Era (Year 0001 — earliest humans at the central neuron)
 *   - Modern Era (Year 2010 — generated multi-generational society)
 */
export default function WelcomeModal() {
  const dialogRef = useRef(null);
  const showWelcome = useWorldStore((s) => s.showWelcome);
  const hasWorld = useWorldStore((s) => Boolean(s.world));
  const createNewWorld = useWorldStore((s) => s.createNewWorld);
  const closeWelcomeDialog = useWorldStore((s) => s.closeWelcomeDialog);

  const [mode, setMode] = useState('origin');
  const [seed, setSeed] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (showWelcome && !dialog.open) {
      dialog.showModal();
    } else if (!showWelcome && dialog.open) {
      dialog.close();
    }
  }, [showWelcome]);

  const handleCancel = (e) => {
    if (!hasWorld) {
      e.preventDefault();
      return;
    }
    closeWelcomeDialog();
  };

  const handleStart = async () => {
    await createNewWorld({ startMode: mode, seed });
  };

  return (
    <dialog
      ref={dialogRef}
      className="machine-dialog"
      aria-labelledby="welcome-title"
      onCancel={handleCancel}
    >
      <div className="dialog-inner">
        <div>
          <div className="inspector-kicker">Artificial Life Observation Network</div>
          <h1 id="welcome-title" style={{ margin: '6px 0 4px', fontSize: '1.35rem' }}>
            Initialize The Machine
          </h1>
          <p className="view-desc">
            Choose where to begin observing. Every world runs locally in your browser with no external AI APIs,
            saves automatically to IndexedDB, and never advances while closed.
          </p>
        </div>

        <div className="mode-grid">
          {Object.values(START_MODES).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`mode-card ${mode === opt.id ? 'active' : ''}`}
              onClick={() => setMode(opt.id)}
              autoFocus={opt.id === 'origin'}
            >
              <span className="mode-title">{opt.label}</span>
              <span className="mode-sub">{opt.subtitle}</span>
              <p className="mode-desc">{opt.description}</p>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="world-seed-input" className="section-label">
            Optional World Seed
          </label>
          <input
            id="world-seed-input"
            type="text"
            className="search-input"
            placeholder="Leave blank for a random seed (e.g. VESPER-01)"
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
          />
        </div>

        <div className="dialog-footer">
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            1× speed = 1 simulated hour per second · Max 100 living individuals
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {hasWorld && (
              <button type="button" className="btn" onClick={closeWelcomeDialog}>
                Cancel
              </button>
            )}
            <button type="button" className="btn primary" onClick={handleStart}>
              Begin Observation
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
