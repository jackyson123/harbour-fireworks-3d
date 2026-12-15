"use client";

import type { TrackPreset, TrackId } from "@/lib/game/chart";
import { SoundIcon, SparkIcon } from "@/components/icons";

interface Props {
  tracks: TrackPreset[];
  selected: TrackId;
  best: Partial<Record<TrackId, number>>;
  onSelect: (id: TrackId) => void;
  onStart: () => void;
  muted: boolean;
  onMute: () => void;
}

export function TitleScreen({ tracks, selected, best, onSelect, onStart, muted, onMute }: Props) {
  return (
    <div className="screen" data-testid="title-screen">
      <div className="top-right">
        <button className={`icon-btn${muted ? " off" : ""}`} onClick={onMute} aria-label={muted ? "開啟音效" : "靜音"}>
          <SoundIcon muted={muted} />
        </button>
      </div>

      <div className="title-eyebrow">Victoria Harbour · Night Rhythm Arcade</div>
      <h1 className="title-main">維港幻彩煙花大師</h1>
      <div className="title-sub">HARBOUR FIREWORKS 3D</div>
      <p className="title-tagline">三條發射線、五瓣洋紫荊，跟住節拍放亮整個維港。</p>

      <div className="track-grid" data-testid="track-grid">
        {tracks.map((track) => {
          const score = best[track.id] ?? 0;
          return (
            <button
              key={track.id}
              className={`track-card${selected === track.id ? " selected" : ""}`}
              style={{ ["--accent" as string]: track.accent }}
              onClick={() => onSelect(track.id)}
              data-testid={`track-${track.id}`}
              aria-pressed={selected === track.id}
            >
              <div className="name">{track.titleCn}</div>
              <div className="en">{track.titleEn}</div>
              <div className="meta">
                <span className="bpm">{track.bpm} BPM</span>
                <span className="diff-dots" aria-label={`難度 ${track.difficulty}/3`}>
                  {[1, 2, 3].map((i) => (
                    <i key={i} className={i <= track.difficulty ? "on" : undefined} />
                  ))}
                </span>
              </div>
              <div className="best">{score > 0 ? `BEST ${score.toLocaleString("en-US")}` : "未有紀錄"}</div>
            </button>
          );
        })}
      </div>

      <button className="cta" onClick={onStart} data-testid="start-button">
        開始 <SparkIcon />
      </button>

      <div className="controls-hint">
        <span>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> 三線發射
        </span>
        <span>
          <kbd>1</kbd>
          <kbd>2</kbd>
          <kbd>3</kbd> 都可以
        </span>
        <span>
          <kbd>←</kbd>
          <kbd>↓</kbd>
          <kbd>→</kbd> 手機就撳掣
        </span>
        <span>
          <kbd>P</kbd> 暫停 · <kbd>M</kbd> 靜音
        </span>
      </div>
    </div>
  );
}
