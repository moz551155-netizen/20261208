// 多人連線設定（已填入部署於 Render 的 WebSocket 網址；本機測試可用 ws://localhost:3000）
const MULTIPLAYER_SERVER_URL = 'wss://sakura-island-server.onrender.com';
const MAX_PLAYERS = 5;

// Three.js 與互動狀態變數
let scene, camera, renderer, hemiLight, dirLight;
let isDusk = false, isSceneReady = false;
let clickableMeshes = [], interactables = [], travelers = [], sakuraBursts = [];
let nearbyInteractable = null, wishCount = 0;
let player = null, sakuraPetals = null, targetMarker = null, targetMarkerTimer = 0;

// 多人連線狀態與重連計時器
let wsSocket = null, myPlayerId = null, reconnectTimer = null, manualDisconnect = false;
const remotePlayers = new Map();

// 角色設定面板縮小／放大狀態
let isPanelMinimized = false;

// 攝影機與滑鼠／觸控操作狀態
let viewSize = 36, targetViewSize = 36;
let cameraYaw = Math.PI / 4, targetYaw = Math.PI / 4;
let cameraPitchDeg = 35, targetPitchDeg = 35;
let cameraFocus = new THREE.Vector3(2, 1, 2), targetFocus = new THREE.Vector3(2, 1, 2);
let isLeftDragging = false, isRightDragging = false, prevMouseX = 0, prevMouseY = 0, leftDragDistance = 0;

// 手機觸控狀態（單指：上方移動鏡頭、下方轉動視角、輕觸行走；雙指：捏合縮放）
let isTouching = false, touchMode = null, isPinching = false, prevPinchDist = 0;
let prevTouchX = 0, prevTouchY = 0, touchMoveDistance = 0, lastTouchX = 0, lastTouchY = 0;

