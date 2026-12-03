import React from 'react';
import {
  Check,
  Crosshair,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  HudSnapshot,
  LEVELS,
  MAX_STAGES,
  ScreenPopup,
  WEAPONS,
} from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  popups: ScreenPopup[];
  onStart: () => void;
  onSelectStage: (stage: number) => void;
  onGoToMenu: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  popups,
  onStart,
  onSelectStage,
  onGoToMenu,
  onRestart,
  onTogglePause,
  onToggleMute,
}) => {
  const activeWeapon = WEAPONS[Math.min(hud.weaponLevel - 1, WEAPONS.length - 1)];
  const currentLevelInfo = LEVELS[Math.min(hud.stage - 1, LEVELS.length - 1)];
  const isFinalStage = hud.stage >= MAX_STAGES;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top HUD Row */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Level & Score */}
        <div
          className="pointer-events-auto flex flex-col gap-0.5 rounded-xl border border-white/15 px-3.5 py-2"
          style={{ backgroundColor: 'rgba(11, 22, 44, 0.82)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
            <span>
              Level {hud.stage}/{hud.maxStages}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300">
              {currentLevelInfo.difficultyLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-white">
              Score {hud.score.toLocaleString()}
            </span>
          </div>
          <div className="font-mono-num text-[11px] text-slate-300">
            Best {hud.bestScore.toLocaleString()}
          </div>
        </div>

        {/* Top-Center: Progress Bar + Boss Skull */}
        <div className="flex flex-1 max-w-xs sm:max-w-sm flex-col items-center pt-1">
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
              aria-label="Boss stage target"
            >
              <Skull className="h-4 w-4 text-rose-600" strokeWidth={2.5} />
            </div>
          </div>

          {hud.bossActive && (
            <div
              className="mt-2 flex items-center gap-2 rounded-lg border border-orange-400/50 px-3 py-1"
              style={{ backgroundColor: 'rgba(124, 45, 18, 0.88)' }}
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
            style={{ backgroundColor: 'rgba(11, 22, 44, 0.82)' }}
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
              style={{ backgroundColor: 'rgba(11, 22, 44, 0.82)' }}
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
                  : p.tone === 'boss'
                    ? 'text-orange-400'
                    : 'text-rose-400'
            }`}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* Center Modals (Menu / Pause / Victory / Game Over / WebGL Error) */}
      {hud.webglError && (
        <div
          className="pointer-events-auto m-auto max-w-sm rounded-2xl border border-rose-400/40 p-6 text-center shadow-2xl"
          style={{ backgroundColor: 'rgba(10, 18, 36, 0.94)' }}
        >
          <h2 className="font-display text-2xl font-extrabold text-white">Graphics Notice</h2>
          <p className="mt-2 text-sm text-slate-300">{hud.webglError}</p>
        </div>
      )}

      {!hud.webglError && hud.phase === 'menu' && (
        <div
          className="pointer-events-auto m-auto flex w-full max-w-lg flex-col items-center rounded-2xl border border-white/20 px-5 py-6 sm:px-7 sm:py-7 text-center shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 20, 42, 0.9)' }}
        >
          <h1 className="font-display arcade-outline text-4xl sm:text-5xl font-black tracking-tight text-white">
            Bridge Brigade
          </h1>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-sky-100/90">
            Grow your squad through multiplier gates, upgrade weapons, and clear all 5 escalating bridge levels (+20% harder each level).
          </p>

          {/* 5-Level Selector Grid */}
          <div className="mt-5 grid w-full grid-cols-5 gap-2">
            {LEVELS.map((lvl) => {
              const unlocked = lvl.stage <= hud.unlockedStage;
              const completed =
                lvl.stage < hud.unlockedStage ||
                (lvl.stage === MAX_STAGES && hud.campaignCleared);
              const isSelected = lvl.stage === hud.stage;

              return (
                <button
                  key={lvl.stage}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => onSelectStage(lvl.stage)}
                  className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-2.5 transition-all ${
                    !unlocked
                      ? 'cursor-not-allowed border-white/10 bg-slate-900/60 text-slate-500'
                      : isSelected
                        ? 'border-sky-400 bg-sky-500/20 text-white shadow-md'
                        : 'border-white/20 bg-white/5 text-slate-200 hover:border-sky-300/60 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span className="font-display text-base font-extrabold">
                      {lvl.stage}
                    </span>
                    {!unlocked ? (
                      <Lock className="h-3 w-3 text-slate-500" />
                    ) : completed ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : null}
                  </div>
                  <span className="font-mono-num mt-0.5 text-[11px] font-semibold text-amber-300/90">
                    {lvl.difficultyLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center gap-4 text-xs font-medium text-sky-200/90">
            <span>Drag or A / D to steer</span>
            <span aria-hidden="true">·</span>
            <span>Auto-fire active</span>
          </div>

          <button
            type="button"
            onClick={onStart}
            className="font-display mt-5 flex w-full max-w-[240px] items-center justify-center gap-2.5 rounded-xl bg-sky-500 px-6 py-3.5 text-lg font-extrabold text-slate-950 shadow-lg transition-transform hover:bg-sky-400 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
          >
            <Play className="h-5 w-5 fill-slate-950" />
            <span>Play Level {hud.stage}</span>
          </button>
        </div>
      )}

      {!hud.webglError && hud.phase === 'paused' && (
        <div
          className="pointer-events-auto m-auto flex w-full max-w-sm flex-col items-center rounded-2xl border border-white/20 px-6 py-6 text-center shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 20, 42, 0.92)' }}
        >
          <h2 className="font-display text-3xl font-extrabold text-white">Paused</h2>
          <p className="mt-1 text-xs text-slate-300">
            Level {hud.stage} · {currentLevelInfo.title} ({currentLevelInfo.difficultyLabel})
          </p>
          <div className="mt-5 flex w-full flex-col gap-3">
            <button
              type="button"
              onClick={onTogglePause}
              className="font-display flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-base font-extrabold text-slate-950 transition-transform hover:bg-sky-400 active:scale-95"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              <span>Resume</span>
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/15"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart Level 1</span>
            </button>
            <button
              type="button"
              onClick={onGoToMenu}
              className="flex w-full items-center justify-center rounded-xl border border-white/15 px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <span>Level Select</span>
            </button>
          </div>
        </div>
      )}

      {!hud.webglError && (hud.phase === 'victory' || hud.phase === 'gameover') && (
        <div
          className="pointer-events-auto m-auto flex w-full max-w-md flex-col items-center rounded-2xl border border-white/20 px-6 py-7 text-center shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 20, 42, 0.92)' }}
        >
          {hud.phase === 'victory' && isFinalStage && (
            <Trophy className="mb-2 h-10 w-10 text-amber-300" />
          )}
          <h2
            className={`font-display arcade-outline text-3xl sm:text-4xl font-black ${
              hud.phase === 'victory' ? 'text-amber-300' : 'text-rose-400'
            }`}
          >
            {hud.phase === 'victory'
              ? isFinalStage
                ? 'Campaign Complete'
                : `Level ${hud.stage} Clear`
              : `Level ${hud.stage} Failed`}
          </h2>
          <p className="mt-1.5 text-sm text-slate-300">
            {hud.phase === 'victory'
              ? isFinalStage
                ? 'You conquered all 5 levels and defeated the final bridge titan.'
                : `Level ${hud.stage + 1} unlocked (+20% difficulty · ${LEVELS[hud.stage]?.difficultyLabel}).`
              : 'Enemy forces overwhelmed your brigade.'}
          </p>

          <div className="mt-5 grid w-full grid-cols-3 gap-3 border-y border-white/10 py-4 text-center">
            <div>
              <div className="text-[11px] font-medium text-slate-400">Peak Squad</div>
              <div className="font-mono-num mt-0.5 text-lg font-bold text-sky-300">
                {hud.peakSquad}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-400">Enemies</div>
              <div className="font-mono-num mt-0.5 text-lg font-bold text-white">
                {hud.enemiesDefeated}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-400">Score</div>
              <div className="font-mono-num mt-0.5 text-lg font-bold text-amber-300">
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
                  ? isFinalStage
                    ? 'Play Again'
                    : `Next: Level ${hud.stage + 1}`
                  : `Retry Level ${hud.stage}`}
              </span>
            </button>
            <button
              type="button"
              onClick={onGoToMenu}
              aria-label="Back to level select"
              className="flex items-center justify-center rounded-xl border border-white/20 bg-white/10 px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
            >
              <span>Levels</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Slim HUD Strip (Unobstructed Center Viewport) */}
      <div className="flex justify-center">
        <div
          className="flex items-center gap-5 rounded-xl border border-white/15 px-4 py-2 text-xs sm:text-sm"
          style={{ backgroundColor: 'rgba(11, 22, 44, 0.82)' }}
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
            <Crosshair className="h-4 w-4" style={{ color: activeWeapon.glowColor }} />
            <span className="font-mono-num font-bold text-amber-300">
              Lv{hud.weaponLevel}
            </span>
            <span className="text-slate-200 whitespace-nowrap">{hud.weaponName}</span>
          </div>

          {hud.phase === 'playing' && (
            <>
              <span className="hidden sm:inline-block h-4 w-px bg-white/15" aria-hidden="true" />
              <span className="hidden sm:inline text-xs text-slate-300 whitespace-nowrap">
                Drag or A / D to steer
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
