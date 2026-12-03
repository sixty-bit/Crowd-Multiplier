import React, { useState } from 'react';
import {
  Coins,
  Crosshair,
  Flame,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  GameSettings,
  HudSnapshot,
  MenuTab,
  ScreenPopup,
  UpgradeKey,
  WEAPONS,
  getLevelDifficulty,
  getUpgradeCost,
} from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  popups: ScreenPopup[];
  onStart: () => void;
  onRestartLevel: () => void;
  onRestartFromLevel1: () => void;
  onGoToMenu: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onUnlockOrEquipWeapon: (level: number) => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onResetProgress: () => void;
}

const UPGRADE_META: {
  key: UpgradeKey;
  title: string;
  effectText: (lvl: number) => string;
  nextDelta: string;
  icon: React.FC<{ className?: string }>;
  accent: string;
}[] = [
  {
    key: 'startSquad',
    title: 'Squad Size',
    effectText: (lvl) => `Start with ${1 + lvl} soldier${lvl === 0 ? '' : 's'}`,
    nextDelta: '+1 Soldier',
    icon: Users,
    accent: 'text-sky-300',
  },
  {
    key: 'firepower',
    title: 'Firepower',
    effectText: (lvl) => `+${lvl * 15}% bullet damage`,
    nextDelta: '+15% Damage',
    icon: Flame,
    accent: 'text-orange-300',
  },
  {
    key: 'fireRate',
    title: 'Fire Rate',
    effectText: (lvl) => `+${lvl * 10}% attack speed`,
    nextDelta: '+10% Speed',
    icon: Zap,
    accent: 'text-cyan-300',
  },
  {
    key: 'coinBonus',
    title: 'Coin Bounty',
    effectText: (lvl) => `+${lvl * 20}% coins earned`,
    nextDelta: '+20% Coins',
    icon: Coins,
    accent: 'text-amber-300',
  },
];

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  popups,
  onStart,
  onRestartLevel,
  onRestartFromLevel1,
  onGoToMenu,
  onTogglePause,
  onToggleMute,
  onUnlockOrEquipWeapon,
  onBuyUpgrade,
  onUpdateSettings,
  onResetProgress,
}) => {
  const [activeTab, setActiveTab] = useState<MenuTab>('play');
  const [pauseTab, setPauseTab] = useState<'actions' | 'weapons' | 'upgrades'>('actions');
  const [confirmReset, setConfirmReset] = useState(false);

  const activeWeapon =
    WEAPONS[Math.min(Math.max(hud.weaponLevel - 1, 0), WEAPONS.length - 1)];
  const equippedWeapon =
    WEAPONS[
      Math.min(
        Math.max(hud.equippedStartingWeapon - 1, 0),
        WEAPONS.length - 1,
      )
    ];
  const nextDifficulty = getLevelDifficulty(hud.stage + 1);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top HUD Row */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left: Level, Difficulty, Score & Coins */}
        <div
          className="pointer-events-auto flex flex-col gap-1 rounded-xl border border-white/15 px-3 py-2 sm:px-3.5"
          style={{ backgroundColor: 'rgba(11, 22, 44, 0.84)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs font-semibold text-sky-300">
            <span>Level {hud.stage}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300">
              {hud.difficultyMultiplier.toFixed(2)}x
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-white">
              Score {hud.score.toLocaleString()}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-300">
            <span className="font-mono-num flex items-center gap-1 font-bold text-amber-300">
              <Coins className="h-3.5 w-3.5 text-amber-400" />
              {hud.coins.toLocaleString()}
            </span>
            <span className="font-mono-num text-slate-300">
              Best {hud.bestScore.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Top-Center: Progress Bar + Boss Skull */}
        <div className="flex flex-1 max-w-[200px] sm:max-w-sm flex-col items-center pt-1">
          <div className="flex w-full items-center gap-2">
            <div className="relative h-6 flex-1 overflow-hidden rounded-full border-2 border-slate-950 bg-slate-900/90 shadow-md">
              <div
                className="h-full transition-[width] duration-150 ease-out"
                style={{
                  width: `${hud.progress}%`,
                  background:
                    'linear-gradient(90deg, #0284c7 0%, #38bdf8 65%, #7dd3fc 100%)',
                }}
              />
              <span className="font-display font-mono-num arcade-outline absolute inset-0 flex items-center justify-center text-xs font-extrabold tracking-wide text-white">
                {hud.progress}%
              </span>
            </div>
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 border-slate-950 bg-white text-slate-900 shadow-md"
              aria-label="Boss target"
            >
              <Skull className="h-4 w-4 text-rose-600" strokeWidth={2.5} />
            </div>
          </div>

          {hud.bossActive && (
            <div
              className="mt-2 flex items-center gap-2 rounded-lg border border-orange-400/50 px-3 py-1"
              style={{ backgroundColor: 'rgba(124, 45, 18, 0.9)' }}
            >
              <span className="text-xs font-bold text-orange-200">Boss</span>
              <span className="font-mono-num text-xs font-bold text-white">
                {hud.bossHp.toLocaleString()} / {hud.bossMaxHp.toLocaleString()}
              </span>
            </div>
          )}
        </div>

        {/* Top-Right: Sound & Pause Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-white transition-transform active:scale-95 hover:border-sky-300/60 focus-visible:outline-2 focus-visible:outline-sky-300"
            style={{ backgroundColor: 'rgba(11, 22, 44, 0.84)' }}
          >
            {hud.muted ? (
              <VolumeX className="h-5 w-5 text-rose-300" />
            ) : (
              <Volume2 className="h-5 w-5 text-sky-300" />
            )}
          </button>

          {(hud.phase === 'playing' || hud.phase === 'paused') && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-white transition-transform active:scale-95 hover:border-sky-300/60 focus-visible:outline-2 focus-visible:outline-sky-300"
              style={{ backgroundColor: 'rgba(11, 22, 44, 0.84)' }}
            >
              {hud.phase === 'paused' ? (
                <Play className="h-5 w-5 text-emerald-300" />
              ) : (
                <Pause className="h-5 w-5 text-white" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* World-to-Screen Floating Popups */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {popups.map((p) => (
          <div
            key={p.id}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            className={`animate-float-popup font-display arcade-outline absolute whitespace-nowrap text-xl sm:text-2xl font-black tracking-tight ${
              p.tone === 'positive'
                ? 'text-sky-300'
                : p.tone === 'weapon'
                  ? 'text-amber-300'
                  : p.tone === 'coin'
                    ? 'text-yellow-300'
                    : p.tone === 'boss'
                      ? 'text-orange-400'
                      : 'text-rose-400'
            }`}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* WebGL Error */}
      {hud.webglError && (
        <div
          className="pointer-events-auto m-auto max-w-sm rounded-2xl border border-rose-400/40 p-6 text-center shadow-2xl"
          style={{ backgroundColor: 'rgba(10, 18, 36, 0.94)' }}
        >
          <h2 className="font-display text-2xl font-extrabold text-white">
            Graphics Notice
          </h2>
          <p className="mt-2 text-sm text-slate-300">{hud.webglError}</p>
        </div>
      )}

      {/* Main Tabbed Menu */}
      {!hud.webglError && hud.phase === 'menu' && (
        <div
          className="pointer-events-auto m-auto flex max-h-[80vh] w-full max-w-xl flex-col rounded-2xl border border-white/20 px-4 py-5 sm:px-6 sm:py-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 20, 42, 0.92)' }}
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display arcade-outline text-3xl sm:text-4xl font-black tracking-tight text-white">
                Bridge Brigade
              </h1>
              <p className="mt-0.5 text-xs text-sky-200/80">
                Endless escalating bridge battles · +20% harder every level
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5">
              <Coins className="h-4 w-4 text-amber-400" />
              <span className="font-mono-num text-sm font-extrabold text-amber-300">
                {hud.coins.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Menu Navigation Tabs */}
          <div className="mt-4 grid grid-cols-4 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
            {(
              [
                { id: 'play', label: 'Play', icon: Play },
                { id: 'weapons', label: 'Weapons', icon: Swords },
                { id: 'upgrades', label: 'Upgrades', icon: Sparkles },
                { id: 'settings', label: 'Settings', icon: SettingsIcon },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    setConfirmReset(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs sm:text-sm font-bold transition-colors ${
                    selected
                      ? 'bg-sky-500 text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Content Area */}
          <div className="mt-4 overflow-y-auto pr-0.5">
            {activeTab === 'play' && (
              <div className="flex flex-col items-center text-center">
                {/* Endless Current Level Card (No Level Selection) */}
                <div className="w-full rounded-xl border border-sky-400/35 bg-sky-500/10 p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    Endless Campaign
                  </div>
                  <div className="font-display mt-1 text-3xl font-black text-white">
                    Level {hud.stage}
                  </div>
                  <div className="font-mono-num mt-1 text-xs font-bold text-amber-300">
                    Difficulty {hud.difficultyMultiplier.toFixed(2)}x · Next {nextDifficulty.toFixed(2)}x (+20%)
                  </div>
                </div>

                {/* Current Loadout Summary */}
                <div className="mt-3 grid w-full grid-cols-2 gap-2.5 text-left">
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      Starting Squad
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-white">
                      <Users className="h-4 w-4 text-sky-300" />
                      <span className="font-mono-num">
                        {1 + hud.upgrades.startSquad} Soldiers
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      Equipped Weapon
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-white">
                      <Crosshair
                        className="h-4 w-4 shrink-0"
                        style={{ color: equippedWeapon.glowColor }}
                      />
                      <span className="truncate">{equippedWeapon.name}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-3 text-xs font-medium text-sky-200/90">
                  <span>
                    {hud.settings.controlMode === 'drag'
                      ? 'Drag or A / D to steer'
                      : 'Move pointer or A / D to steer'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Auto-fire active</span>
                </div>

                <button
                  type="button"
                  onClick={onStart}
                  className="font-display mt-4 flex w-full max-w-[260px] items-center justify-center gap-2.5 rounded-xl bg-sky-500 px-6 py-3.5 text-lg font-extrabold text-slate-950 shadow-lg transition-transform hover:bg-sky-400 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Play className="h-5 w-5 fill-slate-950" />
                  <span>Play Level {hud.stage}</span>
                </button>
              </div>
            )}

            {activeTab === 'weapons' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {WEAPONS.map((w) => {
                  const isUnlocked = hud.unlockedWeapons.includes(w.level);
                  const isEquipped = hud.equippedStartingWeapon === w.level;
                  const canAfford = hud.coins >= w.unlockCost;
                  const shotsPerSec = (1 / w.fireInterval).toFixed(1);

                  return (
                    <div
                      key={w.level}
                      className={`flex flex-col justify-between rounded-xl border p-3 transition-colors ${
                        isEquipped
                          ? 'border-sky-400 bg-sky-500/15'
                          : 'border-white/15 bg-white/5'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: w.glowColor }}
                            />
                            <span className="font-display text-sm font-extrabold text-white">
                              {w.name}
                            </span>
                          </div>
                          <span className="font-mono-num text-[11px] font-bold text-amber-300">
                            Lv{w.level}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-300">
                          {w.description}
                        </p>
                        <div className="font-mono-num mt-2 flex items-center gap-3 text-[11px] text-sky-200">
                          <span>DMG {w.damage}</span>
                          <span>·</span>
                          <span>{shotsPerSec}/s</span>
                          <span>·</span>
                          <span>{w.pellets}x Shot</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!isUnlocked && !canAfford}
                        onClick={() => onUnlockOrEquipWeapon(w.level)}
                        className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition-all ${
                          isEquipped
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                            : isUnlocked
                              ? 'bg-sky-500 text-slate-950 hover:bg-sky-400 active:scale-95'
                              : canAfford
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                                : 'cursor-not-allowed bg-slate-800/80 text-slate-500 border border-white/10'
                        }`}
                      >
                        {isEquipped ? (
                          <span>Equipped</span>
                        ) : isUnlocked ? (
                          <span>Equip Starting Weapon</span>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            <span>Unlock · {w.unlockCost.toLocaleString()}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'upgrades' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {UPGRADE_META.map((u) => {
                  const lvl = hud.upgrades[u.key];
                  const cost = getUpgradeCost(u.key, lvl);
                  const canAfford = hud.coins >= cost;
                  const Icon = u.icon;

                  return (
                    <div
                      key={u.key}
                      className="flex flex-col justify-between rounded-xl border border-white/15 bg-white/5 p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Icon className={`h-4 w-4 ${u.accent}`} />
                            <span className="font-display text-sm font-extrabold text-white">
                              {u.title}
                            </span>
                          </div>
                          <span className="font-mono-num text-xs font-bold text-sky-300">
                            Lv {lvl}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-200">
                          {u.effectText(lvl)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onBuyUpgrade(u.key)}
                        className={`mt-3 flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-extrabold transition-all ${
                          canAfford
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                            : 'cursor-not-allowed border border-white/10 bg-slate-800/80 text-slate-500'
                        }`}
                      >
                        <span>{u.nextDelta}</span>
                        <span className="font-mono-num flex items-center gap-1">
                          <Coins className="h-3.5 w-3.5" />
                          {cost.toLocaleString()}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {activeTab === 'settings' && (
              <div className="flex flex-col gap-3">
                {/* Control Mode */}
                <div className="rounded-xl border border-white/15 bg-white/5 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">
                      Steering Mode
                    </span>
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'drag', label: 'Drag / Swipe' },
                          { id: 'follow', label: 'Follow Cursor' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({ controlMode: opt.id })
                          }
                          className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                            hud.settings.controlMode === opt.id
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-white/10 text-slate-300 hover:bg-white/20'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Steering Sensitivity */}
                <div className="rounded-xl border border-white/15 bg-white/5 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">
                      Steering Sensitivity
                    </span>
                    <span className="font-mono-num font-bold text-sky-300">
                      {hud.settings.sensitivity.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={hud.settings.sensitivity}
                    onChange={(e) =>
                      onUpdateSettings({
                        sensitivity: parseFloat(e.target.value),
                      })
                    }
                    className="mt-2 h-2 w-full cursor-pointer accent-sky-400"
                  />
                </div>

                {/* Audio Volume & Mute */}
                <div className="rounded-xl border border-white/15 bg-white/5 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">Sound Volume</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-num font-bold text-sky-300">
                        {hud.settings.soundEnabled
                          ? `${Math.round(hud.settings.volume * 100)}%`
                          : 'Muted'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            soundEnabled: !hud.settings.soundEnabled,
                          })
                        }
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                          hud.settings.soundEnabled
                            ? 'bg-emerald-500/25 text-emerald-300'
                            : 'bg-rose-500/25 text-rose-300'
                        }`}
                      >
                        {hud.settings.soundEnabled ? 'On' : 'Off'}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={hud.settings.volume}
                    onChange={(e) =>
                      onUpdateSettings({
                        volume: parseFloat(e.target.value),
                        soundEnabled: parseFloat(e.target.value) > 0,
                      })
                    }
                    className="mt-2 h-2 w-full cursor-pointer accent-sky-400"
                  />
                </div>

                {/* Graphics Quality */}
                <div className="flex items-center justify-between rounded-xl border border-white/15 bg-white/5 p-3.5">
                  <div>
                    <div className="text-xs font-bold text-white">
                      Graphics Quality
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {hud.settings.highQuality
                        ? 'Crisp pixel ratio & shadows'
                        : 'Performance mode for slower devices'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {[
                      { val: true, label: 'High' },
                      { val: false, label: 'Fast' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ highQuality: opt.val })
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                          hud.settings.highQuality === opt.val
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Reset Save Data (2-step inline confirmation) */}
                <div className="flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-500/10 p-3.5">
                  <div className="flex items-center gap-2 text-xs text-rose-200">
                    <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                    <span>Reset unlocked levels, weapons & upgrades</span>
                  </div>
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/35"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Reset</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onResetProgress();
                          setConfirmReset(false);
                        }}
                        className="rounded-lg bg-rose-500 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-rose-400"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/20"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Paused Modal with In-Game Weapons & Upgrades */}
      {!hud.webglError && hud.phase === 'paused' && (
        <div
          className="pointer-events-auto m-auto flex max-h-[78vh] w-full max-w-xl flex-col rounded-2xl border border-white/20 px-4 py-5 sm:px-6 sm:py-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 20, 42, 0.94)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Paused
              </h2>
              <p className="mt-0.5 text-xs text-slate-300">
                Level {hud.stage} · Difficulty {hud.difficultyMultiplier.toFixed(2)}x
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5">
              <Coins className="h-4 w-4 text-amber-400" />
              <span className="font-mono-num text-sm font-extrabold text-amber-300">
                {hud.coins.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-slate-950/60 p-1">
            {(
              [
                { id: 'actions', label: 'Pause', icon: Play },
                { id: 'weapons', label: 'Weapons', icon: Swords },
                { id: 'upgrades', label: 'Upgrades', icon: Sparkles },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setPauseTab(id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs sm:text-sm font-bold transition-colors ${
                  pauseTab === id
                    ? 'bg-sky-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 overflow-y-auto pr-0.5">
            {pauseTab === 'actions' && (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPauseTab('actions');
                    onTogglePause();
                  }}
                  className="font-display flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-base font-extrabold text-slate-950 transition-transform hover:bg-sky-400 active:scale-95"
                >
                  <Play className="h-4 w-4 fill-slate-950" />
                  <span>Resume Level {hud.stage}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPauseTab('actions');
                    onRestartLevel();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/15"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Restart Level {hud.stage}</span>
                </button>
                {hud.stage > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPauseTab('actions');
                      onRestartFromLevel1();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/15"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Restart from Level 1</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPauseTab('actions');
                    onGoToMenu();
                  }}
                  className="flex w-full items-center justify-center rounded-xl border border-white/15 px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <span>Main Menu</span>
                </button>
              </div>
            )}

            {pauseTab === 'weapons' && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {WEAPONS.map((w) => {
                    const isUnlocked = hud.unlockedWeapons.includes(w.level);
                    const isActiveNow = hud.weaponLevel === w.level;
                    const canAfford = hud.coins >= w.unlockCost;
                    const shotsPerSec = (1 / w.fireInterval).toFixed(1);

                    return (
                      <div
                        key={w.level}
                        className={`flex flex-col justify-between rounded-xl border p-3 transition-colors ${
                          isActiveNow
                            ? 'border-sky-400 bg-sky-500/15'
                            : 'border-white/15 bg-white/5'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-3 w-3 rounded-full"
                                style={{ backgroundColor: w.glowColor }}
                              />
                              <span className="font-display text-sm font-extrabold text-white">
                                {w.name}
                              </span>
                            </div>
                            <span className="font-mono-num text-[11px] font-bold text-amber-300">
                              Lv{w.level}
                            </span>
                          </div>
                          <div className="font-mono-num mt-1.5 flex items-center gap-3 text-[11px] text-sky-200">
                            <span>DMG {w.damage}</span>
                            <span>·</span>
                            <span>{shotsPerSec}/s</span>
                            <span>·</span>
                            <span>{w.pellets}x Shot</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!isUnlocked && !canAfford}
                          onClick={() => onUnlockOrEquipWeapon(w.level)}
                          className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition-all ${
                            isActiveNow
                              ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                              : isUnlocked
                                ? 'bg-sky-500 text-slate-950 hover:bg-sky-400 active:scale-95'
                                : canAfford
                                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                                  : 'cursor-not-allowed bg-slate-800/80 text-slate-500 border border-white/10'
                          }`}
                        >
                          {isActiveNow ? (
                            <span>Equipped in Battle</span>
                          ) : isUnlocked ? (
                            <span>Equip Now</span>
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              <span>Unlock & Equip · {w.unlockCost.toLocaleString()}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPauseTab('actions');
                    onTogglePause();
                  }}
                  className="font-display flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <Play className="h-4 w-4 fill-slate-950" />
                  <span>Resume Battle</span>
                </button>
              </div>
            )}

            {pauseTab === 'upgrades' && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {UPGRADE_META.map((u) => {
                    const lvl = hud.upgrades[u.key];
                    const cost = getUpgradeCost(u.key, lvl);
                    const canAfford = hud.coins >= cost;
                    const Icon = u.icon;

                    return (
                      <div
                        key={u.key}
                        className="flex flex-col justify-between rounded-xl border border-white/15 bg-white/5 p-3.5"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Icon className={`h-4 w-4 ${u.accent}`} />
                              <span className="font-display text-sm font-extrabold text-white">
                                {u.title}
                              </span>
                            </div>
                            <span className="font-mono-num text-xs font-bold text-sky-300">
                              Lv {lvl}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-200">
                            {u.effectText(lvl)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => onBuyUpgrade(u.key)}
                          className={`mt-3 flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-extrabold transition-all ${
                            canAfford
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                              : 'cursor-not-allowed border border-white/10 bg-slate-800/80 text-slate-500'
                          }`}
                        >
                          <span>{u.nextDelta}</span>
                          <span className="font-mono-num flex items-center gap-1">
                            <Coins className="h-3.5 w-3.5" />
                            {cost.toLocaleString()}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPauseTab('actions');
                    onTogglePause();
                  }}
                  className="font-display flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <Play className="h-4 w-4 fill-slate-950" />
                  <span>Resume Battle</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Victory / Game Over Modal */}
      {!hud.webglError &&
        (hud.phase === 'victory' || hud.phase === 'gameover') && (
          <div
            className="pointer-events-auto m-auto flex w-full max-w-md flex-col items-center rounded-2xl border border-white/20 px-6 py-7 text-center shadow-2xl"
            style={{ backgroundColor: 'rgba(9, 20, 42, 0.92)' }}
          >
            <h2
              className={`font-display arcade-outline text-3xl sm:text-4xl font-black ${
                hud.phase === 'victory' ? 'text-amber-300' : 'text-rose-400'
              }`}
            >
              {hud.phase === 'victory'
                ? `Level ${hud.stage} Clear`
                : `Level ${hud.stage} Failed`}
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              {hud.phase === 'victory'
                ? `Level ${hud.stage + 1} unlocked (${nextDifficulty.toFixed(2)}x difficulty · +20% harder).`
                : 'Enemy forces overwhelmed your brigade.'}
            </p>

            <div className="mt-5 grid w-full grid-cols-4 gap-2 border-y border-white/10 py-4 text-center">
              <div>
                <div className="text-[11px] font-medium text-slate-400">
                  Peak Squad
                </div>
                <div className="font-mono-num mt-0.5 text-base sm:text-lg font-bold text-sky-300">
                  {hud.peakSquad}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-400">
                  Enemies
                </div>
                <div className="font-mono-num mt-0.5 text-base sm:text-lg font-bold text-white">
                  {hud.enemiesDefeated}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-400">
                  Coins
                </div>
                <div className="font-mono-num mt-0.5 text-base sm:text-lg font-bold text-yellow-300">
                  +{hud.runCoins}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-400">
                  Score
                </div>
                <div className="font-mono-num mt-0.5 text-base sm:text-lg font-bold text-amber-300">
                  {hud.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-6 flex w-full gap-3">
              <button
                type="button"
                onClick={onStart}
                className="font-display flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3.5 text-base font-extrabold text-slate-950 shadow-lg transition-transform hover:bg-sky-400 active:scale-95"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                <span>
                  {hud.phase === 'victory'
                    ? `Next: Level ${hud.stage + 1}`
                    : `Retry Level ${hud.stage}`}
                </span>
              </button>
              <button
                type="button"
                onClick={onGoToMenu}
                aria-label="Open menu and armory"
                className="flex items-center justify-center rounded-xl border border-white/20 bg-white/10 px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
              >
                <span>Menu</span>
              </button>
            </div>
          </div>
        )}

      {/* Bottom Slim HUD Strip (Unobstructed Center Viewport) */}
      <div className="flex justify-center">
        <div
          className="flex items-center gap-5 rounded-xl border border-white/15 px-4 py-2 text-xs sm:text-sm"
          style={{ backgroundColor: 'rgba(11, 22, 44, 0.84)' }}
        >
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-sky-300" />
            <span className="font-mono-num font-bold text-white">
              {hud.squadCount}
            </span>
            <span className="text-slate-300">Squad</span>
          </div>

          <span className="h-4 w-px bg-white/15" aria-hidden="true" />

          <div className="flex items-center gap-2">
            <Crosshair
              className="h-4 w-4"
              style={{ color: activeWeapon.glowColor }}
            />
            <span className="font-mono-num font-bold text-amber-300">
              Lv{hud.weaponLevel}
            </span>
            <span className="text-slate-200 whitespace-nowrap">
              {hud.weaponName}
            </span>
          </div>

          {hud.phase === 'playing' && (
            <>
              <span
                className="hidden sm:inline-block h-4 w-px bg-white/15"
                aria-hidden="true"
              />
              <span className="hidden sm:inline text-xs text-slate-300 whitespace-nowrap">
                {hud.settings.controlMode === 'drag'
                  ? 'Drag or A / D to steer'
                  : 'Move pointer or A / D to steer'}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