function setup() {
  try {
    if (typeof THREE === 'undefined' || typeof buildSceneEnvironment !== 'function') {
      throw new Error('Three.js 或 scene.js 未完整載入');
    }
    noCanvas();
    const w = Math.max(windowWidth || window.innerWidth || 800, 1);
    const h = Math.max(windowHeight || window.innerHeight || 600, 1);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffd6e4);
    scene.fog = new THREE.Fog(0xffd6e4, 50, 140);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    document.body.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
    setupTouchControls(renderer.domElement);

    camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 500);
    updateCameraPosition();
    setupLights();

    const env = buildSceneEnvironment(scene);
    clickableMeshes = env.clickableMeshes;
    interactables = env.interactables;
    sakuraPetals = new SakuraPetalSystem(scene, env.sakuraTrees, 24);

    player = new PlayerCharacter(scene, { x: 14, y: 1.5, z: -12 }, {
      nickname: '旅人', shirtColor: '#ec407a', hairColor: '#4e342e', hasPet: true
    });

    const markerGeo = new THREE.RingGeometry(0.28, 0.45, 24);
    markerGeo.rotateX(-Math.PI / 2);
    targetMarker = new THREE.Mesh(
      markerGeo,
      new THREE.MeshBasicMaterial({ color: 0xff4081, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    targetMarker.visible = false;
    scene.add(targetMarker);

    setupTravelers();
    createPlayerCustomizationUI();
    createInteractionPromptUI();
    connectMultiplayer();
    isSceneReady = true;
  } catch (err) {
    console.error('初始化錯誤：', err);
    document.body.style.backgroundColor = '#ffd6e4';
    document.body.innerHTML = `<pre style="padding:20px;font-family:monospace;color:#222;">${err.message}</pre>`;
  }
}

// 計算兩指觸控之間的距離
function getTouchDistance(t1, t2) {
  return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
}

// 綁定手機觸控事件：雙指縮放、單指滑動上方移動鏡頭、滑動下方轉動視角、點擊地面行走
function setupTouchControls(canvasEl) {
  canvasEl.style.touchAction = 'none';

  canvasEl.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      // 切換為雙指縮放模式，避免誤觸地面行走或單指拖曳
      isPinching = true;
      isTouching = false;
      touchMode = null;
      touchMoveDistance = 999;
      prevPinchDist = Math.max(getTouchDistance(e.touches[0], e.touches[1]), 1);
      return;
    }

    if (e.touches.length === 1 && !isPinching) {
      const t = e.touches[0];
      const h = Math.max(window.innerHeight || 1, 1);
      isTouching = true;
      // 螢幕下方（>= 55% 高度）轉動視角；螢幕上方（< 55% 高度）移動鏡頭
      touchMode = t.clientY >= h * 0.55 ? 'yaw' : 'pan';
      prevTouchX = lastTouchX = t.clientX;
      prevTouchY = lastTouchY = t.clientY;
      touchMoveDistance = 0;
    }
  }, { passive: true });

  canvasEl.addEventListener('touchmove', e => {
    if (e.touches.length === 2) {
      e.preventDefault();
      isPinching = true;
      isTouching = false;
      const dist = Math.max(getTouchDistance(e.touches[0], e.touches[1]), 1);
      const deltaDist = dist - prevPinchDist;
      prevPinchDist = dist;
      // 雙指張開放大（縮小 viewSize），雙指捏合縮小（放大 viewSize）
      targetViewSize = constrain(targetViewSize - deltaDist * 0.08, 15, 75);
      return;
    }

    if (!isTouching || isPinching || e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    const dx = t.clientX - prevTouchX;
    const dy = t.clientY - prevTouchY;
    touchMoveDistance += Math.hypot(t.clientX - lastTouchX, t.clientY - lastTouchY);
    lastTouchX = t.clientX;
    lastTouchY = t.clientY;
    prevTouchX = t.clientX;
    prevTouchY = t.clientY;

    if (touchMode === 'yaw') {
      targetYaw -= dx * 0.012;
    } else if (touchMode === 'pan') {
      const fwd = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
      const right = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
      const pan = viewSize * 0.0022;
      targetFocus.addScaledVector(right, -dx * pan).addScaledVector(fwd, dy * pan);
      targetFocus.x = constrain(targetFocus.x, -45, 45);
      targetFocus.z = constrain(targetFocus.z, -45, 45);
    }
  }, { passive: false });

  canvasEl.addEventListener('touchend', e => {
    if (e.touches.length === 1 && isPinching) {
      // 雙指放開剩下一指時，重置單指狀態，避免殘留觸發點擊行走
      isPinching = false;
      isTouching = false;
      touchMode = null;
      touchMoveDistance = 999;
      return;
    }

    if (e.touches.length === 0) {
      if (isPinching) {
        isPinching = false;
        isTouching = false;
        touchMode = null;
        return;
      }
      if (isTouching && touchMoveDistance < 10) {
        handleCanvasClickMove(lastTouchX, lastTouchY);
      }
      isTouching = false;
      touchMode = null;
    }
  }, { passive: true });
}

// 在神社或繪馬架上方小型噴發櫻花花瓣
function triggerSakuraBurstAt(target) {
  if (!scene || !target || typeof SakuraBurstEffect !== 'function') return;
  const burstY = target.type === 'shrine' ? 3.2 : 2.1;
  sakuraBursts.push(new SakuraBurstEffect(scene, target.x, burstY, target.z, target.type === 'shrine' ? 42 : 30));
}

// 清除所有遠端玩家物件
function clearRemotePlayers() {
  remotePlayers.forEach(rp => rp.dispose());
  remotePlayers.clear();
}

// 排程自動重新連線（若伺服器剛喚醒或短暫斷線）
function scheduleReconnect() {
  if (manualDisconnect || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectMultiplayer();
  }, 3000);
}

