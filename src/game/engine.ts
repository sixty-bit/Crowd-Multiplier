import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './sound';
import {
  BossVisual,
  createBarrelObstacle,
  createBridgeSegment,
  createGateMesh,
  createGiantBoss,
  createTireStackObstacle,
  CrateVisual,
  GateVisual,
  InstancedCrowdRenderer,
  SharedAssets,
} from './models';
import {
  createContactShadowTexture,
  createOceanTexture,
  createRoadTexture,
  createSunGlowTexture,
  createTireTexture,
  createWoodBarrelTexture,
} from './textures';
import {
  GamePhase,
  GateOp,
  HudSnapshot,
  MAX_STAGES,
  PopupTone,
  ScreenPopup,
  WEAPONS,
} from './types';

const ROAD_WIDTH = 12;
const ROAD_HALF = ROAD_WIDTH * 0.5;
const MAX_VISUAL_SOLDIERS = 150;
const MAX_VISUAL_ENEMIES = 160;
const MAX_BULLETS = 220;
const MAX_PARTICLES = 260;

interface SquadUnit {
  x: number;
  z: number; // relative to squadCenterZ
  vx: number;
  vz: number;
  phase: number;
  scale: number;
}

interface EnemyUnit {
  x: number;
  z: number; // world Z
  hp: number;
  phase: number;
  speed: number;
}

interface GateEntity {
  id: number;
  x: number;
  z: number;
  width: number;
  op: GateOp;
  value: number;
  triggered: boolean;
  visual: GateVisual;
}

interface ObstacleEntity {
  id: number;
  kind: 'barrel' | 'tires';
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  rewardWeaponLevel: number | null;
  destroyed: boolean;
  hitFlash: number;
  visual: CrateVisual;
}

interface Bullet {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  color: THREE.Color;
  life: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface BossState {
  active: boolean;
  defeated: boolean;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  attackCooldown: number;
  hitFlash: number;
  visual: BossVisual;
}

// Reusable math objects (zero GC in loop)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _projVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class BridgeGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onPopup: (popup: ScreenPopup) => void;

  public readonly sound = new SoundEngine();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;

  // Environment & World
  private bridgeSegments: THREE.Group[] = [];
  private segmentLength = 24;
  private oceanMesh!: THREE.Mesh;
  private oceanTex!: THREE.CanvasTexture;
  private roadTex!: THREE.CanvasTexture;
  private sunLight!: THREE.DirectionalLight;
  private sharedAssets!: SharedAssets;

  // Instanced pools
  private blueCrowd!: InstancedCrowdRenderer;
  private redCrowd!: InstancedCrowdRenderer;
  private bulletMesh!: THREE.InstancedMesh;
  private particleMesh!: THREE.InstancedMesh;

  // Gameplay state
  private phase: GamePhase = 'menu';
  private stage = 1;
  private unlockedStage = 1;
  private campaignCleared = false;
  private stageLength = 180;
  private squadCenterZ = 0;
  private squadCenterX = 0;
  private targetCenterX = 0;
  private squadCount = 1;
  private peakSquad = 1;
  private weaponLevel = 1;
  private score = 0;
  private bestScore = 0;
  private enemiesDefeated = 0;
  private barrelsBroken = 0;

  private units: SquadUnit[] = [];
  private enemies: EnemyUnit[] = [];
  private gates: GateEntity[] = [];
  private obstacles: ObstacleEntity[] = [];
  private bullets: Bullet[] = [];
  private particles: Particle[] = [];
  private boss: BossState | null = null;

  private fireTimer = 0;
  private popupCounter = 1;
  private hudThrottle = 0;
  private screenShake = 0;
  private obstacleHitCooldown = 0;

  // Input state
  private pointerDown = false;
  private lastPointerX = 0;
  private keys = { left: false, right: false };

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onPopup: (popup: ScreenPopup) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPopup = onPopup;

    try {
      const savedBest = localStorage.getItem('bridge_brigade_best');
      if (savedBest) this.bestScore = parseInt(savedBest, 10) || 0;
      const savedUnlock = localStorage.getItem('bridge_brigade_unlocked');
      if (savedUnlock) {
        this.unlockedStage = THREE.MathUtils.clamp(
          parseInt(savedUnlock, 10) || 1,
          1,
          MAX_STAGES,
        );
      }
      const savedCleared = localStorage.getItem('bridge_brigade_cleared');
      if (savedCleared === '1') this.campaignCleared = true;
    } catch {
      // ignore storage failure
    }

