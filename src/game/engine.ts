import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './sound';
import {
  BossVisual,
  createBarrelObstacle,
  createBridgeSegment,
  createGateMesh,
  createGiantBoss,
  createGrenadeVisual,
  createTireStackObstacle,
  CrateVisual,
  GateVisual,
  GrenadeVisual,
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
  GameSettings,
  GateOp,
  getLevelDifficulty,
  getUpgradeCost,
  HudSnapshot,
  PopupTone,
  ScreenPopup,
  UpgradeKey,
  UpgradeLevels,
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
  grenadeCooldown: number;
  throwAnim: number;
  hitFlash: number;
  visual: BossVisual;
}

interface GrenadeEntity {
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  elapsed: number;
  duration: number;
  arcHeight: number;
  radius: number;
  visual: GrenadeVisual;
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
  private stageLength = 180;
  private squadCenterZ = 0;
  private squadCenterX = 0;
  private targetCenterX = 0;
  private dampedZoom = 0;
  private squadCount = 1;
  private peakSquad = 1;
  private weaponLevel = 1;
  private equippedStartingWeapon = 1;
  private unlockedWeapons: number[] = [1];
  private coins = 0;
  private runCoins = 0;
  private upgrades: UpgradeLevels = {
    startSquad: 0,
    firepower: 0,
    fireRate: 0,
    coinBonus: 0,
  };
  private settings: GameSettings = {
    soundEnabled: true,
    volume: 0.65,
    sensitivity: 1.0,
    controlMode: 'drag',
    highQuality: true,
  };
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
  private grenades: GrenadeEntity[] = [];
  private boss: BossState | null = null;

  private fireTimer = 0;
  private popupCounter = 1;
  private hudThrottle = 0;
  private screenShake = 0;
  private obstacleHitCooldown = 0;

  // Input state
  private pointerDown = false;
  private activePointerId: number | null = null;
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

    this.loadPersistentData();

