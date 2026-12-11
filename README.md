# 深海獵食

2.5D 側視角的網頁版大魚吃小魚遊戲，手機和電腦都能玩。畫面用 3D 渲染，玩法在一個 6 km 寬、最深約 1 km 的海洋切面上進行：吃掉比你小的魚、長大，再往更深的海域前進。

## 開發

```sh
pnpm install
pnpm dev          # 本機開發
pnpm dev:host     # 開放區網連線，用手機開 http://<電腦 IP>:5173 測試
pnpm test:unit    # 模擬層單元測試
pnpm build        # 型別檢查＋建置
```

開發模式下可以在主控台用 `window.__game` 操作遊戲，例如傳送到深淵：

```js
const f = __game.world.playerFish('local'); f.x = 1800; f.y = -520; f.size = 8
```

## 部署（Cloudflare Workers）

建置後的 `dist/` 以 Workers 靜態資源發布，設定在 `wrangler.jsonc`；
找不到的路徑一律回 `index.html`，Vue Router 的 history 模式才能直接開任何網址。

```sh
pnpm exec wrangler login   # 第一次使用時登入 Cloudflare
pnpm run deploy            # 型別檢查＋建置，再用 wrangler deploy 發布（pnpm deploy 是 pnpm 內建指令，要加 run）
```

發布後網址為 `https://fish-eat-fish.<你的 workers 子網域>.workers.dev`，要改名稱就改 `wrangler.jsonc` 的 `name`。

## 架構

```
src/game/
  sim/        純 TypeScript 的遊戲模擬，不依賴 three.js 或 DOM
    world.ts      魚、玩家、AI、吃與成長、魚群生成與回收
    species.ts    魚種資料（大小、棲息深度、速度、外觀）
    terrain.ts    海床高度函式（遊玩平面與背景）、深度分區
    spatialHash.ts 2D 鄰近查詢
  render/     three.js 渲染：程序生成魚模型、背景地形與道具、側面跟隨鏡頭
  input/      滑鼠瞄準、鍵盤
  Game.ts     主迴圈：固定 60 Hz 模擬步進＋渲染＋HUD
src/components/  HUD、觸控搖桿、選單、死亡畫面
src/stores/      Pinia：HUD 狀態與最高分
```

### 為多人連線預留的設計

- 模擬只有 x、y 兩個維度（側視角），伺服器運算量和網路流量都和純 2D 遊戲相同。
- `World` 不碰畫面，只吃 `PlayerInput`（方向＋是否衝刺），並回傳 `WorldEvent`。之後可以把它直接放到伺服器（例如 Cloudflare Durable Objects 或 Node + WebSocket）當權威模擬。
- 玩家以字串 id 區分，`World.players` 已經支援多位玩家；魚群會圍繞每位玩家各自生成、遠離所有玩家才回收。
- 地形與道具位置都由座標決定（雜湊、雜訊），伺服器與客戶端不需要傳地圖資料。

## 世界

| 深度 | 分區 | 代表生物 |
|---|---|---|
| 0–120 m | 陽光淺海 | 銀鱗魚、條紋雀鯛、藍背鰺、紅鯛 |
| 120–300 m | 暮光層 | 暮光燈魚、梭鱗魚、巨石斑、灰影鯊 |
| 300–500 m | 午夜層 | 螢光小魚、燈籠巨口 |
| 500 m 以下 | 深淵 | 深淵巨獸 |

出生在西側大陸棚（水深約 38 m），往東海床逐漸下降到 680 m 的深海平原，東邊有一條深約 1000 m 的海溝。
