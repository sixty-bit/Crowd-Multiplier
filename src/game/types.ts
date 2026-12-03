export type GamePhase = 'menu' | 'playing' | 'paused' | 'victory' | 'gameover';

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
  },
];

export type GateOp = 'add' | 'sub' | 'mul';

export type PopupTone = 'positive' | 'negative' | 'weapon' | 'boss';

export interface ScreenPopup {
  id: number;
  text: string;
  x: number; // viewport % 0..100
  y: number; // viewport % 0..100
  tone: PopupTone;
}

export const MAX_STAGES = 5;

export interface LevelInfo {
  stage: number;
  title: string;
  difficultyMultiplier: number;
  difficultyLabel: string;
}

export const LEVELS: LevelInfo[] = [
  { stage: 1, title: 'Coastal Crossing', difficultyMultiplier: 1.0, difficultyLabel: '1.00x' },
  { stage: 2, title: 'Harbor Gauntlet', difficultyMultiplier: 1.2, difficultyLabel: '1.20x' },
  { stage: 3, title: 'Iron Span', difficultyMultiplier: 1.44, difficultyLabel: '1.44x' },
  { stage: 4, title: 'Titan Causeway', difficultyMultiplier: 1.728, difficultyLabel: '1.73x' },
  { stage: 5, title: 'Final Showdown', difficultyMultiplier: 2.0736, difficultyLabel: '2.07x' },
];

export interface HudSnapshot {
  phase: GamePhase;
  stage: number;
  maxStages: number;
  unlockedStage: number;
  campaignCleared: boolean;
  difficultyMultiplier: number;
  progress: number;
  squadCount: number;
  peakSquad: number;
  weaponLevel: number;
  weaponName: string;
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
