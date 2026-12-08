// 快速建立標準材質的輔助函式
function makeMat(opts = {}) {
  return new THREE.MeshStandardMaterial({ roughness: 0.7, ...opts });
}

// 快速設定網格陰影投射與接收的輔助函式
function applyShadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

// 動態產生大塊石頭材質（浮島側面）
function createLargeStoneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4a5058';
  ctx.fillRect(0, 0, 256, 256);

  const rockColors = ['#8c959e', '#9aa3ac', '#7d868f', '#a6afb8'];
  const blocks = [
    [4, 4, 120, 118],
    [128, 4, 124, 118],
    [4, 126, 86, 126],
    [94, 126, 94, 126],
    [192, 126, 60, 126]
  ];

  blocks.forEach(([bx, by, bw, bh], i) => {
    ctx.fillStyle = rockColors[i % rockColors.length];
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(bx, by, bw, 4);
    ctx.fillRect(bx, by, 4, bh);
    ctx.fillStyle = 'rgba(20,24,28,0.35)';
    ctx.fillRect(bx, by + bh - 5, bw, 5);
    ctx.fillRect(bx + bw - 5, by, 5, bh);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

// 動態產生灰色石板路材質（浮島頂面）
function createCobblestoneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5c646d';
  ctx.fillRect(0, 0, 256, 256);

  const stoneColors = ['#9aa2aa', '#a6aeb6', '#8f979f', '#b0b8c0'];
  for (let r = 0; r < 8; r++) {
    const offsetX = (r % 2) * 32;
    for (let c = -1; c <= 4; c++) {
      const x = c * 64 + offsetX + 2;
      const y = r * 32 + 2;
      ctx.fillStyle = stoneColors[(r * 3 + Math.abs(c)) % stoneColors.length];
      ctx.fillRect(x, y, 60, 28);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(x, y, 60, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(x, y + 26, 60, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

// 動態產生拱橋橋面深灰石板材質
function createShrineBridgeDeckTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#5a5e63';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ctx.fillStyle = 'rgba(25,28,32,0.45)';
  for (let s = 1; s < 10; s++) ctx.fillRect(0, s * 25.6, 256, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

// 計算拱橋拱形高度
function getBridgeArchHeight(localX, length, archHeight = 1.75) {
  const norm = Math.max(-1, Math.min(1, localX / (length * 0.5)));
  return archHeight * Math.cos(norm * Math.PI * 0.5);
}

// 浮島資料常數
const PLATFORMS_DATA = [
  { x: -16, z: -12, w: 16, d: 16 },
  { x: 14,  z: -12, w: 16, d: 16 },
  { x: 14,  z: 18,  w: 16, d: 16 }
];

// 建築物與障礙物碰撞圓形清單（x, z 為中心，r 為碰撞半徑）
const OBSTACLES_DATA = [];

// 註冊圓形障礙物
function registerObstacle(x, z, r) {
  OBSTACLES_DATA.push({ x, z, r });
}

// 判斷點 (x, z) 是否與任一障礙物重疊（含角色半徑 padding）
function isBlockedByObstacle(x, z, padding = 0.35) {
  return OBSTACLES_DATA.some(ob => Math.hypot(x - ob.x, z - ob.z) < ob.r + padding);
}

// 針對圓形實體 (x, z) 推開重疊的障礙物，並確保仍在合法可行走區內
function resolveObstacleCollision(x, z, radius = 0.35, fallbackPos = null) {
  let rx = x;
  let rz = z;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < OBSTACLES_DATA.length; i++) {
      const ob = OBSTACLES_DATA[i];
      const dx = rx - ob.x;
      const dz = rz - ob.z;
      const dist = Math.hypot(dx, dz);
      const minDist = ob.r + radius;
      if (dist < minDist) {
        if (dist > 0.0001) {
          const push = (minDist - dist) / dist;
          rx += dx * push;
          rz += dz * push;
        } else {
          rx += minDist;
        }
      }
    }
  }

  if (!isWalkableAt(rx, rz)) {
    const clamped = clampToWalkablePoint(rx, rz, fallbackPos);
    rx = clamped.x;
    rz = clamped.z;
  }

  return { x: rx, z: rz };
}

// 判斷世界座標 (x, z) 是否在合法浮島或拱橋行走範圍內（含橋頭接縫）
function isWalkableAt(x, z) {
  if (Math.abs(z - -12) <= 2.15 && x >= -8.8 && x <= 6.8) return true;
  if (Math.abs(x - 14) <= 2.15 && z >= -4.8 && z <= 10.8) return true;
  return PLATFORMS_DATA.some(
    p => Math.abs(x - p.x) <= p.w * 0.5 - 0.15 && Math.abs(z - p.z) <= p.d * 0.5 - 0.15
  );
}

// 將座標夾制到最近的合法浮島或拱橋點
function clampToWalkablePoint(x, z, fallbackPos = null) {
  if (isWalkableAt(x, z)) return { x, z };
  const zones = [
    { minX: -23.8, maxX: -8.2, minZ: -19.8, maxZ: -4.2 },
    { minX: 6.2,   maxX: 21.8, minZ: -19.8, maxZ: -4.2 },
    { minX: 6.2,   maxX: 21.8, minZ: 10.2,  maxZ: 25.8 },
    { minX: -8.6,  maxX: 6.6,  minZ: -13.9, maxZ: -10.1 },
    { minX: 12.1,  maxX: 15.9, minZ: -4.6,  maxZ: 10.6 }
  ];
  let best = { x, z };
  let bestDistSq = Infinity;
  zones.forEach(zn => {
    const cx = Math.max(zn.minX, Math.min(zn.maxX, x));
    const cz = Math.max(zn.minZ, Math.min(zn.maxZ, z));
    const dSq = (cx - x) ** 2 + (cz - z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = { x: cx, z: cz };
    }
  });
  return isWalkableAt(best.x, best.z)
    ? best
    : (fallbackPos ? { x: fallbackPos.x, z: fallbackPos.z } : { x: 14, z: -12 });
}

// 取得任意世界座標 (x, z) 地面高度
function getGroundHeightAt(x, z) {
  if (Math.abs(z - -12) <= 2.15 && x >= -8.8 && x <= 6.8) {
    return 1.5 + getBridgeArchHeight(x + 1, 14, 1.75) + 0.14;
  }
  if (Math.abs(x - 14) <= 2.15 && z >= -4.8 && z <= 10.8) {
    return 1.5 + getBridgeArchHeight(z - 3, 14, 1.75) + 0.14;
  }
  const p = PLATFORMS_DATA.find(
    item => Math.abs(x - item.x) <= item.w * 0.5 && Math.abs(z - item.z) <= item.d * 0.5
  );
  return p ? 1.5 : 0;
}

// 建立靜態場景並回傳可點擊網格、櫻花樹與互動地標
function buildSceneEnvironment(scene) {
  OBSTACLES_DATA.length = 0;
  const clickableMeshes = [];
  const sakuraTrees = [];
  const interactables = [];

  // 水面
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    makeMat({ color: 0x89cff0, roughness: 0.3, metalness: 0.1 })
  );
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = true;
  scene.add(water);
  clickableMeshes.push(water);

  // 三座浮島（側面大塊石頭、頂面石板路）
  const platformMats = [
    makeMat({ map: createLargeStoneTexture(), roughness: 0.78 }),
    makeMat({ map: createLargeStoneTexture(), roughness: 0.78 }),
    makeMat({ map: createCobblestoneTexture(), roughness: 0.78 }),
    makeMat({ color: 0x6b727a, roughness: 0.85 }),
    makeMat({ map: createLargeStoneTexture(), roughness: 0.78 }),
    makeMat({ map: createLargeStoneTexture(), roughness: 0.78 })
  ];
  PLATFORMS_DATA.forEach(p => {
    const mesh = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(p.w, 1.5, p.d), platformMats));
    mesh.position.set(p.x, 0.75, p.z);
    scene.add(mesh);
    clickableMeshes.push(mesh);
  });

  // 兩座拱橋與一座鳥居
  createBridge(scene, -1, 1.5, -12, 14, 4.6, false, clickableMeshes);
  createBridge(scene, 14, 1.5, 3, 14, 4.6, true, clickableMeshes);
  createToriiGate(scene, 14, 1.5, -12, 0, 1.15);

  // 繪馬島兩座繪馬架（北側與橋對側南側）
  [
    { id: 'ema-north', label: '北側繪馬架', x: -16, z: -16.8, rotY: 0 },
    { id: 'ema-south', label: '南側繪馬架', x: -16, z: -7.2, rotY: Math.PI }
  ].forEach(e => {
    createEmaRack(scene, e.x, 1.5, e.z, e.rotY, 1.0, clickableMeshes);
    registerObstacle(e.x, e.z, 1.45);
    interactables.push({ ...e, type: 'ema', actionText: '掛上繪馬祈願', radius: 3.6 });
  });

  // 神社島日式神社（轉向 180 度）
  createShrine(scene, 14, 1.5, 18.5, Math.PI, 0.95, clickableMeshes);
  registerObstacle(14, 18.5, 2.35);
  interactables.push({
    id: 'shrine-main',
    type: 'shrine',
    label: '櫻花神社',
    actionText: '參拜祈願',
    x: 14,
    z: 18.5,
    radius: 4.4
  });

  // 櫻花樹與樹下花瓣
  const treeList = [
    { x: -21.6, y: 1.5, z: -17.6, shade: 'blossom', scale: 1.0 },
    { x: -21.6, y: 1.5, z: -6.4,  shade: 'sakura',  scale: 0.9 },
    { x: -10.5, y: 1.5, z: -17.6, shade: 'blossom', scale: 1.05 },
    { x: -10.5, y: 1.5, z: -6.4,  shade: 'sakura',  scale: 0.95 },
    { x: 9,     y: 1.5, z: -18,   shade: 'sakura',  scale: 1.1 },
    { x: 19,    y: 1.5, z: -17,   shade: 'blossom', scale: 1.0 },
    { x: 20,    y: 1.5, z: -7,    shade: 'sakura',  scale: 0.85 },
    { x: 8.2,   y: 1.5, z: 12.6,  shade: 'blossom', scale: 0.95 },
    { x: 19.8,  y: 1.5, z: 12.8,  shade: 'sakura',  scale: 1.0 },
    { x: 8.5,   y: 1.5, z: 23.2,  shade: 'blossom', scale: 0.9 },
    { x: 19.6,  y: 1.5, z: 23.2,  shade: 'sakura',  scale: 0.95 }
  ];
  treeList.forEach(t => {
    createLowPolyTree(scene, t.x, t.y, t.z, t.shade, t.scale);
    createFallenPetals(scene, t.x, t.y, t.z, t.shade, t.scale);
    registerObstacle(t.x, t.z, 0.55 * t.scale);
    sakuraTrees.push(t);
  });

  // 長椅與路燈
  createBench(scene, -21.2, 1.5, -12, Math.PI / 2);
  registerObstacle(-21.2, -12, 0.75);
  createBench(scene, 20.5,  1.5, -12, -Math.PI / 2);
  registerObstacle(20.5, -12, 0.75);
  createBench(scene, 8.6,   1.5, 18,  Math.PI / 2);
  registerObstacle(8.6, 18, 0.75);

  [
    [-9, 1.5, -15],
    [7, 1.5, -8.5],
    [11, 1.5, 11],
    [17, 1.5, 13]
  ].forEach(([lx, ly, lz]) => {
    createStreetLamp(scene, lx, ly, lz);
    registerObstacle(lx, lz, 0.25);
  });

  return { clickableMeshes, sakuraTrees, interactables };
}

// 櫻花飄落特效（僅在櫻花樹下範圍內飄落）
class SakuraPetalSystem {
  constructor(scene, trees = [], countPerTree = 24) {
    this.trees = trees.length ? trees : [{ x: 14, y: 1.5, z: -18, scale: 1 }];
    this.countPerTree = countPerTree;
    this.count = this.trees.length * countPerTree;
    this.elapsed = 0;
    this.dummy = new THREE.Object3D();

    const geo = new THREE.IcosahedronGeometry(0.11, 0);
    geo.scale(1.15, 0.16, 0.85);
    const mat = makeMat({ color: 0xffb7d5, roughness: 0.55, flatShading: true, side: THREE.DoubleSide });

    this.instancedMesh = new THREE.InstancedMesh(geo, mat, this.count);
    this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const palette = [0xf48fb1, 0xf8bbd0, 0xff80ab, 0xfce4ec].map(c => new THREE.Color(c));
    this.petals = [];
    for (let i = 0; i < this.count; i++) {
      this.instancedMesh.setColorAt(i, palette[i % palette.length]);
      this.petals.push(this.createPetal(this.trees[Math.floor(i / countPerTree)], true));
    }
    if (this.instancedMesh.instanceColor) this.instancedMesh.instanceColor.needsUpdate = true;
    scene.add(this.instancedMesh);
  }

  createPetal(tree, randomHeight) {
    const scale = tree.scale || 1;
    const canopyRadius = 2.1 * scale;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.random() * canopyRadius;
    const baseX = tree.x + Math.cos(ang) * dist;
    const baseZ = tree.z + Math.sin(ang) * dist;
    const crownTopY = (tree.y || 1.5) + 4.3 * scale;
    const floorY = getGroundHeightAt(baseX, baseZ);

    return {
      tree,
      canopyRadius,
      baseX,
      baseZ,
      x: baseX,
      y: randomHeight ? floorY + 0.15 + Math.random() * Math.max(crownTopY - floorY, 1) : crownTopY,
      z: baseZ,
      fallSpeed: 0.85 + Math.random() * 0.75,
      swayAmpX: 0.25 + Math.random() * 0.35,
      swayAmpZ: 0.25 + Math.random() * 0.35,
      swayFreq: 1.2 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      rotX: Math.random() * Math.PI * 2,
      rotY: Math.random() * Math.PI * 2,
      rotZ: Math.random() * Math.PI * 2,
      rotSpd: [
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 2.5,
        (Math.random() - 0.5) * 2.5
      ],
      scale: 0.7 + Math.random() * 0.55
    };
  }

  update(dt) {
    this.elapsed += dt;
    for (let i = 0; i < this.count; i++) {
      const p = this.petals[i];
      p.y -= p.fallSpeed * dt;
      const nx = p.baseX + Math.cos(this.elapsed * p.swayFreq + p.phase) * p.swayAmpX * 0.55;
      const nz = p.baseZ + Math.sin(this.elapsed * p.swayFreq * 0.85 + p.phase) * p.swayAmpZ * 0.55;
      const dx = nx - p.tree.x;
      const dz = nz - p.tree.z;
      const r = Math.hypot(dx, dz);
      p.x = r > p.canopyRadius ? p.tree.x + (dx / r) * p.canopyRadius : nx;
      p.z = r > p.canopyRadius ? p.tree.z + (dz / r) * p.canopyRadius : nz;

      p.rotX += p.rotSpd[0] * dt;
      p.rotY += p.rotSpd[1] * dt;
      p.rotZ += p.rotSpd[2] * dt;

      if (p.y <= getGroundHeightAt(p.x, p.z) + 0.04) {
        this.petals[i] = this.createPetal(p.tree, false);
        continue;
      }

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      this.dummy.scale.setScalar(p.scale);
      this.dummy.updateMatrix();
      this.instancedMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.instancedMesh.instanceMatrix.needsUpdate = true;
  }
}

// 神社與繪馬架互動時的小型櫻花噴發特效
class SakuraBurstEffect {
  constructor(scene, originX, originY, originZ, particleCount = 34) {
    this.scene = scene;
    this.age = 0;
    this.duration = 1.65;
    this.finished = false;
    this.dummy = new THREE.Object3D();

    const geo = new THREE.IcosahedronGeometry(0.12, 0);
    geo.scale(1.2, 0.16, 0.85);
    const mat = makeMat({
      color: 0xffb7d5,
      roughness: 0.5,
      flatShading: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1
    });
    this.mat = mat;

    this.mesh = new THREE.InstancedMesh(geo, mat, particleCount);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const palette = [0xf48fb1, 0xf8bbd0, 0xff80ab, 0xfce4ec].map(c => new THREE.Color(c));
    this.particles = [];

    for (let i = 0; i < particleCount; i++) {
      this.mesh.setColorAt(i, palette[i % palette.length]);
      const angle = Math.random() * Math.PI * 2;
      const spreadSpeed = 1.1 + Math.random() * 2.2;
      this.particles.push({
        x: originX + (Math.random() - 0.5) * 0.6,
        y: originY + Math.random() * 0.4,
        z: originZ + (Math.random() - 0.5) * 0.6,
        vx: Math.cos(angle) * spreadSpeed,
        vy: 2.6 + Math.random() * 2.4,
        vz: Math.sin(angle) * spreadSpeed,
        gravity: 6.2,
        rotX: Math.random() * Math.PI * 2,
        rotY: Math.random() * Math.PI * 2,
        rotZ: Math.random() * Math.PI * 2,
        vRot: [(Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7],
        scale: 0.75 + Math.random() * 0.65
      });
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.scene.add(this.mesh);
  }

  update(dt) {
    if (this.finished) return;
    this.age += dt;
    if (this.age >= this.duration) {
      this.finished = true;
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mat.dispose();
      return;
    }

    const fade = Math.max(0, 1 - Math.max(0, (this.age - this.duration * 0.45) / (this.duration * 0.55)));
    this.mat.opacity = fade;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.97;
      p.vz *= 0.97;

      const floorY = getGroundHeightAt(p.x, p.z) + 0.04;
      if (p.y < floorY) {
        p.y = floorY;
        p.vy = Math.max(0, -p.vy * 0.25);
        p.vx *= 0.5;
        p.vz *= 0.5;
      }

      p.rotX += p.vRot[0] * dt;
      p.rotY += p.vRot[1] * dt;
      p.rotZ += p.vRot[2] * dt;

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      this.dummy.scale.setScalar(p.scale * (0.4 + 0.6 * fade));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// 建立繪馬架
function createEmaRack(scene, x, y, z, rotY = 0, scale = 1, clickableMeshes = []) {
  const g = new THREE.Group();
  const woodDark = makeMat({ color: 0x4e342e, roughness: 0.75, flatShading: true });
  const emaWood = makeMat({ color: 0xf3d2a2, roughness: 0.65, flatShading: true });
  const roofMat = makeMat({ color: 0x37474f, roughness: 0.6, flatShading: true });
  const cordMat = makeMat({ color: 0xd32f2f, roughness: 0.5 });

  [-1.35, 1.35].forEach(px => {
    const base = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.16, 8), woodDark));
    base.position.set(px, 0.08, 0);
    g.add(base);
    clickableMeshes.push(base);

    const post = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.25, 8), woodDark));
    post.position.set(px, 1.18, 0);
    g.add(post);
  });

  [1.05, 1.65].forEach(hy => {
    const bar = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.09, 0.1), woodDark), true, false);
    bar.position.set(0, hy, 0);
    g.add(bar);
  });

  [-1, 1].forEach(dir => {
    const roof = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.08, 0.92), roofMat));
    roof.position.set(dir * 0.78, 2.48, 0);
    roof.rotation.z = -dir * 0.22;
    g.add(roof);
  });

  const ridge = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.1, 0.14), woodDark), true, false);
  ridge.position.set(0, 2.66, 0);
  g.add(ridge);

  [0.84, 1.44].forEach((ry, rIdx) => {
    [-0.95, -0.48, 0, 0.48, 0.95].forEach((ex, cIdx) => {
      const tilt = ((rIdx + cIdx) % 2 === 0 ? 1 : -1) * 0.04;
      const cord = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.025), cordMat);
      cord.position.set(ex, ry + 0.14, 0.04);
      g.add(cord);

      const plate = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.03), emaWood), true, false);
      plate.position.set(ex, ry, 0.04);
      plate.rotation.z = tilt;
      g.add(plate);

      const top = applyShadow(new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.09, 4), emaWood), true, false);
      top.position.set(ex, ry + 0.14, 0.04);
      top.rotation.set(0, Math.PI * 0.25, tilt);
      g.add(top);
    });
  });

  g.scale.setScalar(scale);
  g.rotation.y = rotY;
  g.position.set(x, y, z);
  scene.add(g);
}

