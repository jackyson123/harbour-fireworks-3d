"use client";

import { BauhiniaIcon, HomeIcon, PlayIcon, RestartIcon, SoundIcon } from "@/components/icons";

export interface ResultData {
  score: number;
  best: number;
  record: boolean;
  maxCombo: number;
  accuracy: number;
  rank: string;
  counts: { perfect: number; great: number; miss: number };
  bauhiniaHits: number;
}

const RANK_LINE: Record<string, string> = {
  S: "完美煙花大師 · 全港為你抬頭",
  A: "維港之光 · 節拍穩到不得了",
  B: "節拍上手 · 再快少少就掂",
  C: "捉到大概 · 練多鋪就齊",
  D: "煙花唔等人 · 再嚟一次",
};

export function PauseOverlay({
  onResume,
  onRestart,
  onQuit,
  muted,
  onMute,
}: {
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  muted: boolean;
  onMute: () => void;
}) {
  return (
    <div className="screen" data-testid="pause-overlay">
      <div className="top-right">
        <button className={`icon-btn${muted ? " off" : ""}`} onClick={onMute} aria-label={muted ? "開啟音效" : "靜音"}>
          <SoundIcon muted={muted} />
        </button>
      </div>
      <div className="modal-title">暫停</div>
      <div className="modal-sub">煙花幫你留住，返嚟再放。</div>
      <div className="modal-row">
        <button className="btn primary" onClick={onResume} data-testid="resume-button">
          <PlayIcon /> 繼續
        </button>
        <button className="btn" onClick={onRestart} data-testid="restart-button">
          <RestartIcon /> 重玩
        </button>
        <button className="btn" onClick={onQuit}>
          <HomeIcon /> 選曲
        </button>
      </div>
    </div>
  );
}

export function ResultScreen({
  result,
  trackName,
  onRestart,
  onQuit,
}: {
  result: ResultData;
  trackName: string;
  onRestart: () => void;
  onQuit: () => void;
}) {
  const accuracy = Math.round(result.accuracy * 1000) / 10;
  return (
    <div className="screen" data-testid="result-screen">
      <div className="result-panel">
        <div className="hud-label" style={{ justifyContent: "center", letterSpacing: "0.3em" }}>
          {trackName}
        </div>
        <div className="rank-badge" data-testid="rank">
          {result.rank}
        </div>
        <div className="modal-sub">{RANK_LINE[result.rank] ?? "好波！"}</div>
        <div className="result-score" data-testid="final-score" style={{ marginTop: 10 }}>
          {result.score.toLocaleString("en-US")}
        </div>
        {result.record ? <div className="record-flag">NEW RECORD</div> : <div className="modal-sub">BEST {result.best.toLocaleString("en-US")}</div>}

        <div className="stat-grid">
          <div className="stat">
            <span className="k">MAX COMBO</span>
            <span className="v">×{result.maxCombo}</span>
          </div>
          <div className="stat">
            <span className="k">ACCURACY</span>
            <span className="v">{accuracy}%</span>
          </div>
          <div className="stat">
            <span className="k">PERFECT</span>
            <span className="v" style={{ color: "#ffe6a8" }}>
              {result.counts.perfect}
            </span>
          </div>
          <div className="stat">
            <span className="k">GREAT</span>
            <span className="v" style={{ color: "#9fe8ff" }}>
              {result.counts.great}
            </span>
          </div>
          <div className="stat">
            <span className="k">MISS</span>
            <span className="v" style={{ color: "#ff9aa8" }}>
              {result.counts.miss}
            </span>
          </div>
          <div className="stat">
            <span className="k">洋紫荊</span>
            <span className="v" style={{ color: "#ff9ede" }}>
              {result.bauhiniaHits}
            </span>
          </div>
        </div>

        <div className="modal-row">
          <button className="btn primary" onClick={onRestart} data-testid="result-restart">
            <RestartIcon /> 再放一次
          </button>
          <button className="btn" onClick={onQuit} data-testid="result-quit">
            <BauhiniaIcon className="flower" /> 換曲目
          </button>
        </div>
      </div>
    </div>
  );
}