// 連線至多人伺服器（上限 5 人）
function connectMultiplayer() {
  if (!MULTIPLAYER_SERVER_URL || MULTIPLAYER_SERVER_URL.includes('YOUR-SERVER-URL')) {
    showFeedbackMessage('單機預覽模式：請設定 MULTIPLAYER_SERVER_URL 啟用多人連線');
    return;
  }

  if (wsSocket && (wsSocket.readyState === WebSocket.OPEN || wsSocket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    wsSocket = new WebSocket(MULTIPLAYER_SERVER_URL);
  } catch {
    scheduleReconnect();
    return;
  }

  wsSocket.addEventListener('open', () => {
    showFeedbackMessage('已連線至多人伺服器（上限 5 人）');
    sendPlayerConfig();
    if (player) sendPlayerMove(player.pos);
  });

  wsSocket.addEventListener('message', event => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'room_full') {
      manualDisconnect = true;
      showFeedbackMessage(`房間已滿（上限 ${msg.maxPlayers || MAX_PLAYERS} 人），目前以單機模式瀏覽`);
      return;
    }

    if (msg.type === 'welcome') {
      myPlayerId = msg.id;
      clearRemotePlayers();
      const list = Array.isArray(msg.players) ? msg.players : [];
      list.forEach(p => {
        if (!p || !p.id) return;
        if (p.id === myPlayerId) {
          if (player && p.pos) {
            const safe = resolveObstacleCollision(p.pos.x, p.pos.z, 0.36, player.pos);
            player.pos.set(safe.x, getGroundHeightAt(safe.x, safe.z), safe.z);
            player.mesh.position.copy(player.pos);
          }
        } else {
          addOrUpdateRemotePlayer(p);
        }
      });
      showFeedbackMessage(`連線成功！目前在線 ${list.length}/${msg.maxPlayers || MAX_PLAYERS} 人`);
    }

    if (msg.type === 'player_joined' && msg.player && msg.player.id !== myPlayerId) {
      addOrUpdateRemotePlayer(msg.player);
      showFeedbackMessage(`${msg.player.config?.nickname || '旅人'} 加入場景`);
    }

    if (msg.type === 'player_move' && msg.id && msg.id !== myPlayerId) {
      let rp = remotePlayers.get(msg.id);
      if (!rp && msg.pos) {
        addOrUpdateRemotePlayer({ id: msg.id, pos: msg.pos, config: { nickname: '旅人' } });
        rp = remotePlayers.get(msg.id);
      }
      if (rp && msg.pos) rp.setTargetPos(msg.pos);
    }

    if (msg.type === 'player_config' && msg.id && msg.id !== myPlayerId) {
      let rp = remotePlayers.get(msg.id);
      if (!rp) {
        addOrUpdateRemotePlayer({ id: msg.id, pos: { x: 14, y: 1.5, z: -12 }, config: msg.config });
        rp = remotePlayers.get(msg.id);
      } else if (msg.config) {
        rp.applyConfig(msg.config);
      }
    }

    if (msg.type === 'player_left' && msg.id) {
      const rp = remotePlayers.get(msg.id);
      if (rp) {
        rp.dispose();
        remotePlayers.delete(msg.id);
      }
    }
  });

  wsSocket.addEventListener('close', () => {
    clearRemotePlayers();
    wsSocket = null;
    scheduleReconnect();
  });

  wsSocket.addEventListener('error', () => {
    // 交由 close 事件與排程重連處理
  });
}

// 新增或更新遠端玩家物件
function addOrUpdateRemotePlayer(p) {
  if (!scene || !p || !p.id || p.id === myPlayerId || typeof RemotePlayer !== 'function') return;
  let rp = remotePlayers.get(p.id);
  if (!rp) {
    rp = new RemotePlayer(scene, p);
    remotePlayers.set(p.id, rp);
  } else {
    if (p.pos) rp.setTargetPos(p.pos);
    if (p.config) rp.applyConfig(p.config);
  }
}

// 傳送自己的移動目標座標給伺服器
function sendPlayerMove(dest) {
  if (wsSocket && wsSocket.readyState === WebSocket.OPEN && dest) {
    wsSocket.send(JSON.stringify({
      type: 'move',
      pos: { x: dest.x, y: dest.y, z: dest.z }
    }));
  }
}