// 建立日式神社
function createShrine(scene, x, y, z, rotY = 0, scale = 1, clickableMeshes = []) {
  const g = new THREE.Group();
  const stoneMat = makeMat({ color: 0x78909c, roughness: 0.8, flatShading: true });
  const vermilionMat = makeMat({ color: 0xd84315, roughness: 0.45, flatShading: true });
  const wallMat = makeMat({ color: 0xfaf5ee, roughness: 0.75, flatShading: true });
  const roofMat = makeMat({ color: 0x263238, roughness: 0.55, flatShading: true });
  const goldMat = makeMat({ color: 0xffca28, metalness: 0.3, roughness: 0.4 });
  const bulbMat = makeMat({ color: 0xfff59d, emissive: 0xffb300, emissiveIntensity: 0.75 });

  const base = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.42, 4.0), stoneMat));
  base.position.set(0, 0.21, 0);
  g.add(base);
  clickableMeshes.push(base);

  const s1 = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.65), stoneMat));
  s1.position.set(0, 0.08, 2.25);
  const s2 = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 0.45), stoneMat));
  s2.position.set(0, 0.14, 2.02);
  g.add(s1, s2);

  const wall = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1, 2.8), wallMat));
  wall.position.set(0, 1.47, -0.25);
  const doorFrame = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.65, 0.16), vermilionMat), true, false);
  doorFrame.position.set(0, 1.24, 1.16);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.48, 0.1), makeMat({ color: 0x3e2723 }));
  doorPanel.position.set(0, 1.16, 1.19);
  g.add(wall, doorFrame, doorPanel);

  [[-1.75, 1.22], [1.75, 1.22], [-1.75, -1.55], [1.75, -1.55]].forEach(([px, pz]) => {
    const col = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.25, 10), vermilionMat));
    col.position.set(px, 1.54, pz);
    g.add(col);
  });

  [-1, 1].forEach(dir => {
    const roof = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.18, 4.1), roofMat));
    roof.position.set(dir * 1.12, 3.12, -0.15);
    roof.rotation.z = -dir * 0.44;
    g.add(roof);
  });

  const ridge = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 4.25), roofMat), true, false);
  ridge.position.set(0, 3.68, -0.15);
  g.add(ridge);

  [-1.95, 1.65].forEach(cz => {
    [0.35, -0.35].forEach(ang => {
      const chigi = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), vermilionMat), true, false);
      chigi.position.set(0, 3.85, cz);
      chigi.rotation.z = ang;
      g.add(chigi);
    });
  });

  const box = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.52, 0.65), vermilionMat));
  box.position.set(0, 0.68, 1.55);
  const boxTop = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.7), goldMat);
  boxTop.position.set(0, 0.96, 1.55);
  g.add(box, boxTop);

  [-2.35, 2.35].forEach(lx => {
    const lBase = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.2, 0.55), stoneMat), true, false);
    lBase.position.set(lx, 0.52, 1.65);
    const lPost = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.9, 8), stoneMat), true, false);
    lPost.position.set(lx, 1.05, 1.65);
    const lBulb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.36), bulbMat);
    lBulb.position.set(lx, 1.66, 1.65);
    const lRoof = applyShadow(new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 4), roofMat), true, false);
    lRoof.position.set(lx, 1.97, 1.65);
    lRoof.rotation.y = Math.PI * 0.25;
    g.add(lBase, lPost, lBulb, lRoof);
  });

  g.scale.setScalar(scale);
  g.rotation.y = rotY;
  g.position.set(x, y, z);
  scene.add(g);
}

