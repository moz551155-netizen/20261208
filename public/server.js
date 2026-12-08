// 載入 Express 與 WebSocket 套件
const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');

// 建立 Express 應用與 HTTP 伺服器
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// 連線人數上限設定為 5 人
const MAX_PLAYERS = 5;
// 埠號由雲端環境變數指定，本機預設 3000
const PORT = process.env.PORT || 3000;

// 允許跨網域連線（讓 GitHub Pages 前端可順利連線）
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  next();
});

// 健康檢查路由
app.get('/', (req, res) => {
  res.json({ status: 'ok', players: players.size, maxPlayers: MAX_PLAYERS });
});

// 儲存目前在線玩家：socket -> playerData
const players = new Map();
let nextPlayerId = 1;

// 廣播訊息給所有已連線玩家（可排除特定 socket）
function broadcast(payload, excludeSocket = null) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach(client => {
    if (client.readyState === 1 && client !== excludeSocket && players.has(client)) {
      client.send(raw);
    }
  });
}

// 清理並驗證客戶端傳來的角色設定
function sanitizeConfig(incoming = {}) {
  const rawNick = typeof incoming.nickname === 'string' ? incoming.nickname.trim().slice(0, 12) : '';
  return {
    nickname: rawNick || '旅人',
    shirtColor: typeof incoming.shirtColor === 'string' ? incoming.shirtColor : '#ec407a',
    hairColor: typeof incoming.hairColor === 'string' ? incoming.hairColor : '#4e342e',
    hasHat: Boolean(incoming.hasHat),
    hasBackpack: Boolean(incoming.hasBackpack),
    hasPet: incoming.hasPet !== undefined ? Boolean(incoming.hasPet) : true
  };
}

// 處理 WebSocket 連線
wss.on('connection', ws => {
  // 超過 5 人上限則拒絕連線並關閉
  if (players.size >= MAX_PLAYERS) {
    ws.send(JSON.stringify({ type: 'room_full', maxPlayers: MAX_PLAYERS }));
    ws.close(4000, 'Room full');
    return;
  }

  // 建立新玩家初始資料（固定初始暱稱為「旅人」，略微錯開出生點避免重疊）
  const id = `player_${nextPlayerId++}`;
  const offset = (players.size - 2) * 0.9;
  const playerData = {
    id,
    pos: { x: 14 + offset, y: 1.5, z: -12 },
    config: {
      nickname: '旅人',
      shirtColor: '#ec407a',
      hairColor: '#4e342e',
      hasHat: false,
      hasBackpack: false,
      hasPet: true
    }
  };
  players.set(ws, playerData);

  // 回傳自己的 ID、人數上限與目前所有在線玩家清單
  const snapshot = Array.from(players.values());
  ws.send(JSON.stringify({
    type: 'welcome',
    id,
    maxPlayers: MAX_PLAYERS,
    players: snapshot
  }));

  // 通知其他玩家有新玩家加入
  broadcast({ type: 'player_joined', player: playerData }, ws);

  // 接收客戶端訊息
  ws.on('message', rawData => {
    const me = players.get(ws);
    if (!me) return;

    let msg;
    try {
      msg = JSON.parse(rawData.toString());
    } catch {
      return;
    }

    // 更新移動座標
    if (msg.type === 'move' && msg.pos) {
      const nx = Number(msg.pos.x);
      const ny = Number(msg.pos.y);
      const nz = Number(msg.pos.z);
      if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
        me.pos = { x: nx, y: ny, z: nz };
        broadcast({ type: 'player_move', id: me.id, pos: me.pos }, ws);
      }
    }

    // 更新角色外觀與暱稱
    if (msg.type === 'config' && msg.config) {
      me.config = sanitizeConfig(msg.config);
      broadcast({ type: 'player_config', id: me.id, config: me.config }, ws);
    }
  });

  // 玩家斷線時移除並廣播離開
  ws.on('close', () => {
    const leftPlayer = players.get(ws);
    if (!leftPlayer) return;
    players.delete(ws);
    broadcast({ type: 'player_left', id: leftPlayer.id });
  });

  // 發生連線錯誤時安全移除
  ws.on('error', () => {
    const errPlayer = players.get(ws);
    if (!errPlayer) return;
    players.delete(ws);
    broadcast({ type: 'player_left', id: errPlayer.id });
  });
});

// 啟動伺服器
server.listen(PORT, () => {
  console.log(`Multiplayer server running on port ${PORT} (max ${MAX_PLAYERS} players)`);
});
