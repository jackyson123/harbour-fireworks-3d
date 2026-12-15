"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Hud } from "@/components/Hud";
import { LaunchPad } from "@/components/LaunchPad";
import { TitleScreen } from "@/components/TitleScreen";
import { PauseOverlay, ResultScreen, type ResultData } from "@/components/Screens";
import { FireworksEngine, type HudState, type UiEvent } from "@/lib/game/engine";
import { TRACKS, type TrackId } from "@/lib/game/chart";
import { readAllBest, readMuted } from "@/lib/game/storage";
import type { Lane } from "@/lib/game/chart";

interface Toast {
  id: number;
  text: string;
  sub?: string;
  color?: string;
}
interface JudgePop {
  id: number;
  judgement: "perfect" | "great" | "miss";
  combo: number;
  points: number;
}

const LANE_KEYS: Record<string, Lane> = {
  a: 0,
  "1": 0,
  arrowleft: 0,
  s: 1,
  "2": 1,
  arrowdown: 1,
  d: 2,
  "3": 2,
  arrowright: 2,
};

export function GameShell() {
  const holder = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FireworksEngine | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [result, setResult] = useState<ResultData | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [judges, setJudges] = useState<JudgePop[]>([]);
  const [flash, setFlash] = useState<{ id: number; color: string; strength: number } | null>(null);
  const [muted, setMuted] = useState(false);
  const [selected, setSelected] = useState<TrackId>("chill");
  const [bestMap, setBestMap] = useState<Partial<Record<TrackId, number>>>({});
  const hudRef = useRef<HudState | null>(null);
  const playedTrack = useRef<TrackId>("chill");

  const pushToast = useCallback((toast: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, ...toast }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 1450);
  }, []);

  const handleEvent = useCallback(
    (event: UiEvent) => {
      if (event.kind === "toast") pushToast({ text: event.text, sub: event.sub, color: event.color });
      else if (event.kind === "judgement") {
        setJudges((prev) => [...prev.slice(-2), { id: event.id, judgement: event.judgement, combo: event.combo, points: event.points }]);
        window.setTimeout(() => setJudges((prev) => prev.filter((j) => j.id !== event.id)), 700);
      } else if (event.kind === "flash") {
        setFlash({ id: event.id, color: event.color, strength: event.strength });
        window.setTimeout(() => setFlash((f) => (f && f.id === event.id ? null : f)), 170);
      } else if (event.kind === "fever") {
        setFlash({ id: event.id, color: "#ff7ad0", strength: 0.34 });
        window.setTimeout(() => setFlash((f) => (f && f.id === event.id ? null : f)), 260);
      } else if (event.kind === "gameover") {
        setResult({
          score: event.score,
          best: event.best,
          record: event.record,
          maxCombo: event.maxCombo,
          accuracy: event.accuracy,
          rank: event.rank,
          counts: event.counts,
          bauhiniaHits: event.bauhiniaHits,
        });
        setBestMap((prev) => ({ ...prev, [playedTrack.current]: event.best }));
      }
    },
    [pushToast],
  );

  useEffect(() => {
    setBestMap(readAllBest());
    setMuted(readMuted());
    const container = holder.current;
    if (!container) return;
    const canvas = document.createElement("canvas");
    canvas.className = "game-canvas";
    canvas.setAttribute("aria-label", "維港幻彩煙花大師 3D 遊戲畫面");
    container.appendChild(canvas);

    const params = new URLSearchParams(window.location.search);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const lowPower = window.matchMedia?.("(max-width: 520px)").matches ?? false;
    const engine = new FireworksEngine(canvas, {
      reducedMotion: reduced,
      manualClock: params.has("test"),
      quality: params.has("low") || (lowPower && (navigator.hardwareConcurrency ?? 4) <= 4) ? "low" : "high",
      onHud: (state) => {
        hudRef.current = state;
        setHud(state);
      },
      onEvent: handleEvent,
    });
    engineRef.current = engine;
    setMuted(engine.audio.isMuted);

    const onResize = () => engine.world.resize(window.innerWidth, window.innerHeight);
    const onVisibility = () => {
      if (document.hidden) engine.pause();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", onVisibility);

    const testHooks = {
      ready: true,
      getState: () => engine.getState(),
      start: (track?: TrackId) => engine.start(track),
      hit: (lane: number) => engine.hit(lane),
      advance: (seconds: number) => engine.advance(seconds),
      pause: () => engine.pause(),
      resume: () => engine.resume(),
      restart: () => engine.restart(),
      quit: () => engine.quitToTitle(),
      setMuted: (value: boolean) => engine.setMuted(value),
      toggleMute: () => engine.toggleMute(),
      diagnostics: () => engine.world.diagnostics,
      sampleFrame: () => engine.world.sampleFrame(),
      settle: (seconds: number) => engine.settleVisuals(seconds),
      getHud: () => hudRef.current,
    };
    (window as unknown as { __fireworks?: typeof testHooks }).__fireworks = testHooks;

    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      delete (window as unknown as { __fireworks?: unknown }).__fireworks;
      engine.dispose();
      engineRef.current = null;
      canvas.remove();
    };
  }, [handleEvent]);

  const start = useCallback(() => {
    setResult(null);
    setToasts([]);
    setJudges([]);
    playedTrack.current = selected;
    engineRef.current?.start(selected);
  }, [selected]);

  const toggleMute = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.toggleMute();
    setMuted(engine.audio.isMuted);
  }, []);

  const selectTrack = useCallback((id: TrackId) => {
    setSelected(id);
    engineRef.current?.selectTrack(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const key = event.key.toLowerCase();
      const phase = hudRef.current?.phase ?? "title";
      if (["arrowleft", "arrowdown", "arrowright", " ", "1", "2", "3"].includes(key)) event.preventDefault();

      if (key === "p" || key === "escape") {
        if (!event.repeat) engine.togglePause();
        return;
      }
      if (key === "m") {
        if (!event.repeat) toggleMute();
        return;
      }
      if (phase === "title" && (key === "enter" || key === " ")) {
        if (!event.repeat) start();
        return;
      }
      if (phase === "over" && (key === "enter" || key === " " || key === "r")) {
        if (!event.repeat) start();
        return;
      }
      if (phase === "paused" && (key === "enter" || key === " ")) {
        if (!event.repeat) engine.resume();
        return;
      }
      const lane = LANE_KEYS[key];
      if (lane !== undefined && !event.repeat) engine.hit(lane);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [start, toggleMute]);

  const phase = hud?.phase ?? "title";
  const showGame = phase === "playing" || phase === "paused";

  return (
    <main className="game-root" ref={holder} data-testid="game-root">
      <div className="hud-scrim" />
      {flash ? (
        <div
          className="flash-layer"
          style={{
            background: `radial-gradient(circle at 50% 42%, ${flash.color} 0%, transparent 68%)`,
            opacity: flash.strength,
            transition: "opacity 150ms ease-out",
          }}
        />
      ) : null}

      {showGame && hud ? <Hud state={hud} onPause={() => engineRef.current?.togglePause()} /> : null}
      {showGame ? (
        <LaunchPad
          onHit={(lane) => engineRef.current?.hit(lane)}
          disabled={phase === "paused"}
        />
      ) : null}

      {showGame ? (
        <div className="hint-bar">
          <span>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> LAUNCH
          </span>
          <span>
            <kbd>P</kbd> PAUSE
          </span>
          <span>
            <kbd>M</kbd> MUTE
          </span>
        </div>
      ) : null}

      <div className="judge-layer">
        {judges.map((j) => (
          <div key={j.id} className={`judge ${j.judgement}`}>
            <div className="word">
              {j.judgement === "perfect" ? "PERFECT" : j.judgement === "great" ? "GREAT" : "MISS"}
            </div>
            {j.judgement !== "miss" ? <div className="sub">+{j.points.toLocaleString("en-US")}</div> : null}
          </div>
        ))}
      </div>

      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className="toast" style={t.color ? { borderColor: t.color, color: t.color } : undefined}>
            {t.text}
            {t.sub ? <small>{t.sub}</small> : null}
          </div>
        ))}
      </div>

      {phase === "title" ? (
        <TitleScreen
          tracks={TRACKS}
          selected={selected}
          best={bestMap}
          onSelect={selectTrack}
          onStart={start}
          muted={muted}
          onMute={toggleMute}
        />
      ) : null}

      {phase === "paused" ? (
        <PauseOverlay
          onResume={() => engineRef.current?.resume()}
          onRestart={start}
          onQuit={() => {
            engineRef.current?.quitToTitle();
            setResult(null);
          }}
          muted={muted}
          onMute={toggleMute}
        />
      ) : null}

      {phase === "over" && result ? (
        <ResultScreen
          result={result}
          trackName={TRACKS.find((t) => t.id === selected)?.titleCn ?? ""}
          onRestart={start}
          onQuit={() => {
            engineRef.current?.quitToTitle();
            setResult(null);
          }}
        />
      ) : null}

      <div className="vignette" />
    </main>
  );
}