// 建立鳥居
function createToriiGate(scene, x, y, z, rotY = 0, scale = 1) {
  const g = new THREE.Group();
  const vermilionMat = makeMat({ color: 0xd84315, roughness: 0.45 });
  const blackCapMat = makeMat({ color: 0x263238, roughness: 0.5 });
  const stoneMat = makeMat({ color: 0x607d8b, roughness: 0.8 });
  const plaqueMat = makeMat({ color: 0x212121, roughness: 0.5 });

  [-1.9, 1.9].forEach(px => {
    const plinth = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.35, 10), stoneMat));
    plinth.position.set(px, 0.175, 0);
    const pillar = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 4.2, 12), vermilionMat));
    pillar.position.set(px, 2.45, 0);
    pillar.rotation.z = px < 0 ? -0.03 : 0.03;
    g.add(plinth, pillar);
    registerObstacle(x + px, z, 0.35 * scale);
  });

  const nuki = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.24, 0.22), vermilionMat), true, false);
  nuki.position.set(0, 3.25, 0);
  const shimaki = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.26, 0.34), vermilionMat), true, false);
  shimaki.position.set(0, 4.48, 0);
  const gakuzuka = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.2), vermilionMat), true, false);
  gakuzuka.position.set(0, 3.85, 0);
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 0.12), plaqueMat);
  plaque.position.set(0, 3.85, 0.08);
  g.add(nuki, shimaki, gakuzuka, plaque);

  [-1, 1].forEach(dir => {
    const kasagi = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, 0.46), vermilionMat), true, false);
    kasagi.position.set(dir * 1.38, 4.74, 0);
    kasagi.rotation.z = -dir * 0.06;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.07, 0.48), blackCapMat);
    cap.position.set(dir * 1.38, 4.87, 0);
    cap.rotation.z = -dir * 0.06;
    g.add(kasagi, cap);
  });

  g.scale.setScalar(scale);
  g.rotation.y = rotY;
  g.position.set(x, y, z);
  scene.add(g);
}

