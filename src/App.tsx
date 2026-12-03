import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { BridgeGameEngine } from './game/engine';
import { HudSnapshot, MAX_STAGES, ScreenPopup, WEAPONS } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  stage: 1,
  maxStages: MAX_STAGES,
  unlockedStage: 1,
  campaignCleared: false,
  difficultyMultiplier: 1.0,
  progress: 0,
  squadCount: 1,
  peakSquad: 1,
  weaponLevel: 1,
  weaponName: WEAPONS[0].name,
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

  const handleSelectStage = useCallback((stage: number) => {
    engineRef.current?.selectStage(stage);
  }, []);

  const handleGoToMenu = useCallback(() => {
    engineRef.current?.goToMenu();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartGame();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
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
        onSelectStage={handleSelectStage}
        onGoToMenu={handleGoToMenu}
        onRestart={handleRestart}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
      />
    </main>
  );
}
