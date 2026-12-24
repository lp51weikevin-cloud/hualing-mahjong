# 花綾麻將亂鬥 — 2.5D 真絨毛精靈圖包（v1）

本圖包為四隻定案 Jellycat 風格絨毛角色（花貓 `cat`、小狐 `fox`、棕熊 `bear`、白兔 `rabbit`）的完整 2.5D 精靈圖資產，專供 `v6_3d_playable`（Three.js `0.160.1` / iPad 瀏覽器）整合使用。

## 總覽規格
- **總張數**：56 張（每隻角色 14 張：牌桌模式 3 張 ＋ 大亂鬥模式 11 張）
- **檔案格式**：RGBA WebP（quality 90，已做 RGB 邊緣色溢處理消除 bilinear 黑邊）
- **畫布尺寸**：統一 `512 × 576`（寬高比 `0.8889`，預留頭頂暈眩星星空間，無任何裁切）
- **總容量**：**0.876 MB（918,328 bytes）**（單張約 7～25 KB，iPad 載入與渲染極輕量）
- **算圖來源**：Blender 4.3.2 Cycles CPU（48 取樣＋OIDN 降噪，完整保留真實絨毛質感）
- **完整中繼資料**：請讀取同目錄 `MANIFEST.json`（含每張圖的 `anchor_x`、`anchor_y`、`hand_anchor_x`、`hand_anchor_y`、`bbox_px`、`bytes`）

## 遊戲鏡頭對齊參數（源自 `v6_3d_playable`）

### 1. 牌桌模式（`game.js`：`CAM=(0, 4.35, 3.35)`、`LOOK=(0, 1.0, -0.25)`、`FOV=39°`、椅墊頂面 `y=0.64`）
| 角色 | 座位 | 算圖俯角 (Pitch) | 算圖方位 (Yaw) | 畫面朝向 | 錨點 `(anchor_x, anchor_y)` |
|---|---|---:|---:|---|---|
| `bear` 棕熊 | 北家（對家） | 31.3° | 0.0° | 正面朝向玩家 | `(0.5000, 0.7359)` |
| `fox` 小狐 | 西家（左家） | 39.9° | -52.7° | 朝右面向牌桌 | `(0.5000, 0.7041)` |
| `rabbit` 白兔 | 東家（右家） | 39.9° | +52.7° | 朝左面向牌桌 | `(0.5000, 0.7003)` |
| `cat` 花貓 | 南家（玩家） | 32.0° | -18.0° | 前 3/4 偏右（UI／過場／重播用） | `(0.5000, 0.7381)` |

### 2. 大亂鬥模式（`brawl.js`：`CAM=(0, 10.2, 8.2)`、`LOOK=(0, 0.2, -0.4)`、`FOV=45°`）
- **統一算圖俯角**：**49.3°**（`FOV = 45°`）
- **統一落地錨點**：`(anchor_x, anchor_y) = (0.5000, 0.6572)`（雙腳落地中心點 `y = 0`）
- **方向規則**：
  - `brawl_walk_1..4` 與 `brawl_throw_windup / release` 皆為**朝右**算圖；角色朝左移動或朝左砸人時，直接設 `mesh.scale.x = -1` 水平翻轉即可！
  - `brawl_walk_back_1..2` 為朝北背影走路循環。
  - `brawl_throw_windup` 與 `brawl_throw_release` **未烘焙道具**，請依 `MANIFEST.json` 的 `hand_anchor_x / hand_anchor_y` 將 3D 道具（木椅、麻將牌、抱枕、茶杯）掛在手掌位置（朝左翻轉時水平鏡像 `1.0 - hand_anchor_x`）。

## 每隻角色檔案清單（`sprites/{char}/`）
- **牌桌模式（3 張）**：`table_normal.webp`、`table_hit.webp`、`table_battered.webp`
- **大亂鬥模式（11 張）**：
  - 待機：`brawl_idle_front.webp`
  - 走路 4 格循環（朝右）：`brawl_walk_1.webp` ～ `brawl_walk_4.webp`
  - 背影走路 2 格循環：`brawl_walk_back_1.webp`、`brawl_walk_back_2.webp`
  - 砸人動作：`brawl_throw_windup.webp`、`brawl_throw_release.webp`
  - 受傷狀態：`brawl_hit.webp`、`brawl_battered.webp`

## Three.js `0.160.1` 整合範例（平行鏡頭平面立牌，不浮空不壓扁）

> **關鍵技巧**：因為精靈圖已依真實遊戲鏡頭俯角預先算圖，立牌必須**完全平行鏡頭平面**（`mesh.quaternion.copy(camera.quaternion)`），並把幾何體原點偏移到 `(anchor_x, anchor_y)`，這樣屁股會穩穩貼在椅墊 `y = 0.64` 上、雙腳會穩穩踩在地板 `y = 0` 上，完全不會浮空或透視變形！

```js
import * as THREE from 'three';

/**
 * 建立對齊錨點的 2.5D 絨毛立牌
 * @param {THREE.Texture} tex - 載入的 WebP 貼圖（tex.colorSpace = THREE.SRGBColorSpace）
 * @param {number} worldHeight - 立牌在 Three.js 世界中的高度（例如牌桌約 2.1～2.4，亂鬥約 2.2）
 * @param {number} anchorX - 來自 MANIFEST.json（0~1，左到右，預設 0.5）
 * @param {number} anchorY - 來自 MANIFEST.json（0~1，上到下，例如牌桌 ~0.70-0.74、亂鬥 0.6572）
 */
export function createPlushBillboard(tex, worldHeight, anchorX = 0.5, anchorY = 0.7) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const aspect = 512 / 576;
  const w = worldHeight * aspect;
  const h = worldHeight;

  // 將原點 (0,0,0) 對齊至 (anchorX, anchorY)
  const geo = new THREE.PlaneGeometry(w, h);
  const offsetX = (0.5 - anchorX) * w;
  const offsetY = (anchorY - 0.5) * h;
  geo.translate(offsetX, offsetY, 0);

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = { w, h, anchorX, anchorY };
  return mesh;
}

// 每幀更新：讓立牌完全平行鏡頭平面，並支援朝左水平翻轉
export function syncPlushBillboard(mesh, camera, flipX = false) {
  mesh.quaternion.copy(camera.quaternion);
  mesh.scale.x = flipX ? -Math.abs(mesh.scale.x) : Math.abs(mesh.scale.x);
}

// 計算砸人道具掛載點（轉換到世界座標）
export function getPropAttachWorldPos(mesh, handAnchorX, handAnchorY, flipX = false) {
  const { w, h, anchorX, anchorY } = mesh.userData;
  const lx = (handAnchorX - anchorX) * w * (flipX ? -1 : 1);
  const ly = (anchorY - handAnchorY) * h;
  return new THREE.Vector3(lx, ly, 0.08).applyMatrix4(mesh.matrixWorld);
}
```

## 視覺驗證總覽圖
- 牌桌模式總覽：`/workspace/art-editor/pack_25d_table_verify.png`
- 大亂鬥模式總覽：`/workspace/art-editor/pack_25d_brawl_verify.png`