// 建立櫻花樹下靜態落花（限制在所屬浮島內）
function createFallenPetals(scene, treeX, groundY, treeZ, shadeType, scale) {
  const colors = shadeType === 'sakura'
    ? [0xf48fb1, 0xf8bbd0, 0xfce4ec]
    : [0xec407a, 0xf06292, 0xf8bbd0];
  const geo = new THREE.IcosahedronGeometry(0.11, 0);
  geo.scale(1.1, 0.22, 0.85);
  const plat = PLATFORMS_DATA.find(
    p => Math.abs(treeX - p.x) <= p.w * 0.5 && Math.abs(treeZ - p.z) <= p.d * 0.5
  );
  const radius = 2.6 * scale;

  for (let i = 0; i < 24; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = 0.45 + Math.random() * radius;
    const px = treeX + Math.cos(ang) * dist;
    const pz = treeZ + Math.sin(ang) * dist;
    if (plat && (Math.abs(px - plat.x) > plat.w * 0.5 - 0.25 || Math.abs(pz - plat.z) > plat.d * 0.5 - 0.25)) {
      continue;
    }
    const petal = new THREE.Mesh(geo, makeMat({ color: colors[i % colors.length], roughness: 0.6, flatShading: true }));
    petal.position.set(px, groundY + 0.025, pz);
    petal.rotation.y = Math.random() * Math.PI * 2;
    petal.receiveShadow = true;
    scene.add(petal);
  }
}