// 傳送自己的角色外觀與暱稱設定給伺服器
function sendPlayerConfig() {
  if (player && wsSocket && wsSocket.readyState === WebSocket.OPEN) {
    wsSocket.send(JSON.stringify({
      type: 'config',
      config: { ...player.config }
    }));
  }
}

// 切換黃昏與白天（L 鍵）
function toggleDuskMode() {
  isDusk = !isDusk;
  if (!scene) return;
  if (isDusk) {
    scene.background.setHex(0xf48c6b);
    scene.fog = new THREE.Fog(0xf48c6b, 45, 130);
    if (hemiLight) { hemiLight.color.setHex(0xffb38a); hemiLight.groundColor.setHex(0x5c4b6e); }
    if (dirLight) { dirLight.color.setHex(0xff8a50); dirLight.position.set(28, 22, -25); dirLight.intensity = 0.92; }
    showFeedbackMessage('已切換為黃昏景色（再按一次 L 鍵復原）');
  } else {
    scene.background.setHex(0xffd6e4);
    scene.fog = new THREE.Fog(0xffd6e4, 50, 140);
    if (hemiLight) { hemiLight.color.setHex(0xfff0f5); hemiLight.groundColor.setHex(0xd0e8f2); }
    if (dirLight) { dirLight.color.setHex(0xfffdf5); dirLight.position.set(-25, 45, 25); dirLight.intensity = 0.85; }
    showFeedbackMessage('已復原為白天景色');
  }
}

// 切換角色設定面板縮小／放大（手機與桌機皆支援）
function setCustomizationPanelMinimized(minimized) {
  isPanelMinimized = minimized;
  const fullBox = document.getElementById('cfg-panel-body');
  const miniBtn = document.getElementById('cfg-mini-icon-btn');
  const panel = document.getElementById('cfg-panel-card');
  if (!fullBox || !miniBtn || !panel) return;

  if (isPanelMinimized) {
    fullBox.style.display = 'none';
    miniBtn.style.display = 'flex';
    panel.style.width = 'auto';
    panel.style.padding = '0';
    panel.style.background = 'transparent';
    panel.style.boxShadow = 'none';
    panel.style.backdropFilter = 'none';
  } else {
    fullBox.style.display = 'block';
    miniBtn.style.display = 'none';
    panel.style.width = 'min(248px, calc(100vw - 28px))';
    panel.style.padding = '14px 16px';
    panel.style.background = 'rgba(255,255,255,0.92)';
    panel.style.boxShadow = '0 8px 24px rgba(0,0,0,0.14)';
    panel.style.backdropFilter = 'blur(8px)';
  }
}