    this.initRendererAndScene();
    if (!this.renderer) return;
    this.initPools();
    this.applySettingsToRenderer();
    this.setupLevel(1, 'menu');
    this.bindEvents();
    this.startLoop();
  }

  private loadPersistentData(): void {
    try {
      const savedBest = localStorage.getItem('bridge_brigade_best');
      if (savedBest) this.bestScore = parseInt(savedBest, 10) || 0;
      const savedCoins = localStorage.getItem('bridge_brigade_coins');
      if (savedCoins) this.coins = Math.max(0, parseInt(savedCoins, 10) || 0);
      const savedWeapons = localStorage.getItem('bridge_brigade_weapons');
      if (savedWeapons) {
        const parsed = JSON.parse(savedWeapons) as number[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.unlockedWeapons = Array.from(new Set([1, ...parsed]));
        }
      }
      const savedEquipped = localStorage.getItem('bridge_brigade_equipped_weapon');
      if (savedEquipped) {
        const lvl = parseInt(savedEquipped, 10) || 1;
        if (this.unlockedWeapons.includes(lvl)) this.equippedStartingWeapon = lvl;
      }
      const savedUpgrades = localStorage.getItem('bridge_brigade_upgrades');
      if (savedUpgrades) {
        const parsed = JSON.parse(savedUpgrades) as Partial<UpgradeLevels>;
        this.upgrades = {
          startSquad: Math.max(0, parsed.startSquad ?? 0),
          firepower: Math.max(0, parsed.firepower ?? 0),
          fireRate: Math.max(0, parsed.fireRate ?? 0),
          coinBonus: Math.max(0, parsed.coinBonus ?? 0),
        };
      }
      const savedSettings = localStorage.getItem('bridge_brigade_settings');
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings) as Partial<GameSettings>;
        this.settings = {
          soundEnabled: parsed.soundEnabled ?? true,
          volume: THREE.MathUtils.clamp(parsed.volume ?? 0.65, 0, 1),
          sensitivity: THREE.MathUtils.clamp(parsed.sensitivity ?? 1.0, 0.5, 2.0),
          controlMode: parsed.controlMode === 'follow' ? 'follow' : 'drag',
          highQuality: parsed.highQuality ?? true,
        };
      }
    } catch {
      // ignore storage failure
    }
    this.sound.setVolume(this.settings.volume);
    this.sound.setMuted(!this.settings.soundEnabled);
  }

  private savePersistentData(): void {
    try {
      localStorage.setItem('bridge_brigade_best', String(this.bestScore));
      localStorage.setItem('bridge_brigade_unlocked', String(this.unlockedStage));
      localStorage.setItem('bridge_brigade_coins', String(this.coins));
      localStorage.setItem('bridge_brigade_weapons', JSON.stringify(this.unlockedWeapons));
      localStorage.setItem('bridge_brigade_equipped_weapon', String(this.equippedStartingWeapon));
      localStorage.setItem('bridge_brigade_upgrades', JSON.stringify(this.upgrades));
      localStorage.setItem('bridge_brigade_settings', JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  private applySettingsToRenderer(): void {
    if (!this.renderer || !this.sunLight) return;
    const allowShadows = this.settings.highQuality && !this.isSoftwareGl;
    this.renderer.shadowMap.enabled = allowShadows;
    this.sunLight.castShadow = allowShadows;
    this.renderer.setPixelRatio(
      !this.settings.highQuality || this.isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio, 2),
    );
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
      bulletGeo: new THREE.CapsuleGeometry(0.1, 0.22, 4, 6),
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

    this.grenades.forEach((g) => {
      this.scene.remove(g.visual.group);
    });
    this.grenades = [];

    this.enemies = [];
    this.bullets.forEach((b) => (b.active = false));
    this.particles.forEach((p) => (p.active = false));
    this.bulletMesh.count = 0;
    this.particleMesh.count = 0;
  }

  private setupLevel(stageNum: number, initialPhase: GamePhase, resetRunStats = true): void {
    this.clearStageObjects();

    const safeStage = Math.max(1, Math.floor(stageNum));
    this.stage = safeStage;
    this.phase = initialPhase;
    this.stageLength = 180 + Math.min(160, (safeStage - 1) * 18);
    this.squadCenterZ = 0;
    this.squadCenterX = 0;
    this.targetCenterX = 0;
    this.dampedZoom = 0;
    this.fireTimer = 0;
    this.screenShake = 0;
    this.obstacleHitCooldown = 0;
    this.runCoins = 0;

    // Subtle sky atmosphere variation per stage tier
    const skyColors = [0x5ec5f7, 0x38bdf8, 0x60a5fa, 0x7dd3fc, 0x818cf8];
    const skyHex = skyColors[(safeStage - 1) % skyColors.length];
    if (this.scene) {
      this.scene.background = new THREE.Color(skyHex);
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.setHex(skyHex);
      }
    }

    if (resetRunStats) {
      this.score = 0;
      this.enemiesDefeated = 0;
      this.barrelsBroken = 0;
      this.weaponLevel = this.equippedStartingWeapon;
      this.peakSquad = 1 + this.upgrades.startSquad;
    } else {
      this.weaponLevel = Math.max(this.weaponLevel, this.equippedStartingWeapon);
    }

    // Start each stage with 1 + StartSquad upgrade soldiers
    const startCount = 1 + this.upgrades.startSquad;
    this.units = [];
    this.setSquadCount(startCount, false);

    // Reposition bridge segments from start
    this.bridgeSegments.forEach((seg, i) => {
      seg.position.z = -i * this.segmentLength;
    });

    this.generateStageEntities(safeStage);
    this.syncCrowdTransforms(0);
    this.emitHud();
  }

  private generateStageEntities(stageNum: number): void {
    const laneLeft = -ROAD_HALF * 0.5;
    const laneRight = ROAD_HALF * 0.5;
    const gateW = ROAD_HALF - 0.35;

    let idCounter = 1;
    // Exact +20% compounded difficulty increase per level (unlimited)
    const diff = getLevelDifficulty(stageNum);
    const packDensityScale = Math.min(2.6, 1 + (stageNum - 1) * 0.16);

    // 1. Opening Hook: Guaranteed friendly gate pair right in view
    this.spawnGate(idCounter++, laneLeft, -18, gateW, 'add', 2);
    this.spawnGate(idCounter++, laneRight, -18, gateW, 'add', 1);

    // First small red enemy vanguard
    this.spawnEnemyPack(0, -30, Math.min(24, Math.round(3 * packDensityScale)), 2.6);

    // 2. Main track sections every ~21m
    let z = -44;
    let waveIndex = 0;
    let nextWeaponTier = Math.min(WEAPONS.length, Math.max(2, this.equippedStartingWeapon + 1));

    while (z > -(this.stageLength - 32)) {
      const pattern = waveIndex % 4;

      if (pattern === 0) {
        const leftIsGood = Math.random() > 0.45;
        const goodOp: GateOp = Math.random() > 0.62 ? 'mul' : 'add';
        const goodVal = goodOp === 'mul' ? 2 : 3 + Math.floor(Math.random() * 5);
        const badVal = Math.max(3, Math.round((3 + Math.random() * 4) * Math.min(8, diff)));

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
          Math.min(26, Math.round((5 + waveIndex) * packDensityScale)),
          3.1,
        );
      } else if (pattern === 1) {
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

        this.spawnObstacle(
          idCounter++,
          'barrel',
          -side * 3.1,
          z - 3,
          Math.round((125 + waveIndex * 18) * diff),
          null,
        );

        this.spawnEnemyPack(0, z - 11, Math.min(28, Math.round((7 + waveIndex) * packDensityScale)), 4.0);
      } else if (pattern === 2) {
        const isMul = Math.random() > 0.5;
        this.spawnGate(
          idCounter++,
          laneLeft,
          z,
          gateW,
          isMul ? 'mul' : 'add',
          isMul ? 2 : 4 + Math.min(10, Math.floor(stageNum * 0.6)),
        );
        this.spawnGate(
          idCounter++,
          laneRight,
          z,
          gateW,
          'add',
          2 + Math.floor(Math.random() * 4),
        );

        this.spawnEnemyPack(0, z - 10, Math.min(30, Math.round((10 + waveIndex * 1.4) * packDensityScale)), 4.8);
      } else {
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
          Math.max(4, Math.round((4 + Math.random() * 3) * Math.min(8, diff))),
        );
        this.spawnEnemyPack(0, z - 11, Math.min(28, Math.round((8 + waveIndex * 1.2) * packDensityScale)), 4.5);
      }

      z -= 21;
      waveIndex++;
    }

    // 3. Final Boss & Honor Guard at end of bridge (+20% HP per level)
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
      attackCooldown: Math.max(0.55, 1.15 / Math.pow(1.05, stageNum - 1)),
      grenadeCooldown: 0.75,
      throwAnim: 0,
      hitFlash: 0,
      visual: bossVisual,
    };

    // Guard horde in front of the Boss
    this.spawnEnemyPack(0, bossZ + 11, Math.min(35, Math.round(14 * packDensityScale)), 4.8);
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
    const diff = getLevelDifficulty(this.stage);
    const enemyHp = Math.round(20 * diff);
    const speedScale = Math.min(2.0, Math.pow(1.05, this.stage - 1));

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
        speed: (3.0 + Math.random() * 0.45) * speedScale,
      });
    }
  }

  public startGame(): void {
    this.sound.unlock();
    if (this.phase === 'menu' || this.phase === 'paused') {
      this.phase = 'playing';
      this.emitHud();
    } else if (this.phase === 'victory') {
      this.setupLevel(this.stage + 1, 'playing', false);
    } else if (this.phase === 'gameover') {
      this.setupLevel(this.stage, 'playing', true);
    }
  }

  public restartCurrentLevel(): void {
    this.sound.unlock();
    this.setupLevel(this.stage, 'playing', true);
  }

  public restartFromLevel1(): void {
    this.sound.unlock();
    this.setupLevel(1, 'playing', true);
  }

  public goToMenu(): void {
    const nextStage = this.phase === 'victory' ? this.stage + 1 : this.stage;
    this.setupLevel(nextStage, 'menu', true);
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
    this.settings.soundEnabled = !muted;
    this.savePersistentData();
    this.emitHud();
    return muted;
  }

  public unlockOrEquipWeapon(level: number): boolean {
    this.sound.unlock();
    const cfg = WEAPONS.find((w) => w.level === level);
    if (!cfg) return false;

    if (this.unlockedWeapons.includes(level)) {
      this.equippedStartingWeapon = level;
      if (this.phase === 'menu' || this.phase === 'paused') {
        this.weaponLevel = level;
      }
      this.sound.playGatePositive(false);
      this.savePersistentData();
      this.emitHud();
      return true;
    }

    if (this.coins < cfg.unlockCost) {
      this.sound.playGateNegative();
      return false;
    }

    this.coins -= cfg.unlockCost;
    this.unlockedWeapons.push(level);
    this.equippedStartingWeapon = level;
    if (this.phase === 'menu' || this.phase === 'paused') {
      this.weaponLevel = level;
    }
    this.sound.playWeaponUpgrade();
    this.savePersistentData();
    this.emitHud();
    return true;
  }

  public buyUpgrade(key: UpgradeKey): boolean {
    this.sound.unlock();
    const currentLevel = this.upgrades[key];
    const cost = getUpgradeCost(key, currentLevel);
    if (this.coins < cost) {
      this.sound.playGateNegative();
      return false;
    }

    this.coins -= cost;
    this.upgrades[key] = currentLevel + 1;
    this.sound.playWeaponUpgrade();
    this.savePersistentData();

    if (key === 'startSquad') {
      if (this.phase === 'menu') {
        this.setSquadCount(1 + this.upgrades.startSquad, true);
      } else if (this.phase === 'paused') {
        this.setSquadCount(this.squadCount + 1, true);
      }
    }
    this.emitHud();
    return true;
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    this.sound.unlock();
    this.settings = { ...this.settings, ...patch };
    this.sound.setVolume(this.settings.volume);
    this.sound.setMuted(!this.settings.soundEnabled);
    this.applySettingsToRenderer();
    this.savePersistentData();
    this.emitHud();
  }

  public resetProgress(): void {
    this.sound.unlock();
    this.coins = 0;
    this.unlockedStage = 1;
    this.bestScore = 0;
    this.unlockedWeapons = [1];
    this.equippedStartingWeapon = 1;
    this.upgrades = {
      startSquad: 0,
      firepower: 0,
      fireRate: 0,
      coinBonus: 0,
    };
    this.savePersistentData();
    this.setupLevel(1, 'menu', true);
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

    // Steering via keyboard (smooth velocity with sensitivity)
    const steerSpeed = 14.5 * this.settings.sensitivity;
    if (this.keys.left) this.targetCenterX -= steerSpeed * dt;
    if (this.keys.right) this.targetCenterX += steerSpeed * dt;
    const margin = Math.min(2.2, 0.8 + Math.sqrt(this.units.length) * 0.16);
    this.targetCenterX = THREE.MathUtils.clamp(
      this.targetCenterX,
      -ROAD_HALF + margin,
      ROAD_HALF - margin,
    );

    const prevCenterX = this.squadCenterX;
    this.squadCenterX = THREE.MathUtils.damp(this.squadCenterX, this.targetCenterX, 18, dt);
    const deltaCenterX = this.squadCenterX - prevCenterX;

    // Carry squad units smoothly with lateral steering so there is zero elastic lag
    for (let i = 0; i < this.units.length; i++) {
      this.units[i].x += deltaCenterX;
    }

    // Boss activation check (walks ahead once squad closes within 22m)
    let forwardSpeed = 7.4;
    if (this.boss && !this.boss.defeated) {
      const distToBoss = this.squadCenterZ - this.boss.z;
      if (distToBoss <= 22) {
        this.boss.active = true;
        forwardSpeed = distToBoss > 8.5 ? 5.8 : 4.2;
      }
    }

    this.squadCenterZ -= forwardSpeed * dt;

    // 1. Sub-stepped crowd separation & formation physics (silky 60Hz+ stability)
    const subSteps = dt > 0.022 ? 2 : 1;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.updateCrowdPhysics(subDt);
    }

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

    // 7. Giant Boss walk-ahead AI, grenades & combat
    this.updateBoss(dt, forwardSpeed);
    this.updateGrenades(dt);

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
    const repelK = 26;
    const springK = 26;
    const damping = Math.exp(-11 * dt);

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
    const fireRateMult = 1 + this.upgrades.fireRate * 0.1;
    const damageMult = 1 + this.upgrades.firepower * 0.15;

    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    this.fireTimer = weapon.fireInterval / fireRateMult;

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
        bullet.damage = weapon.damage * damageMult * Math.max(1, bonusMultiplier * 0.85);
        bullet.color.setHex(weapon.bulletColor);
        bullet.life = 16.5 / weapon.speed;
        firedAny = true;
      }
    }

    if (firedAny) {
      this.sound.playShoot(this.weaponLevel);
    }
  }

  private updateBullets(dt: number): void {
    let activeCount = 0;
    const coinMult = 1 + this.upgrades.coinBonus * 0.2;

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
              const earned = Math.max(1, Math.round(3 * coinMult));
              this.coins += earned;
              this.runCoins += earned;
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
    const coinMult = 1 + this.upgrades.coinBonus * 0.2;
    const earned = Math.round(16 * coinMult);
    this.coins += earned;
    this.runCoins += earned;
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
        this.emitWorldPopup(o.x, 2.8, o.z, `+5 Squad · +${earned}c`, 'positive');
      }
    } else {
      this.emitWorldPopup(o.x, 2.2, o.z, `+${earned} Coins`, 'coin');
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

  private launchBossGrenade(squadForwardSpeed: number, xOffset: number): void {
    if (!this.boss) return;
    const b = this.boss;
    const dist = Math.max(6, this.squadCenterZ - b.z);
    const isLongRange = dist > 26;
    const stageSpeedScale = Math.pow(1.04, Math.min(18, this.stage - 1));
    const flightDuration = isLongRange
      ? Math.min(2.15, 1.35 + dist * 0.011)
      : Math.max(0.95, 1.38 / stageSpeedScale);
    const arcHeight = isLongRange
      ? Math.min(13.5, 5.2 + dist * 0.11)
      : 4.8 + Math.random() * 1.4;
    const radius = Math.min(2.65, 2.1 + (this.stage - 1) * 0.05);

    const leadFactor = isLongRange ? 0.85 : 0.72;
    const leadZ = this.squadCenterZ - squadForwardSpeed * flightDuration * leadFactor;
    const targetX = THREE.MathUtils.clamp(
      this.squadCenterX + xOffset + (Math.random() - 0.5) * 1.4,
      -ROAD_HALF + 1.35,
      ROAD_HALF - 1.35,
    );
    const targetZ = Math.max(b.z + 4.5, leadZ);

    const visual = createGrenadeVisual(radius);
    const startX = b.x - 2.1;
    const startY = 4.4;
    const startZ = b.z + 0.6;
    visual.grenadeMesh.position.set(startX, startY, startZ);
    visual.targetGroup.position.set(targetX, 0, targetZ);
    this.scene.add(visual.group);

    this.grenades.push({
      startX,
      startY,
      startZ,
      targetX,
      targetZ,
      elapsed: 0,
      duration: flightDuration,
      arcHeight,
      radius,
      visual,
    });
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.elapsed += dt;
      const t = Math.min(1, g.elapsed / g.duration);

      const gx = THREE.MathUtils.lerp(g.startX, g.targetX, t);
      const gz = THREE.MathUtils.lerp(g.startZ, g.targetZ, t);
      const gy =
        THREE.MathUtils.lerp(g.startY, 0.25, t) + Math.sin(t * Math.PI) * g.arcHeight;

      g.visual.grenadeMesh.position.set(gx, gy, gz);
      g.visual.grenadeMesh.rotation.x += dt * 9;
      g.visual.grenadeMesh.rotation.z += dt * 6;

      // Telegraph danger fill expands as grenade approaches impact
      const fillScale = 0.08 + t * 0.92;
      g.visual.fillDisc.scale.setScalar(fillScale);
      g.visual.fillMat.opacity = 0.22 + t * 0.36;
      g.visual.ringMat.opacity = 0.65 + Math.sin(g.elapsed * 22) * 0.25;

      if (t >= 1) {
        this.scene.remove(g.visual.group);
        this.grenades.splice(i, 1);

        // Explosion effects & AoE damage
        this.sound.playGrenadeExplosion();
        this.screenShake = Math.max(this.screenShake, 0.44);
        this.spawnParticles(g.targetX, 0.55, g.targetZ, 0xf97316, 18, 10);
        this.spawnParticles(g.targetX, 0.7, g.targetZ, 0xfef08a, 10, 8);
        this.spawnParticles(g.targetX, 0.4, g.targetZ, 0xef4444, 10, 7);

        let hits = 0;
        const rSq = g.radius * g.radius;
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j];
          const wz = this.squadCenterZ + u.z;
          const dx = u.x - g.targetX;
          const dz = wz - g.targetZ;
          const distSq = dx * dx + dz * dz;
          if (distSq <= rSq) {
            hits++;
          } else if (distSq <= rSq * 2.2) {
            const dist = Math.sqrt(distSq) || 0.1;
            u.vx += (dx / dist) * 11;
            u.vz += (dz / dist) * 11;
          }
        }

        if (hits > 0 && this.squadCount > 0) {
          const lost = Math.max(
            1,
            Math.min(hits, Math.max(2, Math.ceil(this.squadCount * 0.28))),
          );
          this.emitWorldPopup(g.targetX, 2.2, g.targetZ, `-${lost}`, 'boss');
          this.setSquadCount(this.squadCount - lost, false);
          this.emitHud();
        }
      }
    }
  }

  private updateBoss(dt: number, squadForwardSpeed: number): void {
    if (!this.boss || this.boss.defeated) return;
    const b = this.boss;

    if (b.hitFlash > 0) {
      b.hitFlash = Math.max(0, b.hitFlash - dt);
      const s = 1 + b.hitFlash * 0.35;
      b.visual.bodyPivot.scale.set(s, 1 / Math.sqrt(s), s);
    } else {
      b.visual.bodyPivot.scale.set(1, 1, 1);
    }

    const distToSquad = this.squadCenterZ - b.z;

    if (!b.active) {
      // Idle stomp at his place before we run straight into him
      const stomp = Math.sin(this.elapsed * 4.2);
      b.visual.bodyPivot.position.y = Math.abs(stomp) * 0.16;
      b.visual.leftLeg.rotation.x = 0;
      b.visual.rightLeg.rotation.x = 0;
      b.visual.rightArm.rotation.x = -stomp * 0.35;

      // Starting from Level 8, boss launches grenades from his place before we reach him!
      if (this.stage >= 8 && distToSquad <= 95 && distToSquad > 22) {
        b.grenadeCooldown -= dt;
        if (b.grenadeCooldown <= 0) {
          b.grenadeCooldown = Math.max(1.35, 2.55 / Math.pow(1.04, this.stage - 8));
          b.throwAnim = 0.45;
          this.sound.playGrenadeLaunch();
          this.launchBossGrenade(squadForwardSpeed, 0);
        }
      }

      if (b.throwAnim > 0) {
        b.throwAnim = Math.max(0, b.throwAnim - dt);
        const p = 1 - b.throwAnim / 0.45;
        b.visual.leftArm.rotation.x = -1.9 + p * 2.5;
      } else {
        b.visual.leftArm.rotation.x = stomp * 0.25;
      }
      return;
    }

    // Boss walks ahead along the bridge (-Z) while staying within short ammo range
    const stageWalkBonus = Math.min(1.0, (this.stage - 1) * 0.08);
    let walkSpeed = 4.6 + stageWalkBonus;
    if (distToSquad < 8.8) {
      walkSpeed = 6.0;
    } else if (distToSquad > 12.8) {
      walkSpeed = 1.4;
    }

    b.z -= walkSpeed * dt;
    const weaveX = Math.sin(this.elapsed * 1.15) * (ROAD_HALF - 2.6);
    b.x = THREE.MathUtils.damp(b.x, weaveX, 2.2, dt);
    b.visual.group.position.set(b.x, 0, b.z);
    b.visual.group.rotation.y = Math.sin(this.elapsed * 1.15) * 0.22;

    // Articulated leg stride & body bounce
    const strideCycle = this.elapsed * 7.4;
    const stride = Math.sin(strideCycle) * 0.56;
    b.visual.leftLeg.rotation.x = stride;
    b.visual.rightLeg.rotation.x = -stride;
    b.visual.bodyPivot.position.y = Math.abs(Math.sin(strideCycle)) * 0.26;
    b.visual.rightArm.rotation.x = -stride * 0.45;

    // Grenade launch AI
    b.grenadeCooldown -= dt;
    if (b.grenadeCooldown <= 0) {
      b.grenadeCooldown = Math.max(0.85, 2.15 / Math.pow(1.06, this.stage - 1));
      b.throwAnim = 0.45;
      this.sound.playGrenadeLaunch();

      if (this.stage >= 3) {
        this.launchBossGrenade(squadForwardSpeed, -1.8);
        this.launchBossGrenade(squadForwardSpeed, 1.8);
      } else {
        this.launchBossGrenade(squadForwardSpeed, 0);
      }
    }

    // Left arm grenade wind-up & throw animation
    if (b.throwAnim > 0) {
      b.throwAnim = Math.max(0, b.throwAnim - dt);
      const p = 1 - b.throwAnim / 0.45;
      b.visual.leftArm.rotation.x = -1.9 + p * 2.5;
    } else {
      b.visual.leftArm.rotation.x = stride * 0.45;
    }

    // Close-range mace slam if squad catches up right next to boss
    if (distToSquad < 5.6) {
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
    const diff = getLevelDifficulty(this.stage);
    this.score += Math.round((1000 + this.squadCount * 40) * diff);
    const coinMult = 1 + this.upgrades.coinBonus * 0.2;
    const bossCoins = Math.round((80 + this.stage * 28) * coinMult);
    this.coins += bossCoins;
    this.runCoins += bossCoins;
    this.saveBestScore();

    if (this.stage + 1 > this.unlockedStage) {
      this.unlockedStage = this.stage + 1;
    }
    this.savePersistentData();

    this.screenShake = 0.55;
    this.sound.playBossDefeat();
    this.spawnParticles(this.boss.x, 3.2, this.boss.z, 0xfde047, 45, 13);
    this.spawnParticles(this.boss.x, 2.6, this.boss.z, 0xf97316, 35, 11);
    this.emitWorldPopup(
      this.boss.x,
      4.5,
      this.boss.z,
      `+${bossCoins} Coins!`,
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

    // Smooth third-person camera tightly locked to forward Z (zero longitudinal jitter)
    this.screenShake = Math.max(0, this.screenShake - dt * 1.8);
    const shakeX = (Math.random() - 0.5) * this.screenShake * 0.8;
    const shakeY = (Math.random() - 0.5) * this.screenShake * 0.6;

    const targetZoom = Math.min(3.5, Math.sqrt(this.squadCount) * 0.34);
    this.dampedZoom = THREE.MathUtils.damp(this.dampedZoom, targetZoom, 6, dt);

    const camTargetX = this.squadCenterX * 0.36 + shakeX;
    const camTargetY = 10.6 + this.dampedZoom * 0.55 + shakeY;
    const camTargetZ = this.squadCenterZ + 13.4 + this.dampedZoom;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, camTargetX, 12, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, camTargetY, 8, dt);
    this.camera.position.z = camTargetZ;
    this.camera.lookAt(this.squadCenterX * 0.3, 1.5, this.squadCenterZ - 12);
  }

  private emitHud(webglError: string | null = null): void {
    const rawProgress = Math.round((-this.squadCenterZ / this.stageLength) * 100);
    const progress =
      this.phase === 'victory' || this.boss?.defeated
        ? 100
        : THREE.MathUtils.clamp(rawProgress, 0, 99);
    const weapon = WEAPONS[Math.min(this.weaponLevel - 1, WEAPONS.length - 1)];

    this.onHudUpdate({
      phase: this.phase,
      stage: this.stage,
      difficultyMultiplier: Number(getLevelDifficulty(this.stage).toFixed(2)),
      progress,
      squadCount: this.squadCount,
      peakSquad: this.peakSquad,
      weaponLevel: this.weaponLevel,
      weaponName: weapon.name,
      equippedStartingWeapon: this.equippedStartingWeapon,
      unlockedWeapons: [...this.unlockedWeapons],
      coins: this.coins,
      runCoins: this.runCoins,
      upgrades: { ...this.upgrades },
      settings: { ...this.settings },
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

  private updateTargetFromFollowPointer(clientX: number): void {
    const rect = this.container.getBoundingClientRect();
    const norm = THREE.MathUtils.clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const centered = (norm - 0.5) * 2; // -1..1
    const margin = Math.min(2.2, 0.8 + Math.sqrt(this.units.length) * 0.16);
    const maxReach = ROAD_HALF - margin;
    this.targetCenterX = THREE.MathUtils.clamp(
      centered * maxReach * (0.9 + this.settings.sensitivity * 0.35),
      -maxReach,
      maxReach,
    );
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.sound.unlock();
    this.pointerDown = true;
    this.activePointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    try {
      this.renderer?.domElement.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    if (this.phase === 'playing' && this.settings.controlMode === 'follow') {
      this.updateTargetFromFollowPointer(e.clientX);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.settings.controlMode === 'follow') {
      if (this.pointerDown || e.pointerType === 'mouse') {
        this.updateTargetFromFollowPointer(e.clientX);
      }
      return;
    }

    if (!this.pointerDown) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    const width = this.container.clientWidth || window.innerWidth;
    const dragFactor =
      ((ROAD_WIDTH * 1.25) / Math.max(320, Math.min(width, 760))) *
      this.settings.sensitivity;
    this.targetCenterX += dx * dragFactor;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.pointerDown = false;
    this.activePointerId = null;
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