// 建立日本神社拱橋
function createBridge(scene, x, y, z, length, width, isVertical, clickableMeshes = []) {
  const g = new THREE.Group();
  const archHeight = 1.75;
  const vermilionMat = makeMat({ color: 0xd84315, roughness: 0.45 });
  const deckMat = makeMat({ map: createShrineBridgeDeckTexture(), roughness: 0.85 });
  const bronzeMat = makeMat({ color: 0x455a64, metalness: 0.4, roughness: 0.5, flatShading: true });
  const segments = 24;
  const segLen = length / segments;
  const sideZ = [-width * 0.5 + 0.16, width * 0.5 - 0.16];

  for (let i = 0; i < segments; i++) {
    const sx = -length * 0.5 + segLen * (i + 0.5);
    const sy = getBridgeArchHeight(sx, length, archHeight);
    const dx = segLen * 0.5;
    const slope = Math.atan2(
      getBridgeArchHeight(sx + dx, length, archHeight) - getBridgeArchHeight(sx - dx, length, archHeight),
      segLen
    );

    const deckSeg = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.08, 0.24, width - 0.32), deckMat));
    deckSeg.position.set(sx, sy + 0.05, 0);
    deckSeg.rotation.z = slope;
    g.add(deckSeg);
    clickableMeshes.push(deckSeg);

    sideZ.forEach(zPos => {
      const beam = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.08, 0.34, 0.28), vermilionMat), true, false);
      beam.position.set(sx, sy + 0.08, zPos);
      beam.rotation.z = slope;
      g.add(beam);

      [[1.08, 0.14], [0.70, 0.09], [0.36, 0.08]].forEach(([h, thick]) => {
        const rail = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.1, thick, 0.12), vermilionMat), true, false);
        rail.position.set(sx, sy + h, zPos);
        rail.rotation.z = slope;
        g.add(rail);
      });
    });
  }

  sideZ.forEach(zPos => {
    for (let p = 0; p <= 6; p++) {
      const px = -length * 0.5 + (length / 6) * p;
      const py = getBridgeArchHeight(px, length, archHeight);
      const isMain = p === 0 || p === 6;
      const r = isMain ? 0.17 : 0.075;
      const h = isMain ? 1.32 : 1.12;

      const post = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 12), vermilionMat), true, false);
      post.position.set(px, py + h * 0.5, zPos);
      g.add(post);

      if (isMain) {
        const gBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.09, 12), bronzeMat);
        gBase.position.set(px, py + h + 0.045, zPos);
        const gTop = applyShadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 1), bronzeMat), true, false);
        gTop.position.set(px, py + h + 0.22, zPos);
        g.add(gBase, gTop);
      }
    }
  });

  g.position.set(x, y, z);
  if (isVertical) g.rotation.y = Math.PI / 2;
  scene.add(g);
}

// 建立低多邊形粉紅色櫻花樹
function createLowPolyTree(scene, x, y, z, shadeType, scale = 1) {
  const g = new THREE.Group();
  const trunk = applyShadow(
    new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 1.8, 8), makeMat({ color: 0x5d4037, roughness: 0.9 })),
    true,
    false
  );
  trunk.position.y = 0.9;
  g.add(trunk);

  const colors = shadeType === 'sakura'
    ? [0xf48fb1, 0xf8bbd0, 0xfce4ec]
    : [0xec407a, 0xf06292, 0xf48fb1];

  [
    [1.68, 0, 2.55, 0, colors[0]],
    [1.25, 0.65, 3.55, 0.35, colors[1]],
    [0.98, -0.52, 4.1, -0.28, colors[2]]
  ].forEach(([r, fx, fy, fz, c]) => {
    const crown = applyShadow(
      new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), makeMat({ color: c, roughness: 0.65, flatShading: true }))
    );
    crown.position.set(fx, fy, fz);
    g.add(crown);
  });

  g.scale.setScalar(scale);
  g.position.set(x, y, z);
  scene.add(g);
}

// 建立低多邊形長椅
function createBench(scene, x, y, z, rotY) {
  const g = new THREE.Group();
  const woodMat = makeMat({ color: 0xa1887f });
  const seat = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.7), woodMat), true, false);
  seat.position.set(0, 0.5, 0);
  const back = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.1), woodMat), true, false);
  back.position.set(0, 0.85, -0.32);
  back.rotation.x = -0.15;
  g.add(seat, back);
  g.rotation.y = rotY;
  g.position.set(x, y, z);
  scene.add(g);
}

// 建立低多邊形路燈
function createStreetLamp(scene, x, y, z) {
  const g = new THREE.Group();
  const pole = applyShadow(
    new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.6, 8), makeMat({ color: 0x263238, roughness: 0.4 })),
    true,
    false
  );
  pole.position.y = 1.8;
  const bulb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.16, 0),
    makeMat({ color: 0xfff59d, emissive: 0xffeb3b, emissiveIntensity: 0.8 })
  );
  bulb.position.set(0, 3.65, 0);
  g.add(pole, bulb);
  g.position.set(x, y, z);
  scene.add(g);
}

