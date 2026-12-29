# 絨毛運動會

手機當遙控器、投影機當大螢幕的小隊合作派對遊戲（最多 80 支手機）。跟麻將各自獨立，是另一個 Render 服務。

- `/` 首頁、`/screen` 大螢幕、`/p?r=房號` 手機
- `server/room.js` 房間、分隊、每關獨立排名與頒獎、休息、代班；`server/games/` 三關規則；`server/questions.js` 內建題目
- `npm test` 規則測試；`node test/load.js wss://網址/ws 60` 壓力測試
- 配樂在 `public/assets/music/`（原創），循環點寫在 `public/js/sound.js`，換曲規則在 `screen.js` 的 `tune()`；換檔案要把網址的 `?v=` 加 1
- 改了圖片或字型要把 `public/js/shared.js` 的 `V` 加 1
