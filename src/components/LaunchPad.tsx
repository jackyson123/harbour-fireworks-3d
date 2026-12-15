"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BauhiniaIcon, BurstIcon } from "@/components/icons";
import { LANE_CSS } from "@/lib/scene/layout";

const KEYS = ["A", "S", "D"];

export function LaunchPad({ onHit, disabled }: { onHit: (lane: number) => void; disabled?: boolean }) {
  const [pressed, setPressed] = useState<number | null>(null);
  const [ripples, setRipples] = useState<Array<{ id: number; lane: number }>>([]);
  const rippleId = useRef(0);
  const pressTimer = useRef<number | null>(null);

  const fire = useCallback(
    (lane: number) => {
      if (disabled) return;
      onHit(lane);
      setPressed(lane);
      rippleId.current += 1;
      const id = rippleId.current;
      setRipples((prev) => [...prev.slice(-2), { id, lane }]);
      window.setTimeout(() => setRipples((prev) => prev.filter((r) => r.id !== id)), 460);
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      pressTimer.current = window.setTimeout(() => setPressed(null), 130);
    },
    [disabled, onHit],
  );

  useEffect(() => {
    return () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
    };
  }, []);

  return (
    <div className="pads" data-testid="launch-pads">
      {[0, 1, 2].map((lane) => (
        <button
          key={lane}
          type="button"
          className={`pad${pressed === lane ? " pressed" : ""}`}
          style={{ ["--c" as string]: LANE_CSS[lane] }}
          onPointerDown={(event) => {
            event.preventDefault();
            fire(lane);
          }}
          data-testid={`pad-${lane}`}
          aria-label={`${["左", "中", "右"][lane]}邊煙花發射`}
        >
          {lane === 1 ? <BauhiniaIcon className="pad-icon" /> : <BurstIcon className="pad-icon" />}
          <span className="pad-key" aria-hidden="true">
            {KEYS[lane]}
          </span>
          <span className="pad-label" aria-hidden="true">
            LAUNCH
          </span>
          {ripples
            .filter((r) => r.lane === lane)
            .map((r) => (
              <span key={r.id} className="pad-ripple" />
            ))}
        </button>
      ))}
    </div>
  );
}