// 玩家可控角色類別（含防碰撞）
class PlayerCharacter {
  constructor(scene, startPos, options = {}) {
    this.scene = scene;
    const safe = resolveObstacleCollision(startPos.x, startPos.z, 0.36, { x: 14, z: -12 });
    this.pos = new THREE.Vector3(safe.x, getGroundHeightAt(safe.x, safe.z), safe.z);
    this.targetPos = null;
    this.moveSpeed = 5.2;
    this.walkTime = 0;
    this.config = {
      nickname: options.nickname || '旅人',
      shirtColor: options.shirtColor || '#ec407a',
      hairColor: options.hairColor || '#4e342e',
      hasHat: Boolean(options.hasHat),
      hasBackpack: Boolean(options.hasBackpack),
      hasPet: Boolean(options.hasPet)
    };
    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.pos);
    this.scene.add(this.mesh);
    this.petGroup = null;
    this.petPos = new THREE.Vector3(this.pos.x - 0.7, this.pos.y, this.pos.z - 0.7);
    this.petLegs = [];
    this.rebuildAppearance();
  }

  rebuildAppearance() {
    while (this.mesh.children.length) this.mesh.remove(this.mesh.children[0]);
    this.petLegs = [];

    const skinMat = makeMat({ color: 0xffccbc, roughness: 0.6 });
    const shirtMat = makeMat({ color: this.config.shirtColor, roughness: 0.65, flatShading: true });
    const obiMat = makeMat({ color: 0x263238, roughness: 0.6 });
    const hairMat = makeMat({ color: this.config.hairColor, roughness: 0.75, flatShading: true });
    const hatMat = makeMat({ color: 0xfbc02d, flatShading: true });
    const packMat = makeMat({ color: 0x5d4037, roughness: 0.8, flatShading: true });
    const pantsMat = makeMat({ color: 0x37474f, roughness: 0.8 });

    const body = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.32), shirtMat), true, false);
    body.position.y = 0.76;
    const belt = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.13, 0.35), obiMat), true, false);
    belt.position.y = 0.86;
    const head = applyShadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), skinMat), true, false);
    head.position.y = 1.34;
    const hair = applyShadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.235, 1), hairMat), true, false);
    hair.position.set(0, 1.38, -0.02);
    this.mesh.add(body, belt, head, hair);

    if (this.config.hasHat) {
      const brim = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 12), hatMat), true, false);
      brim.position.set(0, 1.54, 0);
      const crown = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 10), hatMat), true, false);
      crown.position.set(0, 1.63, 0);
      this.mesh.add(brim, crown);
    }

    if (this.config.hasBackpack) {
      const pack = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.2), packMat), true, false);
      pack.position.set(0, 0.84, -0.25);
      const pocket = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.08), packMat), true, false);
      pocket.position.set(0, 0.74, -0.37);
      this.mesh.add(pack, pocket);
    }

    const legGeo = new THREE.CylinderGeometry(0.075, 0.07, 0.44, 8);
    this.leftLeg = applyShadow(new THREE.Mesh(legGeo, pantsMat), true, false);
    this.leftLeg.position.set(-0.12, 0.22, 0);
    this.rightLeg = applyShadow(new THREE.Mesh(legGeo, pantsMat), true, false);
    this.rightLeg.position.set(0.12, 0.22, 0);
    this.mesh.add(this.leftLeg, this.rightLeg);

    const sprite = this.createNicknameSprite(this.config.nickname);
    sprite.position.set(0, this.config.hasHat ? 2.02 : 1.84, 0);
    this.mesh.add(sprite);

    this.updatePetVisibility();
  }

  createNicknameSprite(text) {
    const label = (text && text.trim()) ? text.trim() : '旅人';
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(33, 33, 33, 0.78)';
    ctx.beginPath();
    ctx.roundRect(36, 24, 440, 80, 32);
    ctx.fill();

    ctx.font = 'bold 46px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, 256, 66);

    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.4, 0.6, 1);
    return sprite;
  }

  updatePetVisibility() {
    if (this.petGroup) {
      this.scene.remove(this.petGroup);
      this.petGroup = null;
      this.petLegs = [];
    }
    if (!this.config.hasPet) return;

    const furMat = makeMat({ color: 0xd7a86e, roughness: 0.75, flatShading: true });
    this.petGroup = new THREE.Group();
    const dBody = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 0.48), furMat), true, false);
    dBody.position.y = 0.26;
    const dHead = applyShadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), furMat), true, false);
    dHead.position.set(0, 0.42, 0.26);
    this.petGroup.add(dBody, dHead);

    const legGeo = new THREE.CylinderGeometry(0.04, 0.035, 0.18, 6);
    [[-0.09, 0.16], [0.09, 0.16], [-0.09, -0.16], [0.09, -0.16]].forEach(([lx, lz]) => {
      const leg = applyShadow(new THREE.Mesh(legGeo, furMat), true, false);
      leg.position.set(lx, 0.09, lz);
      this.petGroup.add(leg);
      this.petLegs.push(leg);
    });

    this.petGroup.position.copy(this.petPos);
    this.scene.add(this.petGroup);
  }

  applyConfig(newOptions) {
    this.config = { ...this.config, ...newOptions };
    this.rebuildAppearance();
  }

  setMoveTarget(pt) {
    if (!isWalkableAt(pt.x, pt.z)) return false;
    const safeTarget = resolveObstacleCollision(pt.x, pt.z, 0.38, this.pos);
    this.targetPos = new THREE.Vector3(safeTarget.x, getGroundHeightAt(safeTarget.x, safeTarget.z), safeTarget.z);
    return true;
  }

  update(dt) {
    let moving = false;
    if (this.targetPos) {
      const dx = this.targetPos.x - this.pos.x;
      const dz = this.targetPos.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.12) {
        const step = Math.min(this.moveSpeed * dt, dist);
        const rawX = this.pos.x + (dx / dist) * step;
        const rawZ = this.pos.z + (dz / dist) * step;
        if (isWalkableAt(rawX, rawZ)) {
          const resolved = resolveObstacleCollision(rawX, rawZ, 0.36, this.pos);
          const movedDist = Math.hypot(resolved.x - this.pos.x, resolved.z - this.pos.z);
          if (movedDist > 0.002) {
            moving = true;
            this.pos.x = resolved.x;
            this.pos.z = resolved.z;
            this.pos.y = getGroundHeightAt(this.pos.x, this.pos.z);
            this.mesh.lookAt(this.pos.x + (resolved.x - this.pos.x) + dx * 0.1, this.pos.y, this.pos.z + (resolved.z - this.pos.z) + dz * 0.1);
          } else {
            this.targetPos = null;
          }
        } else {
          this.targetPos = null;
        }
      } else {
        const clamped = resolveObstacleCollision(this.targetPos.x, this.targetPos.z, 0.36, this.pos);
        this.pos.x = clamped.x;
        this.pos.z = clamped.z;
        this.pos.y = getGroundHeightAt(clamped.x, clamped.z);
        this.targetPos = null;
      }
    }

    this.mesh.position.copy(this.pos);
    if (moving) {
      this.walkTime += dt * 11;
      this.leftLeg.rotation.x = Math.sin(this.walkTime) * 0.55;
      this.rightLeg.rotation.x = -Math.sin(this.walkTime) * 0.55;
      this.mesh.position.y += Math.abs(Math.sin(this.walkTime)) * 0.04;
    } else {
      this.leftLeg.rotation.x = this.rightLeg.rotation.x = 0;
    }

    if (this.petGroup) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mesh.quaternion);
      const rawPet = clampToWalkablePoint(this.pos.x + fwd.x * 1.05, this.pos.z + fwd.z * 1.05, this.pos);
      const safe = resolveObstacleCollision(rawPet.x, rawPet.z, 0.28, this.pos);
      const pdx = safe.x - this.petPos.x;
      const pdz = safe.z - this.petPos.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist > 0.14) {
        const pStep = Math.min(this.moveSpeed * 1.05 * dt, pDist);
        this.petPos.x += (pdx / pDist) * pStep;
        this.petPos.z += (pdz / pDist) * pStep;
        this.petPos.y = getGroundHeightAt(this.petPos.x, this.petPos.z);
        this.petGroup.lookAt(safe.x, this.petPos.y, safe.z);
        const swing = Math.sin(this.walkTime * 1.4) * 0.5;
        this.petLegs.forEach((leg, idx) => { leg.rotation.x = idx % 2 === 0 ? swing : -swing; });
      } else {
        this.petPos.y = getGroundHeightAt(this.petPos.x, this.petPos.z);
        this.petLegs.forEach(leg => { leg.rotation.x = 0; });
      }
      this.petGroup.position.copy(this.petPos);
    }
  }
}