    this.initRendererAndScene();
    if (!this.renderer) return;
    this.initPools();
    this.setupLevel(1, 'menu');
    this.bindEvents();
    this.startLoop();
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = detectSoftwareGl();

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.emitHud('WebGL rendering is unavailable in this browser.');
      return;
    }

    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5ec5f7);
    this.scene.fog = new THREE.Fog(0x7ad4fc, 58, 175);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 240);
    this.camera.position.set(0, 11.2, 13.8);
    this.camera.lookAt(0, 1.4, -10);

    // 3-point outdoor daylight rig
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x0369a1, 0.9);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.95);
    this.sunLight.position.set(-18, 32, 14);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 90;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.6);
    rimLight.position.set(16, 12, -25);
    this.scene.add(rimLight);

    // Sun glow in sky
    const sunTex = createSunGlowTexture();
    const sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sunTex,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    sunSprite.position.set(-34, 40, -105);
    sunSprite.scale.set(28, 28, 1);
    this.scene.add(sunSprite);

    // Procedural textures & shared assets
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.roadTex = createRoadTexture(maxAniso);
    this.roadTex.repeat.set(1, 3);
    this.oceanTex = createOceanTexture(maxAniso);

    const roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTex,
      roughness: 0.85,
      metalness: 0.05,
    });

    // Build repeating suspension bridge segments
    const segCount = 9;
    for (let i = 0; i < segCount; i++) {
      const seg = createBridgeSegment(
        this.segmentLength,
        ROAD_WIDTH,
        roadMat,
        i % 2 === 1,
      );
      seg.position.z = -i * this.segmentLength;
      this.scene.add(seg);
      this.bridgeSegments.push(seg);
    }

    // Sparkling ocean plane below bridge
    const oceanGeo = new THREE.PlaneGeometry(420, 420);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: this.oceanTex,
      roughness: 0.22,
      metalness: 0.25,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.position.y = -4.2;
    this.scene.add(this.oceanMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private initPools(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });

    this.sharedAssets = {
      woodMat: new THREE.MeshStandardMaterial({
        map: createWoodBarrelTexture(maxAniso),
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.05,
      }),
      ironMat: new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.35,
        metalness: 0.78,
      }),
      tireMat: new THREE.MeshStandardMaterial({
        map: createTireTexture(maxAniso),
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.08,
      }),
      goldMat: new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.75,
      }),
      glowRingMat: new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      }),
      shadowMat,
      bulletGeo: new THREE.CapsuleGeometry(0.11, 0.55, 4, 6),
      particleGeo: new THREE.SphereGeometry(0.2, 6, 6),
    };
    this.sharedAssets.bulletGeo.rotateX(Math.PI / 2);

    this.blueCrowd = new InstancedCrowdRenderer(
      this.scene,
      MAX_VISUAL_SOLDIERS,
      false,
      shadowMat,
    );
    this.redCrowd = new InstancedCrowdRenderer(
      this.scene,
      MAX_VISUAL_ENEMIES,
      true,
      shadowMat,
    );

    const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.bulletMesh = new THREE.InstancedMesh(
      this.sharedAssets.bulletGeo,
      bulletMat,
      MAX_BULLETS,
    );
    this.bulletMesh.count = 0;
    this.bulletMesh.frustumCulled = false;
    this.scene.add(this.bulletMesh);

    const partMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(
      this.sharedAssets.particleGeo,
      partMat,
      MAX_PARTICLES,
    );
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        x: 0,
        y: 0.9,
        z: 0,
        vx: 0,
        vz: -40,
        damage: 15,
        color: new THREE.Color(0x38bdf8),
        life: 0,
      });
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        size: 1,
        color: new THREE.Color(0xffffff),
      });
    }
  }

  private clearStageObjects(): void {
    this.gates.forEach((g) => {
      this.scene.remove(g.visual.group);
      g.visual.label.texture.dispose();
    });
    this.gates = [];

    this.obstacles.forEach((o) => {
      this.scene.remove(o.visual.group);
      o.visual.hpLabel.texture.dispose();
    });
    this.obstacles = [];

    if (this.boss) {
      this.scene.remove(this.boss.visual.group);
      this.boss.visual.hpLabel.texture.dispose();
      this.boss = null;
    }

    this.enemies = [];
    this.bullets.forEach((b) => (b.active = false));
    this.particles.forEach((p) => (p.active = false));
    this.bulletMesh.count = 0;
    this.particleMesh.count = 0;
  }

  private setupLevel(stageNum: number, initialPhase: GamePhase, resetRunStats = true): void {
    this.clearStageObjects();

    const clampedStage = THREE.MathUtils.clamp(stageNum, 1, MAX_STAGES);
    this.stage = clampedStage;
    this.phase = initialPhase;
    this.stageLength = 180 + (clampedStage - 1) * 24;
    this.squadCenterZ = 0;
    this.squadCenterX = 0;
    this.targetCenterX = 0;
    this.fireTimer = 0;
    this.screenShake = 0;
    this.obstacleHitCooldown = 0;

    if (resetRunStats || clampedStage === 1) {
      this.score = 0;
      this.enemiesDefeated = 0;
      this.barrelsBroken = 0;
      this.weaponLevel = 1;
      this.peakSquad = 1;
    }

    // Start each stage with 1 soldier (squad multiplies via gates)
    this.units = [];
    this.setSquadCount(1, false);

    // Reposition bridge segments from start
    this.bridgeSegments.forEach((seg, i) => {
      seg.position.z = -i * this.segmentLength;
    });

    this.generateStageEntities(clampedStage);
    this.syncCrowdTransforms(0);
    this.emitHud();
  }

  private generateStageEntities(stageNum: number): void {
    const laneLeft = -ROAD_HALF * 0.5;
    const laneRight = ROAD_HALF * 0.5;
    const gateW = ROAD_HALF - 0.35;

    let idCounter = 1;
    // Exact +20% compounded difficulty increase per level
    const diff = Math.pow(1.2, stageNum - 1);

    // 1. Opening Hook: Guaranteed friendly gate pair right in view
    this.spawnGate(idCounter++, laneLeft, -18, gateW, 'add', 2);
    this.spawnGate(idCounter++, laneRight, -18, gateW, 'add', 1);

    // First small red enemy vanguard
    this.spawnEnemyPack(0, -30, Math.round(3 * diff), 2.6);

    // 2. Main track sections every ~21m
    let z = -44;
    let waveIndex = 0;
    let nextWeaponTier = Math.min(WEAPONS.length, 2);

    while (z > -(this.stageLength - 32)) {
      const pattern = waveIndex % 4;

      if (pattern === 0) {
        // Dual Gate Choice: Good vs Bad OR Risk vs Reward
        const leftIsGood = Math.random() > 0.45;
        const goodOp: GateOp = Math.random() > 0.65 ? 'mul' : 'add';
        const goodVal = goodOp === 'mul' ? 2 : 3 + Math.floor(Math.random() * 4);
        const badVal = Math.max(3, Math.round((3 + Math.random() * 4) * diff));

        this.spawnGate(
          idCounter++,
          laneLeft,
          z,
          gateW,
          leftIsGood ? goodOp : 'sub',
          leftIsGood ? goodVal : badVal,
        );
        this.spawnGate(
          idCounter++,
          laneRight,
          z,
          gateW,
          leftIsGood ? 'sub' : goodOp,
          leftIsGood ? badVal : goodVal,
        );

        this.spawnEnemyPack(
          leftIsGood ? laneRight : laneLeft,
          z - 9,
          Math.round((5 + waveIndex) * diff),
          3.1,
        );
      } else if (pattern === 1) {
        // Shootable Weapon Barrel / Tire Stack + flanking enemy squad
        const side = waveIndex % 2 === 0 ? -1 : 1;
        const kind = nextWeaponTier >= 3 ? 'tires' : 'barrel';
        const baseHp = kind === 'tires' ? 250 : 160;
        const hp = Math.round((baseHp + waveIndex * 24) * diff);
        this.spawnObstacle(
          idCounter++,
          kind,
          side * 2.7,
          z,
          hp,
          nextWeaponTier,
        );
        nextWeaponTier = Math.min(WEAPONS.length, nextWeaponTier + 1);

        // Blocking barrel on opposite side
        this.spawnObstacle(
          idCounter++,
          'barrel',
          -side * 3.1,
          z - 3,
          Math.round((125 + waveIndex * 18) * diff),
          null,
        );

        this.spawnEnemyPack(0, z - 11, Math.round((7 + waveIndex) * diff), 4.0);
      } else if (pattern === 2) {
        // Double multiplier / addition gates + dense enemy horde
        const isMul = Math.random() > 0.52;
        this.spawnGate(
          idCounter++,
          laneLeft,
          z,
          gateW,
          isMul ? 'mul' : 'add',
          isMul ? 2 : 4 + Math.floor(stageNum * 0.5),
        );
        this.spawnGate(
          idCounter++,
          laneRight,
          z,
          gateW,
          'add',
          2 + Math.floor(Math.random() * 4),
        );

        this.spawnEnemyPack(0, z - 10, Math.round((10 + waveIndex * 1.5) * diff), 4.8);
      } else {
        // Weapon Tire Stack + Red Hazard Gate + Enemy Wave
        const side = Math.random() > 0.5 ? 1 : -1;
        this.spawnObstacle(
          idCounter++,
          'tires',
          side * 2.9,
          z,
          Math.round((310 + waveIndex * 28) * diff),
          nextWeaponTier,
        );
        nextWeaponTier = Math.min(WEAPONS.length, nextWeaponTier + 1);

        this.spawnGate(
          idCounter++,
          -side * 2.95,
          z,
          gateW * 0.9,
          'sub',
          Math.max(4, Math.round((4 + Math.random() * 3) * diff)),
        );
        this.spawnEnemyPack(0, z - 11, Math.round((8 + waveIndex * 1.2) * diff), 4.5);
      }

      z -= 21;
      waveIndex++;
    }

    // 3. Final Boss & Honor Guard at end of bridge (+20% HP per stage)
    const bossZ = -this.stageLength;
    const bossMaxHp = Math.round(680 * diff);
    const bossVisual = createGiantBoss(bossMaxHp, this.sharedAssets.shadowMat);
    bossVisual.group.position.set(0, 0, bossZ);
    this.scene.add(bossVisual.group);

    this.boss = {
      active: false,
      defeated: false,
      x: 0,
      z: bossZ,
      hp: bossMaxHp,
      maxHp: bossMaxHp,
      attackCooldown: 1.15 / Math.pow(1.06, stageNum - 1),
      hitFlash: 0,
      visual: bossVisual,
    };

    // Guard horde in front of the Boss
    this.spawnEnemyPack(0, bossZ + 11, Math.round(14 * diff), 4.8);
  }

  private spawnGate(
    id: number,
    x: number,
    z: number,
    width: number,
    op: GateOp,
    value: number,
  ): void {
    const visual = createGateMesh(op, value, width);
    visual.group.position.set(x, 0, z);
    this.scene.add(visual.group);
    this.gates.push({
      id,
      x,
      z,
      width,
      op,
      value,
      triggered: false,
      visual,
    });
  }

  private spawnObstacle(
    id: number,
    kind: 'barrel' | 'tires',
    x: number,
    z: number,
    hp: number,
    rewardWeaponLevel: number | null,
  ): void {
    const visual =
      kind === 'tires'
        ? createTireStackObstacle(hp, rewardWeaponLevel, this.sharedAssets)
        : createBarrelObstacle(hp, rewardWeaponLevel, this.sharedAssets);
    visual.group.position.set(x, 0, z);
    this.scene.add(visual.group);
    this.obstacles.push({
      id,
      kind,
      x,
      z,
      radius: kind === 'tires' ? 1.4 : 1.15,
      hp,
      maxHp: hp,
      rewardWeaponLevel,
      destroyed: false,
      hitFlash: 0,
      visual,
    });
  }

  private spawnEnemyPack(centerX: number, centerZ: number, count: number, spreadX: number): void {
    const diff = Math.pow(1.2, this.stage - 1);
    const enemyHp = Math.round(20 * diff);
    const speedScale = Math.pow(1.06, this.stage - 1);

    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / 5);
      const col = (i % 5) - 2;
      const ex = THREE.MathUtils.clamp(
        centerX + col * (spreadX * 0.38) + (Math.random() - 0.5) * 0.55,
        -ROAD_HALF + 0.7,
        ROAD_HALF - 0.7,
      );
      const ez = centerZ - row * 1.05 + (Math.random() - 0.5) * 0.45;
      this.enemies.push({
        x: ex,
        z: ez,
        hp: enemyHp,
        phase: Math.random() * Math.PI * 2,
        speed: (3.0 + Math.random() * 0.5) * speedScale,
      });
    }
  }

  public startGame(): void {
    this.sound.unlock();
    if (this.phase === 'menu' || this.phase === 'paused') {
      this.phase = 'playing';
      this.emitHud();
    } else if (this.phase === 'victory') {
      if (this.stage < MAX_STAGES) {
        this.setupLevel(this.stage + 1, 'playing', false);
      } else {
        // Restart campaign from Level 1 after clearing Level 5
        this.setupLevel(1, 'playing', true);
      }
    } else if (this.phase === 'gameover') {
      this.setupLevel(this.stage, 'playing', true);
    }
  }

  public selectStage(stageNum: number): void {
    this.sound.unlock();
    const allowed = THREE.MathUtils.clamp(stageNum, 1, this.unlockedStage);
    this.setupLevel(allowed, 'playing', true);
  }

  public goToMenu(): void {
    this.setupLevel(this.stage, 'menu', true);
  }

  public restartGame(): void {
    this.sound.unlock();
    this.setupLevel(1, 'playing', true);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.emitHud();
    }
  }

  public toggleMute(): boolean {
    this.sound.unlock();
    const muted = this.sound.toggleMute();
    this.emitHud();
    return muted;
  }

  private setSquadCount(newCount: number, popAnim = true): void {
    const clamped = Math.max(0, Math.floor(newCount));
    this.squadCount = clamped;
    if (clamped > this.peakSquad) this.peakSquad = clamped;

    const targetVisual = Math.min(clamped, MAX_VISUAL_SOLDIERS);

    while (this.units.length < targetVisual) {
      const idx = this.units.length;
      const angle = idx * 2.39996;
      const r = 0.55 * Math.sqrt(idx);
      this.units.push({
        x: this.squadCenterX + Math.cos(angle) * r,
        z: Math.sin(angle) * r,
        vx: 0,
        vz: 0,
        phase: Math.random() * Math.PI * 2,
        scale: popAnim ? 0.15 : 1,
      });
    }

    if (this.units.length > targetVisual) {
      this.units.length = targetVisual;
    }

    if (this.squadCount <= 0 && this.phase === 'playing') {
      this.phase = 'gameover';
      this.saveBestScore();
      this.sound.playGameOver();
      this.emitHud();
    }
  }

  private saveBestScore(): void {
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem('bridge_brigade_best', String(this.bestScore));
      } catch {
        // ignore
      }
    }
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed = 7,
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.4;
        p.y = y + Math.random() * 0.5;
        p.z = z + (Math.random() - 0.5) * 0.4;
        const theta = Math.random() * Math.PI * 2;
        const spd = speed * (0.4 + Math.random() * 0.8);
        p.vx = Math.cos(theta) * spd;
        p.vy = 2.5 + Math.random() * speed * 0.8;
        p.vz = Math.sin(theta) * spd;
        p.maxLife = 0.35 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.size = 0.65 + Math.random() * 0.9;
        p.color.setHex(colorHex);
        spawned++;
      }
    }
  }

  private emitWorldPopup(worldX: number, worldY: number, worldZ: number, text: string, tone: PopupTone): void {
    if (!this.camera) return;
    _projVec.set(worldX, worldY, worldZ).project(this.camera);
    if (_projVec.z > 1) return;
    const xPct = THREE.MathUtils.clamp((_projVec.x * 0.5 + 0.5) * 100, 12, 88);
    const yPct = THREE.MathUtils.clamp((-_projVec.y * 0.5 + 0.5) * 100, 14, 82);
    this.onPopup({
      id: this.popupCounter++,
      text,
      x: xPct,
      y: yPct,
      tone,
    });
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now?: number) => {
      if (this.disposed) return;
      const t = typeof now === 'number' ? now : performance.now();
      const dt = Math.min((t - this.lastTime) / 1000, 0.05);
      this.lastTime = t;

      this.update(dt);
      if (this.renderer) {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(() => tick());
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(() => tick(), 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number): void {
    this.elapsed += dt;

    // Ocean shimmer animation (always runs even in menu!)
    if (this.oceanTex) {
      this.oceanTex.offset.y -= dt * 0.06;
      this.oceanTex.offset.x = Math.sin(this.elapsed * 0.4) * 0.03;
    }

    // Rotate weapon rewards on barrels/tire stacks
    for (const obs of this.obstacles) {
      if (!obs.destroyed && obs.visual.weaponPivot) {
        obs.visual.weaponPivot.rotation.y = this.elapsed * 2.1;
        obs.visual.weaponPivot.position.y = 2.58 + Math.sin(this.elapsed * 3.2) * 0.12;
      }
    }

    if (this.phase === 'menu') {
      // Gentle idle running showcase
      this.syncCrowdTransforms(dt);
      this.updateCameraAndBridge(dt);
      return;
    }

    if (this.phase !== 'playing') {
      this.updateParticles(dt);
      this.syncCrowdTransforms(dt);
      return;
    }

    // Steering via keyboard
    const steerSpeed = 12.5;
    if (this.keys.left) this.targetCenterX -= steerSpeed * dt;
    if (this.keys.right) this.targetCenterX += steerSpeed * dt;
    const margin = Math.min(2.2, 0.8 + Math.sqrt(this.units.length) * 0.16);
    this.targetCenterX = THREE.MathUtils.clamp(
      this.targetCenterX,
      -ROAD_HALF + margin,
      ROAD_HALF - margin,
    );

    this.squadCenterX = THREE.MathUtils.damp(this.squadCenterX, this.targetCenterX, 12, dt);

    // Boss activation check
    let forwardSpeed = 7.4;
    if (this.boss && !this.boss.defeated) {
      const distToBoss = this.squadCenterZ - this.boss.z;
      if (distToBoss <= 20) {
        this.boss.active = true;
        // Slow down as squad engages the Giant Boss
        forwardSpeed = distToBoss > 8.5 ? 2.4 : 0;
      }
    }

    this.squadCenterZ -= forwardSpeed * dt;

    // 1. Crowd separation & spring-formation physics
    this.updateCrowdPhysics(dt);

    // 2. Auto-firing weapons
    this.updateFiring(dt);

    // 3. Bullets & hit detection
    this.updateBullets(dt);

    // 4. Gates collision
    this.updateGates();

    // 5. Obstacles collision & flash decay
    this.updateObstacles(dt);

    // 6. Enemy horde movement & squad collisions
    this.updateEnemies(dt);

    // 7. Giant Boss AI & combat
    this.updateBoss(dt);

    // 8. Particles & camera
    this.updateParticles(dt);
    this.syncCrowdTransforms(dt);
    this.updateCameraAndBridge(dt);

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.08) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private updateCrowdPhysics(dt: number): void {
    const n = this.units.length;
    if (n === 0) return;

    const minDist = 0.84;
    const minDistSq = minDist * minDist;
    const repelK = 28;
    const springK = 22;
    const damping = Math.exp(-9 * dt);

    // Formation target + spring
    for (let i = 0; i < n; i++) {
      const u = this.units[i];
      u.scale = THREE.MathUtils.damp(u.scale, 1, 14, dt);

      const angle = i * 2.399963;
      const radius = 0.62 * Math.sqrt(i);
      const tx = this.squadCenterX + Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius * 0.88;

      u.vx += (tx - u.x) * springK * dt;
      u.vz += (tz - u.z) * springK * dt;
    }

    // Pairwise separation repulsion
    for (let i = 0; i < n; i++) {
      const a = this.units[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.units[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDistSq) {
          const dist = Math.sqrt(dSq) || 0.001;
          const overlap = minDist - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          const push = overlap * repelK * dt;
          a.vx -= nx * push;
          a.vz -= nz * push;
          b.vx += nx * push;
          b.vz += nz * push;
        }
      }
    }

    // Integrate + bridge boundary clamp
    const boundX = ROAD_HALF - 0.55;
    for (let i = 0; i < n; i++) {
      const u = this.units[i];
      u.vx *= damping;
      u.vz *= damping;
      u.x += u.vx * dt;
      u.z += u.vz * dt;
      if (u.x < -boundX) {
        u.x = -boundX;
        u.vx = Math.max(0, u.vx);
      } else if (u.x > boundX) {
        u.x = boundX;
        u.vx = Math.min(0, u.vx);
      }
      u.z = THREE.MathUtils.clamp(u.z, -5.8, 5.8);
    }
  }

  private updateFiring(dt: number): void {
    if (this.squadCount <= 0) return;
    const weapon = WEAPONS[Math.min(this.weaponLevel - 1, WEAPONS.length - 1)];

    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    this.fireTimer = weapon.fireInterval;

    // Representative shooters from front/spread of squad so bullets look dense and clear
    const maxShooters = Math.min(this.units.length, 24);
    const step = Math.max(1, Math.floor(this.units.length / maxShooters));
    const bonusMultiplier = this.squadCount / Math.max(1, maxShooters);

    let firedAny = false;
    for (let i = 0; i < this.units.length && i < maxShooters * step; i += step) {
      const u = this.units[i];
      const worldZ = this.squadCenterZ + u.z - 0.55;

      for (let p = 0; p < weapon.pellets; p++) {
        const spreadOffset =
          weapon.pellets === 1
            ? (Math.random() - 0.5) * weapon.spread
            : (p / (weapon.pellets - 1) - 0.5) * weapon.spread * 2;

        const bullet = this.bullets.find((b) => !b.active);
        if (!bullet) break;

        bullet.active = true;
        bullet.x = u.x + 0.2;
        bullet.y = 0.92;
        bullet.z = worldZ;
        bullet.vx = Math.sin(spreadOffset) * weapon.speed;
        bullet.vz = -Math.cos(spreadOffset) * weapon.speed;
        bullet.damage = weapon.damage * Math.max(1, bonusMultiplier * 0.85);
        bullet.color.setHex(weapon.bulletColor);
        bullet.life = 0.85;
        firedAny = true;
      }
    }

    if (firedAny) {
      this.sound.playShoot(this.weaponLevel);
    }
  }

  private updateBullets(dt: number): void {
    let activeCount = 0;
    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        continue;
      }

      let hit = false;

      // Check obstacles first
      for (let j = 0; j < this.obstacles.length; j++) {
        const o = this.obstacles[j];
        if (o.destroyed) continue;
        const dx = b.x - o.x;
        const dz = b.z - o.z;
        if (dx * dx + dz * dz < (o.radius + 0.25) * (o.radius + 0.25)) {
          o.hp = Math.max(0, o.hp - b.damage);
          o.hitFlash = 0.08;
          o.visual.hpLabel.draw(String(Math.ceil(o.hp)));
          this.spawnParticles(b.x, b.y, b.z, b.color.getHex(), 2, 4);
          hit = true;

          if (o.hp <= 0) {
            this.destroyObstacle(o);
          }
          break;
        }
      }

      // Check enemies
      if (!hit) {
        for (let k = this.enemies.length - 1; k >= 0; k--) {
          const e = this.enemies[k];
          const dx = b.x - e.x;
          const dz = b.z - e.z;
          if (dx * dx + dz * dz < 0.72) {
            e.hp -= b.damage;
            hit = true;
            if (e.hp <= 0) {
              this.spawnParticles(e.x, 0.9, e.z, 0xef4444, 6, 6);
              this.enemies.splice(k, 1);
              this.enemiesDefeated++;
              this.score += 25;
              this.sound.playEnemyDefeat();
            } else {
              this.spawnParticles(b.x, b.y, b.z, 0xfca5a5, 2, 3);
            }
            break;
          }
        }
      }

      // Check boss
      if (!hit && this.boss && !this.boss.defeated) {
        const dx = b.x - this.boss.x;
        const dz = b.z - this.boss.z;
        if (dx * dx + dz * dz < 8.5) {
          this.boss.hp = Math.max(0, this.boss.hp - b.damage);
          this.boss.hitFlash = 0.08;
          this.boss.visual.hpLabel.draw(String(Math.ceil(this.boss.hp)));
          this.spawnParticles(b.x, b.y + 1.2, b.z + 1.4, 0xf97316, 3, 5);
          this.sound.playBossHit();
          hit = true;

          if (this.boss.hp <= 0) {
            this.defeatBoss();
          }
        }
      }

      if (hit) {
        b.active = false;
        continue;
      }

      _pos.set(b.x, b.y, b.z);
      _quat.identity();
      _scale.setScalar(1);
      _mat4.compose(_pos, _quat, _scale);
      this.bulletMesh.setMatrixAt(activeCount, _mat4);
      this.bulletMesh.setColorAt(activeCount, b.color);
      activeCount++;
    }

    this.bulletMesh.count = activeCount;
    this.bulletMesh.instanceMatrix.needsUpdate = true;
    if (this.bulletMesh.instanceColor) this.bulletMesh.instanceColor.needsUpdate = true;
  }

  private destroyObstacle(o: ObstacleEntity): void {
    o.destroyed = true;
    o.visual.group.visible = false;
    this.barrelsBroken++;
    this.score += 120;
    this.screenShake = Math.max(this.screenShake, 0.25);
    this.sound.playCrateBreak();
    this.spawnParticles(
      o.x,
      1.1,
      o.z,
      o.kind === 'tires' ? 0xfacc15 : 0xd97706,
      18,
      9,
    );

    if (o.rewardWeaponLevel !== null) {
      if (o.rewardWeaponLevel > this.weaponLevel) {
        this.weaponLevel = o.rewardWeaponLevel;
        const cfg = WEAPONS[this.weaponLevel - 1];
        this.sound.playWeaponUpgrade();
        this.emitWorldPopup(o.x, 3.0, o.z, `Lv${cfg.level} ${cfg.name}!`, 'weapon');
      } else {
        this.setSquadCount(this.squadCount + 5);
        this.emitWorldPopup(o.x, 2.8, o.z, '+5 Squad!', 'positive');
      }
    } else {
      this.emitWorldPopup(o.x, 2.2, o.z, '+120', 'positive');
    }
    this.emitHud();
  }

  private updateGates(): void {
    for (const g of this.gates) {
      if (g.triggered) continue;
      if (Math.abs(this.squadCenterZ - g.z) < 0.95) {
        // Check horizontal overlap with squad center or any soldier
        const halfGate = g.width * 0.52;
        const hitGate =
          Math.abs(this.squadCenterX - g.x) <= halfGate ||
          this.units.some((u) => Math.abs(u.x - g.x) <= halfGate * 0.88);

        if (hitGate) {
          g.triggered = true;
          g.visual.paneMat.opacity = 0.1;

          // Also disable sibling gate at same Z so the player picks one lane per pair!
          for (const other of this.gates) {
            if (!other.triggered && Math.abs(other.z - g.z) < 1.0) {
              other.triggered = true;
              other.visual.paneMat.opacity = 0.14;
            }
          }

          let nextCount = this.squadCount;
          if (g.op === 'add') nextCount += g.value;
          else if (g.op === 'mul') nextCount *= g.value;
          else if (g.op === 'sub') nextCount -= g.value;

          const isPositive = g.op === 'add' || g.op === 'mul';
          const labelText =
            g.op === 'mul' ? `X${g.value}` : g.op === 'add' ? `+${g.value}` : `-${g.value}`;

          if (isPositive) {
            this.sound.playGatePositive(g.op === 'mul');
            this.spawnParticles(g.x, 1.3, g.z, 0xfde047, 16, 8);
            this.score += g.op === 'mul' ? 150 : g.value * 20;
            this.emitWorldPopup(g.x, 2.5, g.z, labelText, 'positive');
          } else {
            this.sound.playGateNegative();
            this.spawnParticles(g.x, 1.3, g.z, 0xf43f5e, 14, 7);
            this.screenShake = Math.max(this.screenShake, 0.25);
            this.emitWorldPopup(g.x, 2.5, g.z, labelText, 'negative');
          }

          this.setSquadCount(nextCount, true);
          this.emitHud();
        }
      }
    }
  }

  private updateObstacles(dt: number): void {
    this.obstacleHitCooldown = Math.max(0, this.obstacleHitCooldown - dt);

    for (const o of this.obstacles) {
      if (o.destroyed) continue;
      if (o.hitFlash > 0) {
        o.hitFlash = Math.max(0, o.hitFlash - dt);
        const s = 1 + o.hitFlash * 0.7;
        o.visual.group.scale.set(s, 1 / Math.sqrt(s), s);
      } else {
        o.visual.group.scale.set(1, 1, 1);
      }

      // Physical collision against squad soldiers
      if (Math.abs(this.squadCenterZ - o.z) < 6.5) {
        for (let i = this.units.length - 1; i >= 0; i--) {
          const u = this.units[i];
          const wz = this.squadCenterZ + u.z;
          const dx = u.x - o.x;
          const dz = wz - o.z;
          const hitR = o.radius + 0.35;
          if (dx * dx + dz * dz < hitR * hitR) {
            // Knock unit away and deduct 1 soldier if cooldown ready
            const dist = Math.sqrt(dx * dx + dz * dz) || 0.1;
            u.vx += (dx / dist) * 10;
            u.vz += (dz / dist) * 10;

            if (this.obstacleHitCooldown <= 0) {
              this.obstacleHitCooldown = 0.22;
              this.sound.playSquadHit();
              this.screenShake = Math.max(this.screenShake, 0.2);
              this.spawnParticles(u.x, 0.9, wz, 0x38bdf8, 6, 5);
              this.setSquadCount(this.squadCount - 1, false);
              o.hp = Math.max(0, o.hp - 35);
              o.visual.hpLabel.draw(String(Math.ceil(o.hp)));
              if (o.hp <= 0) this.destroyObstacle(o);
              this.emitHud();
            }
          }
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      // Activate march toward squad once within 32m
      if (e.z - this.squadCenterZ > -32) {
        e.z += e.speed * dt;
        const dx = this.squadCenterX - e.x;
        e.x += Math.sign(dx) * Math.min(Math.abs(dx), 1.6 * dt);
      }

      // Clean up passed enemies behind camera
      if (e.z > this.squadCenterZ + 12) {
        this.enemies.splice(i, 1);
        continue;
      }

      // Check collision with blue soldiers
      let collided = false;
      for (let j = this.units.length - 1; j >= 0; j--) {
        const u = this.units[j];
        const wz = this.squadCenterZ + u.z;
        const dx = e.x - u.x;
        const dz = e.z - wz;
        if (dx * dx + dz * dz < 0.78) {
          this.spawnParticles((e.x + u.x) * 0.5, 0.9, (e.z + wz) * 0.5, 0xf43f5e, 8, 6);
          this.enemies.splice(i, 1);
          this.sound.playSquadHit();
          this.setSquadCount(this.squadCount - 1, false);
          this.emitHud();
          collided = true;
          break;
        }
      }
      if (collided) continue;
    }
  }

  private updateBoss(dt: number): void {
    if (!this.boss || this.boss.defeated) return;
    const b = this.boss;

    // Idle stomp & weapon swing animation
    const stomp = Math.sin(this.elapsed * 5.2);
    b.visual.bodyPivot.position.y = Math.abs(stomp) * 0.22;
    b.visual.leftArm.rotation.x = stomp * 0.35;
    b.visual.rightArm.rotation.x = -stomp * 0.45;

    if (b.hitFlash > 0) {
      b.hitFlash = Math.max(0, b.hitFlash - dt);
      const s = 1 + b.hitFlash * 0.35;
      b.visual.bodyPivot.scale.set(s, 1 / Math.sqrt(s), s);
    } else {
      b.visual.bodyPivot.scale.set(1, 1, 1);
    }

    if (!b.active) return;

    // Advance slowly toward squad if far
    const dist = this.squadCenterZ - b.z;
    if (dist > 4.8) {
      b.z += 2.2 * dt;
      b.x = THREE.MathUtils.damp(b.x, this.squadCenterX * 0.65, 2.5, dt);
      b.visual.group.position.set(b.x, 0, b.z);
    } else {
      // Mace slam attack!
      b.attackCooldown -= dt;
      if (b.attackCooldown <= 0) {
        b.attackCooldown = 1.05;
        const lost = Math.max(1, Math.min(4, Math.ceil(this.squadCount * 0.14)));
        this.sound.playSquadHit();
        this.screenShake = Math.max(this.screenShake, 0.42);
        this.spawnParticles(this.squadCenterX, 1.0, this.squadCenterZ - 1, 0xef4444, 16, 8);
        this.emitWorldPopup(this.squadCenterX, 2.4, this.squadCenterZ, `-${lost}`, 'boss');
        this.setSquadCount(this.squadCount - lost, false);
        this.emitHud();
      }
    }
  }

  private defeatBoss(): void {
    if (!this.boss || this.boss.defeated) return;
    this.boss.defeated = true;
    this.boss.visual.group.visible = false;
    this.score += Math.round((1000 + this.squadCount * 40) * Math.pow(1.2, this.stage - 1));
    this.saveBestScore();

    if (this.stage >= MAX_STAGES) {
      this.campaignCleared = true;
      try {
        localStorage.setItem('bridge_brigade_cleared', '1');
      } catch {
        // ignore
      }
    } else if (this.stage + 1 > this.unlockedStage) {
      this.unlockedStage = this.stage + 1;
      try {
        localStorage.setItem('bridge_brigade_unlocked', String(this.unlockedStage));
      } catch {
        // ignore
      }
    }

    this.screenShake = 0.55;
    this.sound.playBossDefeat();
    this.spawnParticles(this.boss.x, 3.2, this.boss.z, 0xfde047, 45, 13);
    this.spawnParticles(this.boss.x, 2.6, this.boss.z, 0xf97316, 35, 11);
    this.emitWorldPopup(
      this.boss.x,
      4.5,
      this.boss.z,
      this.stage >= MAX_STAGES ? 'CAMPAIGN CLEAR!' : 'BOSS DEFEATED!',
      'weapon',
    );

    this.phase = 'victory';
    this.emitHud();
  }

  private updateParticles(dt: number): void {
    let count = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy -= 22 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.1, p.y + p.vy * dt);
      p.z += p.vz * dt;

      const s = p.size * (p.life / p.maxLife);
      _pos.set(p.x, p.y, p.z);
      _quat.identity();
      _scale.setScalar(s);
      _mat4.compose(_pos, _quat, _scale);
      this.particleMesh.setMatrixAt(count, _mat4);
      this.particleMesh.setColorAt(count, p.color);
      count++;
    }
    this.particleMesh.count = count;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private syncCrowdTransforms(_dt: number): void {
    const worldUnits = this.units.map((u) => ({
      x: u.x,
      z: this.squadCenterZ + u.z,
      phase: u.phase,
      scale: u.scale,
    }));
    this.blueCrowd.update(worldUnits, -1, true, this.elapsed);

    const visibleEnemies = this.enemies
      .filter((e) => e.z > this.squadCenterZ - 95 && e.z < this.squadCenterZ + 12)
      .map((e) => ({
        x: e.x,
        z: e.z,
        phase: e.phase,
      }));
    this.redCrowd.update(visibleEnemies, 1, false, this.elapsed);
  }

  private updateCameraAndBridge(dt: number): void {
    // Endless bridge segment recycling ahead of squad
    for (const seg of this.bridgeSegments) {
      if (seg.position.z > this.squadCenterZ + this.segmentLength * 1.4) {
        seg.position.z -= this.bridgeSegments.length * this.segmentLength;
      }
    }

    this.oceanMesh.position.z = this.squadCenterZ - 45;

    // Update sun shadow frustum around squad
    this.sunLight.position.set(this.squadCenterX - 18, 32, this.squadCenterZ + 12);
    this.sunLight.target.position.set(this.squadCenterX, 0, this.squadCenterZ - 10);

    // Smooth third-person camera following squad
    this.screenShake = Math.max(0, this.screenShake - dt * 1.8);
    const shakeX = (Math.random() - 0.5) * this.screenShake * 0.8;
    const shakeY = (Math.random() - 0.5) * this.screenShake * 0.6;

    const crowdSpreadZoom = Math.min(3.5, Math.sqrt(this.squadCount) * 0.34);
    const camTargetX = this.squadCenterX * 0.38 + shakeX;
    const camTargetY = 10.6 + crowdSpreadZoom * 0.55 + shakeY;
    const camTargetZ = this.squadCenterZ + 13.4 + crowdSpreadZoom;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camTargetX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camTargetY, 6, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, camTargetZ, 8, dt);
    this.camera.lookAt(this.squadCenterX * 0.3, 1.5, this.squadCenterZ - 12);
  }

  private emitHud(webglError: string | null = null): void {
    const progress = THREE.MathUtils.clamp(
      Math.round((-this.squadCenterZ / this.stageLength) * 100),
      0,
      100,
    );
    const weapon = WEAPONS[Math.min(this.weaponLevel - 1, WEAPONS.length - 1)];

    this.onHudUpdate({
      phase: this.phase,
      stage: this.stage,
      maxStages: MAX_STAGES,
      unlockedStage: this.unlockedStage,
      campaignCleared: this.campaignCleared,
      difficultyMultiplier: Number(Math.pow(1.2, this.stage - 1).toFixed(2)),
      progress,
      squadCount: this.squadCount,
      peakSquad: this.peakSquad,
      weaponLevel: this.weaponLevel,
      weaponName: weapon.name,
      score: this.score,
      bestScore: Math.max(this.bestScore, this.score),
      enemiesDefeated: this.enemiesDefeated,
      barrelsBroken: this.barrelsBroken,
      bossActive: Boolean(this.boss?.active && !this.boss?.defeated),
      bossHp: this.boss ? Math.ceil(this.boss.hp) : 0,
      bossMaxHp: this.boss ? this.boss.maxHp : 0,
      muted: this.sound.isMuted(),
      webglError,
    });
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.sound.unlock();
    this.pointerDown = true;
    this.lastPointerX = e.clientX;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const width = this.container.clientWidth || window.innerWidth;
    const sensitivity = (ROAD_WIDTH * 1.35) / Math.max(320, Math.min(width, 640));
    this.targetCenterX += dx * sensitivity;
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      this.keys.left = true;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      this.keys.right = true;
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (this.phase !== 'playing') {
        this.startGame();
      }
    } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
    } else if (e.key === 'm' || e.key === 'M') {
      this.toggleMute();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      this.keys.left = false;
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      this.keys.right = false;
    }
  };

  private handleResize = (): void => {
    if (!this.renderer || !this.camera) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.emitHud('WebGL context was lost. Restoring...');
  };

  private handleContextRestored = (): void => {
    this.emitHud(null);
  };

  private bindEvents(): void {
    const dom = this.renderer?.domElement;
    if (dom) {
      dom.addEventListener('pointerdown', this.handlePointerDown);
      dom.addEventListener('webglcontextlost', this.handleContextLost);
      dom.addEventListener('webglcontextrestored', this.handleContextRestored);
    }
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this.handlePointerDown);
      dom.removeEventListener('webglcontextlost', this.handleContextLost);
      dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);

    this.clearStageObjects();
    this.blueCrowd?.dispose();
    this.redCrowd?.dispose();
    this.roadTex?.dispose();
    this.oceanTex?.dispose();
    this.sound.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.container) {
        this.container.removeChild(this.renderer.domElement);
      }
    }
  }
}
