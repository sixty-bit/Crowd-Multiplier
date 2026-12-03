import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { BridgeGameEngine } from './game/engine';
import {
  GameSettings,
  HudSnapshot,
  ScreenPopup,
  UpgradeKey,
  WEAPONS,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  stage: 1,
  difficultyMultiplier: 1.0,
  progress: 0,
  squadCount: 1,
  peakSquad: 1,
  weaponLevel: 1,
  weaponName: WEAPONS[0].name,
  equippedStartingWeapon: 1,
  unlockedWeapons: [1],
  coins: 0,
  runCoins: 0,
  upgrades: {
    startSquad: 0,
    firepower: 0,
    fireRate: 0,
    coinBonus: 0,
  },
  settings: {
    soundEnabled: true,
    volume: 0.75,
    sensitivity: 1.0,
    controlMode: 'drag',
    highQuality: true,
  },
  score: 0,
  bestScore: 0,
  enemiesDefeated: 0,
  barrelsBroken: 0,
  bossActive: false,
  bossHp: 0,
  bossMaxHp: 0,
  muted: false,
  webglError: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BridgeGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [popups, setPopups] = useState<ScreenPopup[]>([]);

  const handlePopup = useCallback((popup: ScreenPopup) => {
    setPopups((prev) => [...prev.slice(-6), popup]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((item) => item.id !== popup.id));
    }, 850);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new BridgeGameEngine(
      mount,
      (snapshot) => setHud(snapshot),
      handlePopup,
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handlePopup]);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame();
  }, []);

  const handleRestartLevel = useCallback(() => {
    engineRef.current?.restartCurrentLevel();
  }, []);

  const handleRestartFromLevel1 = useCallback(() => {
    engineRef.current?.restartFromLevel1();
  }, []);

  const handleGoToMenu = useCallback(() => {
    engineRef.current?.goToMenu();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleUnlockOrEquipWeapon = useCallback((level: number) => {
    engineRef.current?.unlockOrEquipWeapon(level);
  }, []);

  const handleBuyUpgrade = useCallback((key: UpgradeKey) => {
    engineRef.current?.buyUpgrade(key);
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    engineRef.current?.updateSettings(patch);
  }, []);

  const handleResetProgress = useCallback(() => {
    engineRef.current?.resetProgress();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-gradient-to-b from-sky-400 via-sky-500 to-sky-700">
      {/* Isolated WebGL mount container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      />

      {/* Semantic HUD Overlay */}
      <GameHUD
        hud={hud}
        popups={popups}
        onStart={handleStart}
        onRestartLevel={handleRestartLevel}
        onRestartFromLevel1={handleRestartFromLevel1}
        onGoToMenu={handleGoToMenu}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onUnlockOrEquipWeapon={handleUnlockOrEquipWeapon}
        onBuyUpgrade={handleBuyUpgrade}
        onUpdateSettings={handleUpdateSettings}
        onResetProgress={handleResetProgress}
      />
    </main>
  );
}