// 遠端連線玩家類別（含防碰撞）
class RemotePlayer {
  constructor(scene, playerData) {
    this.scene = scene;
    this.id = playerData.id;
    const safe = resolveObstacleCollision(playerData.pos.x, playerData.pos.z, 0.36, { x: 14, z: -12 });
    this.pos = new THREE.Vector3(safe.x, getGroundHeightAt(safe.x, safe.z), safe.z);
    this.targetPos = this.pos.clone();
    this.moveSpeed = 5.2;
    this.walkTime = 0;
    this.config = {
      nickname: '旅人',
      shirtColor: '#ec407a',
      hairColor: '#4e342e',
      hasHat: false,
      hasBackpack: false,
      hasPet: true,
      ...(playerData.config || {})
    };
    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.pos);
    this.scene.add(this.mesh);
    this.petGroup = null;
    this.petPos = new THREE.Vector3(this.pos.x - 0.7, this.pos.y, this.pos.z - 0.7);
    this.petLegs = [];
    this.rebuildAppearance();
  }

  rebuildAppearance() {
    PlayerCharacter.prototype.rebuildAppearance.call(this);
  }

  createNicknameSprite(text) {
    return PlayerCharacter.prototype.createNicknameSprite.call(this, text);
  }

  updatePetVisibility() {
    PlayerCharacter.prototype.updatePetVisibility.call(this);
  }

  setTargetPos(pos) {
    const safe = resolveObstacleCollision(pos.x, pos.z, 0.36, this.pos);
    this.targetPos = new THREE.Vector3(safe.x, getGroundHeightAt(safe.x, safe.z), safe.z);
  }

  applyConfig(newOptions) {
    this.config = { ...this.config, ...newOptions };
    this.rebuildAppearance();
  }

  update(dt) {
    let moving = false;
    const dx = this.targetPos.x - this.pos.x;
    const dz = this.targetPos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.08) {
      moving = true;
      const step = Math.min(this.moveSpeed * dt, dist);
      const resolved = resolveObstacleCollision(
        this.pos.x + (dx / dist) * step,
        this.pos.z + (dz / dist) * step,
        0.36,
        this.pos
      );
      this.pos.x = resolved.x;
      this.pos.z = resolved.z;
      this.pos.y = getGroundHeightAt(this.pos.x, this.pos.z);
      this.mesh.lookAt(this.targetPos.x, this.pos.y, this.targetPos.z);
    } else {
      const resolved = resolveObstacleCollision(this.targetPos.x, this.targetPos.z, 0.36, this.pos);
      this.pos.x = resolved.x;
      this.pos.z = resolved.z;
      this.pos.y = getGroundHeightAt(this.pos.x, this.pos.z);
    }

    this.mesh.position.copy(this.pos);
    if (moving) {
      this.walkTime += dt * 11;
      this.leftLeg.rotation.x = Math.sin(this.walkTime) * 0.55;
      this.rightLeg.rotation.x = -Math.sin(this.walkTime) * 0.55;
      this.mesh.position.y += Math.abs(Math.sin(this.walkTime)) * 0.04;
    } else {
      this.leftLeg.rotation.x = this.rightLeg.rotation.x = 0;
    }

    if (this.petGroup) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mesh.quaternion);
      const rawPet = clampToWalkablePoint(this.pos.x + fwd.x * 1.05, this.pos.z + fwd.z * 1.05, this.pos);
      const safe = resolveObstacleCollision(rawPet.x, rawPet.z, 0.28, this.pos);
      const pdx = safe.x - this.petPos.x;
      const pdz = safe.z - this.petPos.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist > 0.14) {
        const pStep = Math.min(this.moveSpeed * 1.05 * dt, pDist);
        this.petPos.x += (pdx / pDist) * pStep;
        this.petPos.z += (pdz / pDist) * pStep;
        this.petPos.y = getGroundHeightAt(this.petPos.x, this.petPos.z);
        this.petGroup.lookAt(safe.x, this.petPos.y, safe.z);
        const swing = Math.sin(this.walkTime * 1.4) * 0.5;
        this.petLegs.forEach((leg, idx) => { leg.rotation.x = idx % 2 === 0 ? swing : -swing; });
      } else {
        this.petPos.y = getGroundHeightAt(this.petPos.x, this.petPos.z);
        this.petLegs.forEach(leg => { leg.rotation.x = 0; });
      }
      this.petGroup.position.copy(this.petPos);
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
    if (this.petGroup) this.scene.remove(this.petGroup);
  }
}

// 動態 NPC 類別（含防碰撞，不穿過建築與樹幹）
class Traveler {
  constructor(scene, type, startPos, endPos, speed, shirtColor, dogColor = 0xd7a86e) {
    this.type = type;
    const sSafe = resolveObstacleCollision(startPos.x, startPos.z, 0.35, startPos);
    const eSafe = resolveObstacleCollision(endPos.x, endPos.z, 0.35, endPos);
    this.start = new THREE.Vector3(sSafe.x, startPos.y, sSafe.z);
    this.end = new THREE.Vector3(eSafe.x, endPos.y, eSafe.z);
    this.speed = speed;
    this.progress = Math.random();
    this.direction = 1;
    this.animTime = Math.random() * 10;
    this.mesh = new THREE.Group();

    if (type === 'cyclist') this.buildCyclist(shirtColor);
    else {
      this.buildWalker(shirtColor);
      if (type === 'dogWalker') this.buildDog(dogColor);
    }
    scene.add(this.mesh);
  }

