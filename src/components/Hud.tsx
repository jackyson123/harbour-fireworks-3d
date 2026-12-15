"use client";

import type { HudState } from "@/lib/game/engine";
import { BauhiniaIcon, PauseIcon } from "@/components/icons";
import { LANE_CSS } from "@/lib/scene/layout";

function formatScore(value: number): string {
  return value.toLocaleString("en-US");
}

export function Hud({ state, onPause }: { state: HudState; onPause: () => void }) {
  const beatIndex = Math.floor(state.beatFraction * 4) % 4;
  const nextSeconds = state.nextBeatIn;
  const hot = nextSeconds <= 0.6;
  return (
    <div className="hud" data-testid="hud">
      <div className="hud-top">
        <button className="hud-pause" onClick={onPause} aria-label="暫停" data-testid="pause-button">
          <PauseIcon />
        </button>

        <div className="hud-card hud-score">
          <div className="hud-label">Score</div>
          <div className="hud-score-value" data-testid="score">
            {formatScore(state.score)}
          </div>
        </div>

        <div className="hud-card hud-combo">
          <div className="eq" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="hud-combo-value" data-testid="combo">
            <small>×</small>
            {state.combo}
          </div>
        </div>

        <div className="hud-card hud-fever">
          <div className="hud-label">
            Fever
            {state.feverActive ? <span style={{ color: "#ff9ede" }}>· 璀璨連鎖 ×2</span> : null}
          </div>
          <div
            className={`fever-track${state.feverActive ? " active" : ""}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(state.fever * 100)}
            aria-label="Fever 計量"
          >
            <div className="fever-fill" data-testid="fever-fill" style={{ width: `${Math.round(state.fever * 100)}%` }} />
            <div className="fever-ticks" />
          </div>
        </div>
      </div>

      <div className="hud-secondary">
        <div className="hud-card hud-next">
          <div className="hud-label">
            Next Beat
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: LANE_CSS[state.nextLane],
                boxShadow: `0 0 10px ${LANE_CSS[state.nextLane]}`,
                display: "inline-block",
              }}
            />
          </div>
          <div className={`next-value${hot ? " hot" : ""}`} data-testid="next-beat">
            {nextSeconds.toFixed(1)}s
          </div>
          <div className="beat-dots" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} className={i === beatIndex ? "on" : undefined} />
            ))}
          </div>
        </div>

        <div className={`hud-card hud-bauhinia${state.bauhiniaBonus > 0 || state.nextBauhinia ? " lit" : ""}`}>
          <BauhiniaIcon className="flower" />
          <div className="bauhinia-text">
            <span className="k">Bauhinia Bonus</span>
            <span className="v" data-testid="bauhinia-bonus">
              {state.bauhiniaBonus > 0 ? `+${formatScore(state.bauhiniaBonus)}` : state.nextBauhinia ? "READY" : "—"}
            </span>
          </div>
        </div>
      </div>

      <div className="progress-rail" aria-hidden="true">
        <i style={{ width: `${Math.round(state.progress * 100)}%` }} />
      </div>
    </div>
  );
}
