export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory' | 'gameover';

export type MenuTab = 'play' | 'weapons' | 'upgrades' | 'settings';

export type ControlMode = 'drag' | 'follow';

export interface WeaponConfig {
  level: number;
  name: string;
  damage: number;
  fireInterval: number;
  pellets: number;
  spread: number;
  speed: number;
  bulletColor: number;
  glowColor: string;
  unlockCost: number;
  description: string;
}

export const WEAPONS: WeaponConfig[] = [
  {
    level: 1,
    name: 'Cadet Carbine',
    damage: 14,
    fireInterval: 0.34,
    pellets: 1,
    spread: 0.02,
    speed: 36,
    bulletColor: 0x38bdf8,
    glowColor: '#38bdf8',
    unlockCost: 0,
    description: 'Balanced standard issue rifle for steady crowd fire.',
  },
  {
    level: 2,
    name: 'Golden Pistol',
    damage: 22,
    fireInterval: 0.28,
    pellets: 1,
    spread: 0.03,
    speed: 40,
    bulletColor: 0xfbbf24,
    glowColor: '#fbbf24',
    unlockCost: 150,
    description: 'High-caliber golden sidearm with punchy single shots.',
  },
  {
    level: 3,
    name: 'Tactical SMG',
    damage: 18,
    fireInterval: 0.19,
    pellets: 1,
    spread: 0.05,
    speed: 44,
    bulletColor: 0x22d3ee,
    glowColor: '#22d3ee',
    unlockCost: 350,
    description: 'Rapid-fire submachine gun that shreds enemy waves.',
  },
  {
    level: 4,
    name: 'Striker Rifle',
    damage: 28,
    fireInterval: 0.21,
    pellets: 2,
    spread: 0.07,
    speed: 48,
    bulletColor: 0xf97316,
    glowColor: '#f97316',
    unlockCost: 700,
    description: 'Twin-shot assault rifle built for armored barrels.',
  },
  {
    level: 5,
    name: 'Heavy Repeater',
    damage: 34,
    fireInterval: 0.17,
    pellets: 2,
    spread: 0.08,
    speed: 52,
    bulletColor: 0x60a5fa,
    glowColor: '#60a5fa',
    unlockCost: 1200,
    description: 'High-velocity twin repeater with heavy stopping power.',
  },
  {
    level: 6,
    name: 'Hyper Scatter',
    damage: 32,
    fireInterval: 0.18,
    pellets: 3,
    spread: 0.13,
    speed: 55,
    bulletColor: 0xc084fc,
    glowColor: '#c084fc',
    unlockCost: 2000,
    description: 'Triple-beam plasma scattergun that clears entire lanes.',
  },
];

export type UpgradeKey = 'startSquad' | 'firepower' | 'fireRate' | 'coinBonus';

export interface UpgradeLevels {
  startSquad: number;
  firepower: number;
  fireRate: number;
  coinBonus: number;
}

export interface GameSettings {
  soundEnabled: boolean;
  volume: number; // 0..1
  sensitivity: number; // 0.5..2.0
  controlMode: ControlMode;
  highQuality: boolean;
}

export function getLevelDifficulty(stage: number): number {
  return Math.pow(1.2, Math.max(0, stage - 1));
}

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number {
  const base: Record<UpgradeKey, number> = {
    startSquad: 120,
    firepower: 100,
    fireRate: 110,
    coinBonus: 130,
  };
  return Math.round(base[key] * Math.pow(1.45, currentLevel));
}

export type GateOp = 'add' | 'sub' | 'mul';

export type PopupTone = 'positive' | 'negative' | 'weapon' | 'boss' | 'coin';

export interface ScreenPopup {
  id: number;
  text: string;
  x: number; // viewport % 0..100
  y: number; // viewport % 0..100
  tone: PopupTone;
}

export interface HudSnapshot {
  phase: GamePhase;
  stage: number;
  difficultyMultiplier: number;
  progress: number;
  squadCount: number;
  peakSquad: number;
  weaponLevel: number;
  weaponName: string;
  equippedStartingWeapon: number;
  unlockedWeapons: number[];
  coins: number;
  runCoins: number;
  upgrades: UpgradeLevels;
  settings: GameSettings;
  score: number;
  bestScore: number;
  enemiesDefeated: number;
  barrelsBroken: number;
  bossActive: boolean;
  bossHp: number;
  bossMaxHp: number;
  muted: boolean;
  webglError: string | null;
}