  buildCyclist(kimonoColor) {
    const frameMat = makeMat({ color: 0xc62828, roughness: 0.4, flatShading: true });
    const tireMat = makeMat({ color: 0x263238, roughness: 0.8, flatShading: true });
    const rimMat = makeMat({ color: 0xb0bec5, metalness: 0.4, roughness: 0.4 });
    const skinMat = makeMat({ color: 0xffccbc, roughness: 0.6 });
    const kimonoMat = makeMat({ color: kimonoColor, flatShading: true });
    const obiMat = makeMat({ color: 0x263238, roughness: 0.6 });

    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.09, 14);
    wheelGeo.rotateZ(Math.PI * 0.5);
    this.frontWheel = applyShadow(new THREE.Mesh(wheelGeo, tireMat), true, false);
    this.frontWheel.position.set(0, 0.36, 0.58);
    this.backWheel = applyShadow(new THREE.Mesh(wheelGeo, tireMat), true, false);
    this.backWheel.position.set(0, 0.36, -0.58);

    const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.12, 8);
    hubGeo.rotateZ(Math.PI * 0.5);
    const fHub = new THREE.Mesh(hubGeo, rimMat);
    fHub.position.set(0, 0.36, 0.58);
    const bHub = new THREE.Mesh(hubGeo, rimMat);
    bHub.position.set(0, 0.36, -0.58);

    const topTube = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.85), frameMat), true, false);
    topTube.position.set(0, 0.68, 0.05);
    const downTube = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.92), frameMat), true, false);
    downTube.position.set(0, 0.52, 0.12);
    downTube.rotation.x = 0.42;
    const saddle = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.3), tireMat), true, false);
    saddle.position.set(0, 0.88, -0.32);
    const fork = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.56, 8), frameMat), true, false);
    fork.position.set(0, 0.64, 0.52);
    fork.rotation.x = -0.18;
    const bar = applyShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 8), tireMat), true, false);
    bar.rotation.z = Math.PI * 0.5;
    bar.position.set(0, 0.96, 0.46);
    this.mesh.add(this.frontWheel, this.backWheel, fHub, bHub, topTube, downTube, saddle, fork, bar);

    const rider = new THREE.Group();
    rider.position.set(0, 0.88, -0.28);
    rider.rotation.x = 0.24;
    const rBody = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.3), kimonoMat), true, false);
    rBody.position.set(0, 0.32, 0.04);
    const rObi = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.12, 0.33), obiMat);
    rObi.position.set(0, 0.18, 0.04);
    const rHead = applyShadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 1), skinMat), true, false);
    rHead.position.set(0, 0.8, 0.12);
    rider.add(rBody, rObi, rHead);
    [-0.27, 0.27].forEach(ax => {
      const arm = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.52), kimonoMat), true, false);
      arm.position.set(ax, 0.45, 0.32);
      arm.rotation.x = 0.35;
      rider.add(arm);
    });
    this.mesh.add(rider);

    const legGeo = new THREE.CylinderGeometry(0.075, 0.065, 0.44, 8);
    this.leftLeg = applyShadow(new THREE.Mesh(legGeo, tireMat), true, false);
    this.leftLeg.position.set(-0.15, 0.56, -0.05);
    this.rightLeg = applyShadow(new THREE.Mesh(legGeo, tireMat), true, false);
    this.rightLeg.position.set(0.15, 0.56, -0.05);
    this.mesh.add(this.leftLeg, this.rightLeg);
  }

  buildWalker(color) {
    const skinMat = makeMat({ color: 0xffccbc, roughness: 0.6 });
    const body = applyShadow(
      new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.74, 0.34), makeMat({ color, roughness: 0.72, flatShading: true })),
      true,
      false
    );
    body.position.y = 0.78;
    const obi = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.37), makeMat({ color: 0x2c3e50, roughness: 0.65 }));
    obi.position.y = 0.88;
    const head = applyShadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), skinMat), true, false);
    head.position.y = 1.35;

    const legGeo = new THREE.CylinderGeometry(0.075, 0.07, 0.45, 8);
    this.leftLeg = new THREE.Mesh(legGeo, skinMat);
    this.leftLeg.position.set(-0.12, 0.24, 0);
    this.rightLeg = new THREE.Mesh(legGeo, skinMat);
    this.rightLeg.position.set(0.12, 0.24, 0);
    this.mesh.add(body, obi, head, this.leftLeg, this.rightLeg);
  }

  buildDog(dogColor) {
    const furMat = makeMat({ color: dogColor, roughness: 0.75, flatShading: true });
    const dog = new THREE.Group();
    dog.position.set(0.75, 0, 0.65);
    const dBody = applyShadow(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.52), furMat), true, false);
    dBody.position.y = 0.28;
    const dHead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), furMat);
    dHead.position.set(0, 0.45, 0.28);
    dog.add(dBody, dHead);
    this.mesh.add(dog);
  }

  getArchElevation(pos) {
    if (Math.abs(pos.z + 12) < 2.2 && pos.x >= -8 && pos.x <= 6) {
      return getBridgeArchHeight(pos.x + 1, 14, 1.75) + 0.15;
    }
    if (Math.abs(pos.x - 14) < 2.2 && pos.z >= -4 && pos.z <= 10) {
      return getBridgeArchHeight(pos.z - 3, 14, 1.75) + 0.15;
    }
    return 0;
  }

  update(dt) {
    const dist = Math.max(this.start.distanceTo(this.end), 0.01);
    this.progress += (this.speed * dt / dist) * this.direction;
    if (this.progress >= 1) { this.progress = 1; this.direction = -1; }
    else if (this.progress <= 0) { this.progress = 0; this.direction = 1; }

    const rawPos = new THREE.Vector3().lerpVectors(this.start, this.end, this.progress);
    const safeXZ = resolveObstacleCollision(rawPos.x, rawPos.z, 0.35, this.start);
    const pos = new THREE.Vector3(safeXZ.x, rawPos.y + this.getArchElevation(safeXZ), safeXZ.z);
    this.mesh.position.copy(pos);

    const tgt = this.direction === 1 ? this.end : this.start;
    this.mesh.lookAt(tgt.x, this.mesh.position.y, tgt.z);

    this.animTime += dt * this.speed * 4;
    if (this.type === 'cyclist') {
      this.frontWheel.rotation.x += dt * this.speed * 2.8;
      this.backWheel.rotation.x += dt * this.speed * 2.8;
      this.leftLeg.rotation.x = Math.sin(this.animTime * 1.5) * 0.55;
      this.rightLeg.rotation.x = -Math.sin(this.animTime * 1.5) * 0.55;
    } else {
      this.leftLeg.rotation.x = Math.sin(this.animTime) * 0.55;
      this.rightLeg.rotation.x = -Math.sin(this.animTime) * 0.55;
      this.mesh.position.y += Math.abs(Math.sin(this.animTime)) * 0.04;
    }
  }
}