# 維港幻彩煙花大師 3D · Harbour Fireworks 3D

三線節奏煙花遊戲：跟住 95 / 120 / 138 BPM 的節拍，在維多利亞港夜空放出菊花、柳葉、圓環與洋紫荊煙花。

**Live:** https://harbour-fireworks-3d.vercel.app

![維港幻彩煙花大師 3D](/og.png)

一個以 Next.js 15、TypeScript、Tailwind CSS 4、Three.js 同 Web Audio API 砌成的 3D 維港夜景節奏遊戲 — 所有音效同音樂都是即時合成，無任何音檔或網絡請求。

---

## 玩法（一開就玩得明）

1. 揀一首曲，按「開始」。
2. 天上有三個 **發光計時圈**，顏色對應左／中／右三條發射線。
3. 光圈收窄到最貼合的一刻，撳對應的 **LAUNCH** 掣（或鍵盤），煙花就會由浮躉升空爆開。
4. **PERFECT**（±75ms）／**GREAT**（±160ms）會加分同儲 Combo；漏咗就 **MISS**，Combo 歸零。
5. **Fever 計量**儲滿會進入「璀璨連鎖」：8 拍內全部分數 ×2，仲會自動加放煙花。
6. 每逢第 3 個 4 小節會出現 **洋紫荊 Bonus**：擊中中心線的洋紫荊光圈，額外 +4,500 分（再乘 Combo／Fever）。

### 操作

| 動作 | 手機 | 電腦 |
| --- | --- | --- |
| 發射左／中／右 | 撳底部三個 LAUNCH 掣 | `A` `S` `D`、`1` `2` `3` 或 `←` `↓` `→` |
| 暫停 | 左上角暫停掣 | `P` 或 `Esc` |
| 靜音 | 選曲頁右上角 | `M` |
| 開始 / 再玩 | 開始掣 | `Enter` 或 `Space` |

## 曲目

| 曲目 | BPM | 難度 | 特點 |
| --- | --- | --- | --- |
| 維港夜韻 Chill Harbour | 95 | ★ | 慢拍、留白多，適合熱身 |
| 倒數煙花 Countdown | 120 | ★★ | 標準倒數節奏，左右開弓 |
| 霓虹狂熱 Neon Fever | 138 | ★★★ | 密集八分音符與追逐型拍子 |

每首曲的譜面都由固定種子生成，所以同一首歌每次的拍子都一樣（可以練）。最高分存在瀏覽器 localStorage。

## 畫面

- **3D 維港夜景**：IFC、中銀大廈、會展新翼、中環廣場、The Center 同三層樓群，全部由程式生成，窗戶用 canvas 畫的發光貼圖。
- **水面**：自訂 GLSL shader — 微波、城市燈光破碎倒影、燈膽反光，加浮躉的倒影光柱。
- **三艘煙花浮躉**：深色鋼殼、lane 色燈邊、洋紫荊徽號、發射台。
- **六種煙花**：菊花（chrysanthemum）、洋紫荊（五瓣、面向鏡頭）、圓環、柳葉（willow）、棕櫚（palm）、雙層（double），全部用預先配置好的粒子池，有拖尾殘影、閃礫同爆閃。
- **後處理**：HalfFloat render target + 選擇性 UnrealBloom（threshold 1.02）+ 暗角顆粒。

## 技術

- Next.js 15 App Router、React 19、TypeScript strict、Tailwind CSS 4（設計 token + 自訂 CSS）、Three.js 0.187。
- **0 張圖、0 個音檔**：所有貼圖用 canvas 即時畫，所有聲音用 OscillatorNode / AudioBufferSourceNode 合成。
- **遊戲邏輯**（譜面、判定、Combo、Fever、計分、存檔）是純 TypeScript，同畫面完全分離，方便測試。
- **效能**：粒子池、合併幾何、共用材質、每首歌只建立一次場景；手機用 `low` 畫質（關陰影、較低 DPR）。
- **可及性**：`prefers-reduced-motion` 會減低鏡頭震動同粒子；所有掣有 aria-label。

## 開發

```bash
npm install
npm run dev        # http://localhost:3000
npm run build
npm start
npm test           # Vitest：譜面、判定、計分、Fever、存檔
npm run test:e2e   # Playwright：1440×900 / 980×1400 / 390×844
npm run typecheck
```

測試會用 `?test` query 將遊戲時鐘轉做手動模式，再由 `window.__fireworks.advance()` 推進，所以不受 headless 環境的影格率影響。

## 目錄

```
src/lib/game/    chart.ts（譜面）· judge.ts（判定／Fever）· engine.ts（主迴圈）· storage.ts
src/lib/scene/   world.ts · skyline.ts · water.ts · barges.ts · fireworks.ts · audio.ts · textures.ts
src/components/  GameShell.tsx · Hud.tsx · LaunchPad.tsx · TitleScreen.tsx · Screens.tsx
tests/           Vitest 單元測試
e2e/             Playwright 端到端測試
```

## License

MIT © Jacky