// 右上角角色設定面板（支援縮小為圖標，點擊圖標再放大）
function createPlayerCustomizationUI() {
  const panel = document.createElement('div');
  panel.id = 'cfg-panel-card';
  panel.style.cssText = `
    position:fixed;top:14px;right:14px;width:min(248px,calc(100vw - 28px));padding:14px 16px;border-radius:14px;
    background:rgba(255,255,255,0.92);backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(0,0,0,0.14);
    font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;font-size:13px;color:#263238;z-index:100;
  `;

  panel.innerHTML = `
    <button id="cfg-mini-icon-btn" type="button" title="展開角色設定" aria-label="展開角色設定" style="
      display:none;align-items:center;justify-content:center;width:46px;height:46px;border:none;border-radius:50%;
      background:linear-gradient(135deg,#ec407a,#ad1457);color:#fff;font-size:20px;
      box-shadow:0 6px 18px rgba(173,20,87,0.35);cursor:pointer;
    ">🎨</button>

    <div id="cfg-panel-body">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <div style="font-weight:700;font-size:15px;color:#ad1457;">角色設定</div>
        <button id="cfg-minimize-btn" type="button" title="縮小視窗" aria-label="縮小視窗" style="
          width:26px;height:26px;border:none;border-radius:8px;background:#fce4ec;color:#ad1457;
          font-weight:700;font-size:15px;line-height:1;cursor:pointer;
        ">－</button>
      </div>
      <div style="margin-bottom:8px;">
        <label style="display:block;margin-bottom:3px;font-weight:600;">玩家暱稱</label>
        <input id="cfg-nickname" type="text" maxlength="12" value="旅人"
          style="width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #cfd8dc;border-radius:8px;font-size:13px;" />
      </div>
      <div style="display:flex;gap:8px;margin-bottom:8px;">
        <div style="flex:1;"><label style="display:block;margin-bottom:3px;font-weight:600;">衣服顏色</label>
          <input id="cfg-shirt" type="color" value="#ec407a" style="width:100%;height:32px;border:none;cursor:pointer;background:transparent;" /></div>
        <div style="flex:1;"><label style="display:block;margin-bottom:3px;font-weight:600;">頭髮顏色</label>
          <input id="cfg-hair" type="color" value="#4e342e" style="width:100%;height:32px;border:none;cursor:pointer;background:transparent;" /></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input id="cfg-hat" type="checkbox" /> 戴帽子</label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input id="cfg-backpack" type="checkbox" /> 背背包</label>
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input id="cfg-pet" type="checkbox" checked /> 帶著寵物</label>
      </div>
      <div style="font-size:11.5px;color:#546e7a;line-height:1.45;border-top:1px solid #eceff1;padding-top:8px;">
        • 點擊／左鍵地面：角色移動<br/>• 雙指捏合／滾輪：放大縮小畫面<br/>• 滑動上方移動鏡頭／滑動下方轉視角
      </div>
    </div>
  `;

  document.body.appendChild(panel);
  ['mousedown', 'mouseup', 'wheel', 'touchstart', 'touchmove', 'touchend'].forEach(ev => {
    panel.addEventListener(ev, e => e.stopPropagation());
  });

  document.getElementById('cfg-minimize-btn').addEventListener('click', () => setCustomizationPanelMinimized(true));
  document.getElementById('cfg-mini-icon-btn').addEventListener('click', () => setCustomizationPanelMinimized(false));

  // 在窄螢幕手機上預設縮小為圖標，方便看全畫面，點圖標即可展開
  if ((window.innerWidth || windowWidth || 800) <= 640) {
    setCustomizationPanelMinimized(true);
  }

  const sync = () => {
    if (!player) return;
    player.applyConfig({
      nickname: document.getElementById('cfg-nickname').value,
      shirtColor: document.getElementById('cfg-shirt').value,
      hairColor: document.getElementById('cfg-hair').value,
      hasHat: document.getElementById('cfg-hat').checked,
      hasBackpack: document.getElementById('cfg-backpack').checked,
      hasPet: document.getElementById('cfg-pet').checked
    });
    sendPlayerConfig();
  };

  ['cfg-nickname', 'cfg-shirt', 'cfg-hair', 'cfg-hat', 'cfg-backpack', 'cfg-pet'].forEach(id => {
    const el = document.getElementById(id);
    el.addEventListener('input', sync);
    el.addEventListener('change', sync);
  });
}

// 底部祈願／參拜互動按鍵與訊息
function createInteractionPromptUI() {
  const wrap = document.createElement('div');
  wrap.style.cssText = `
    position:fixed;left:50%;bottom:24px;transform:translateX(-50%);display:flex;flex-direction:column;
    align-items:center;gap:8px;z-index:120;pointer-events:none;font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;
  `;
  wrap.innerHTML = `
    <div id="interaction-feedback" style="display:none;padding:8px 16px;border-radius:999px;background:rgba(38,50,56,0.88);color:#fff;font-size:13px;"></div>
    <button id="interaction-action-btn" style="
      display:none;pointer-events:auto;padding:10px 22px;border:none;border-radius:999px;
      background:linear-gradient(135deg,#e53935,#fb8c00);color:#fff;font-size:14px;font-weight:700;cursor:pointer;
    "></button>
  `;
  document.body.appendChild(wrap);

  const btn = document.getElementById('interaction-action-btn');
  ['mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(ev => btn.addEventListener(ev, e => e.stopPropagation()));
  btn.addEventListener('click', () => {
    if (!nearbyInteractable || !player) return;
    wishCount += 1;
    triggerSakuraBurstAt(nearbyInteractable);
    const name = (player.config.nickname || '旅人').trim() || '旅人';
    const verb = nearbyInteractable.type === 'ema' ? '掛上了一塊繪馬祈願' : '雙手合十參拜祈願';
    showFeedbackMessage(`${name} 在「${nearbyInteractable.label}」${verb}！（累計 ${wishCount} 次）`);
  });
}

function showFeedbackMessage(text) {
  const fb = document.getElementById('interaction-feedback');
  if (!fb) return;
  fb.textContent = text;
  fb.style.display = 'block';
  clearTimeout(showFeedbackMessage._t);
  showFeedbackMessage._t = setTimeout(() => { fb.style.display = 'none'; }, 2800);
}

function updateNearbyInteractionPrompt() {
  const btn = document.getElementById('interaction-action-btn');
  if (!btn || !player) return;
  const found = interactables.find(it => Math.hypot(player.pos.x - it.x, player.pos.z - it.z) <= it.radius) || null;
  nearbyInteractable = found;
  btn.style.display = found ? 'inline-block' : 'none';
  if (found) btn.textContent = `${found.actionText}（${found.label}）`;
}

function setupLights() {
  hemiLight = new THREE.HemisphereLight(0xfff0f5, 0xd0e8f2, 0.68);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);

  dirLight = new THREE.DirectionalLight(0xfffdf5, 0.85);
  dirLight.position.set(-25, 45, 25);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  const d = 38;
  Object.assign(dirLight.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 5, far: 120 });
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
}

function setupTravelers() {
  travelers.push(
    new Traveler(scene, 'cyclist',   { x: -16, y: 1.5, z: -12 }, { x: 14, y: 1.5, z: -12 }, 4.6, 0x1e88e5),
    new Traveler(scene, 'cyclist',   { x: 14,  y: 1.5, z: -10 }, { x: 14, y: 1.5, z: 20 },  4.3, 0xf4511e),
    new Traveler(scene, 'dogWalker', { x: -20, y: 1.5, z: -14 }, { x: -11, y: 1.5, z: -8 }, 1.7, 0x5c6bc0, 0xc68b59),
    new Traveler(scene, 'dogWalker', { x: 10,  y: 1.5, z: 21 },  { x: 18, y: 1.5, z: 13 },  1.6, 0x8e24aa, 0xf5f5f5),
    new Traveler(scene, 'walker',    { x: 10,  y: 1.5, z: -15 }, { x: 17, y: 1.5, z: -9 },  1.6, 0x00897b),
    new Traveler(scene, 'walker',    { x: 11,  y: 1.5, z: 14 },  { x: 17, y: 1.5, z: 22 },  1.5, 0xfdd835)
  );
}

function handleCanvasClickMove(clientX, clientY) {
  if (!camera || !clickableMeshes.length || !player) return;
  const w = Math.max(windowWidth || window.innerWidth || 1, 1);
  const h = Math.max(windowHeight || window.innerHeight || 1, 1);
  const ndc = new THREE.Vector2((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);

  const hits = raycaster.intersectObjects(clickableMeshes, false);
  if (!hits.length) return;
  const hit = hits.find(item => item.point.y > 0.05) || hits[0];
  if (!isWalkableAt(hit.point.x, hit.point.z)) {
    showFeedbackMessage('無法走到浮島與橋樑以外的區域');
    return;
  }

  const safePt = resolveObstacleCollision(hit.point.x, hit.point.z, 0.38, player.pos);
  const dest = new THREE.Vector3(safePt.x, getGroundHeightAt(safePt.x, safePt.z), safePt.z);
  player.setMoveTarget(dest);
  sendPlayerMove(dest);

  if (targetMarker) {
    targetMarker.position.set(dest.x, dest.y + 0.04, dest.z);
    targetMarker.visible = true;
    targetMarkerTimer = 1.2;
  }
}

function updateCameraPosition() {
  const pitchRad = radians(cameraPitchDeg);
  const horiz = viewSize * Math.cos(pitchRad);
  camera.position.set(
    cameraFocus.x + horiz * Math.sin(cameraYaw),
    cameraFocus.y + viewSize * Math.sin(pitchRad),
    cameraFocus.z + horiz * Math.cos(cameraYaw)
  );
  camera.lookAt(cameraFocus);
}

function draw() {
  if (!isSceneReady || !renderer || !scene || !camera) return;
  const dt = Math.min((deltaTime || 16.67) / 1000, 0.05);
  const h = Math.max(windowHeight || window.innerHeight || 1, 1);
  const my = typeof mouseY === 'number' && !isNaN(mouseY) ? mouseY : h * 0.5;
  targetPitchDeg = map(constrain(my, 0, h), 0, h, 50, 15);

  viewSize = lerp(viewSize, targetViewSize, 0.12);
  cameraYaw = lerp(cameraYaw, targetYaw, 0.15);
  cameraPitchDeg = lerp(cameraPitchDeg, targetPitchDeg, 0.15);
  cameraFocus.lerp(targetFocus, 0.16);
  updateCameraPosition();

  if (sakuraPetals) sakuraPetals.update(dt);
  for (let i = sakuraBursts.length - 1; i >= 0; i--) {
    sakuraBursts[i].update(dt);
    if (sakuraBursts[i].finished) sakuraBursts.splice(i, 1);
  }
  if (player) { player.update(dt); updateNearbyInteractionPrompt(); }
  remotePlayers.forEach(rp => rp.update(dt));
  for (let i = 0; i < travelers.length; i++) travelers[i].update(dt);

  if (targetMarker && targetMarker.visible) {
    targetMarkerTimer -= dt;
    if (targetMarkerTimer <= 0) targetMarker.visible = false;
  }
  renderer.render(scene, camera);
}

function keyPressed() {
  if (key === 'l' || key === 'L') toggleDuskMode();
}

function mousePressed() {
  if (mouseButton === LEFT) { isLeftDragging = true; leftDragDistance = 0; prevMouseX = mouseX; }
  else if (mouseButton === RIGHT) { isRightDragging = true; prevMouseX = mouseX; prevMouseY = mouseY; }
}

function mouseDragged() {
  if (isLeftDragging && mouseButton === LEFT) {
    const dx = mouseX - prevMouseX;
    leftDragDistance += Math.abs(dx);
    targetYaw -= dx * 0.01;
    prevMouseX = mouseX;
  } else if (isRightDragging && mouseButton === RIGHT) {
    const dx = mouseX - prevMouseX;
    const dy = mouseY - prevMouseY;
    prevMouseX = mouseX;
    prevMouseY = mouseY;
    const fwd = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const right = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const pan = viewSize * 0.0018;
    targetFocus.addScaledVector(right, -dx * pan).addScaledVector(fwd, dy * pan);
    targetFocus.x = constrain(targetFocus.x, -45, 45);
    targetFocus.z = constrain(targetFocus.z, -45, 45);
  }
}

function mouseReleased() {
  if (mouseButton === LEFT) {
    if (isLeftDragging && leftDragDistance < 6) handleCanvasClickMove(mouseX, mouseY);
    isLeftDragging = false;
    leftDragDistance = 0;
  } else if (mouseButton === RIGHT) {
    isRightDragging = false;
  }
}

function mouseWheel(event) {
  targetViewSize = constrain(targetViewSize + event.delta * 0.03, 15, 75);
  return false;
}

function windowResized() {
  if (!renderer || !camera) return;
  const w = Math.max(windowWidth || window.innerWidth || 800, 1);
  const h = Math.max(windowHeight || window.innerHeight || 600, 1);
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
