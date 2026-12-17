import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  ChevronRight,
  Crosshair,
  Music2,
  Play,
  RotateCcw,
  ShieldAlert,
  Target,
  Trophy,
  Wrench,
} from 'lucide-react';
import type { TankGameEngine } from './game/engine';
import runtimeUrl from './game/runtime.ts?worker&url';
import { Campaign, type CampaignPanel } from './components/Campaign';
import { readSettings, writeSettings } from './game/settings';
import type { Settings } from './game/settings';
import { MISSIONS } from './game/missions';
import { MISSION_STORIES } from './game/narrative';
import {
  ACHIEVEMENTS,
  applyMissionOutcome,
  canAffordAnyUpgrade,
  evaluateNewAchievements,
  getRankInfo,
  loadProgress,
  saveProgress,
  UPGRADE_CATALOG,
} from './game/progression';
import type {
  CampaignProgress,
  DifficultyTier,
  HudSnapshot,
  LiveryChoice,
  MissionLoadout,
  ShellType,
  UpgradeKey,
} from './game/types';
import { Hud } from './components/Hud';
import { FieldTraining } from './components/FieldTraining';
import { TouchControls } from './components/TouchControls';
import { enterLandscape, leaveLandscape, isTouchPlay } from './game/viewport';
import { needsTraining } from './game/fieldTraining';
import {
  generateBoard,
  openFieldOperations,
  readLedger,
  recordDispatch,
  saveLedger,
  STORY_OPERATIONS,
} from './game/operations';
import { useSoundtrack } from './game/soundtrack';
import type { MissionConfig } from './game/types';

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<TankGameEngine | null>(null);
  const generatedMission = useRef<MissionConfig | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<number>(1);
  const [difficultyTier, setDifficultyTier] =
    useState<DifficultyTier>('standard');
  const [progress, setProgress] = useState<CampaignProgress>(() =>
    loadProgress()
  );
  const [pendingPanel, setPendingPanel] = useState<CampaignPanel>(null);
  const [debriefUnlockedIds, setDebriefUnlockedIds] = useState<string[]>([]);
  const [settings, setSettings] = useState(readSettings);
  const [commandView, setCommandView] = useState<'campaign' | 'operations'>(
    'campaign'
  );
  const [ledger, setLedger] = useState(readLedger);
  const [dispatchSelection, setDispatchSelection] = useState(0);
  const [loading, setLoading] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const alive = useRef(true);
  const savedOutcomeRef = useRef<string | null>(null);
  const progressRef = useRef<CampaignProgress>(progress);
  const tierRef = useRef<DifficultyTier>(difficultyTier);
  const ledgerRef = useRef(ledger);
  const fieldUnlocked = openFieldOperations(progress.completed);
  useSoundtrack(
    settings,
    hud?.phase ?? 'title',
    !!hud &&
      (hud.trainingStep !== null ||
        hud.objective.state === 'regroup' ||
        hud.objective.contacts === 0)
  );

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    tierRef.current = difficultyTier;
  }, [difficultyTier]);

  const buildLoadout = useCallback(
    (p = progressRef.current, tier = tierRef.current): MissionLoadout => ({
      upgrades: { ...p.upgrades },
      livery: p.livery,
      difficultyTier: tier,
      unlockedAchievements: [...p.achievements],
      lifetimeStats: { ...p.stats },
    }),
    []
  );

  const handleHud = useCallback((snap: HudSnapshot) => {
    setHud(snap);
    setSettings((current) => {
      if (current.muted === snap.muted) return current;
      const next = { ...current, muted: snap.muted };
      writeSettings(next);
      return next;
    });
    if ((snap.phase === 'victory' || snap.phase === 'defeat') && snap.stats) {
      const victory = snap.phase === 'victory';
      const sig = `${snap.phase}_${snap.stats.missionId}_${snap.stats.score}_${snap.stats.elapsedSec}_${snap.stats.shotsFired}`;
      if (savedOutcomeRef.current !== sig) {
        savedOutcomeRef.current = sig;
        const { next, unlocked } = applyMissionOutcome(
          progressRef.current,
          snap.stats,
          victory
        );
        progressRef.current = next;
        setProgress(next);
        saveProgress(next);
        if (snap.stats.generated && generatedMission.current?.operation) {
          const nextLedger = recordDispatch(
            ledgerRef.current,
            snap.stats,
            victory,
            generatedMission.current.operation.kind
          );
          ledgerRef.current = nextLedger;
          setLedger(nextLedger);
          saveLedger(nextLedger);
        }
        const combinedIds = Array.from(
          new Set([...snap.stats.newAchievements, ...unlocked.map((a) => a.id)])
        );
        setDebriefUnlockedIds(combinedIds);
        engineRef.current?.setLoadout({
          upgrades: { ...next.upgrades },
          livery: next.livery,
          difficultyTier: tierRef.current,
          unlockedAchievements: [...next.achievements],
          lifetimeStats: { ...next.stats },
        });
      }
    }
  }, []);

  useEffect(() => {
    saveLedger(ledgerRef.current);
    alive.current = true;
    return () => {
      alive.current = false;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const activeMission =
    generatedMission.current ??
    STORY_OPERATIONS.find(
      (m) => m.id === (hud?.missionId ?? selectedMissionId)
    ) ??
    STORY_OPERATIONS[0];
  const updateSettings = (value: Settings) => {
    setSettings(value);
    writeSettings(value);
  };

  const handleBuyUpgrade = (key: UpgradeKey) => {
    const spec = UPGRADE_CATALOG.find((u) => u.key === key);
    if (!spec) return;
    setProgress((prev) => {
      const lvl = prev.upgrades[key];
      if (lvl >= 3) return prev;
      const cost = spec.costs[lvl];
      if (prev.bonds < cost) return prev;
      const updated: CampaignProgress = {
        ...prev,
        bonds: prev.bonds - cost,
        upgrades: { ...prev.upgrades, [key]: lvl + 1 },
      };
      const newly = evaluateNewAchievements(updated);
      const bonus = newly.reduce((s, a) => s + a.rewardBonds, 0);
      const finalProgress: CampaignProgress = {
        ...updated,
        bonds: updated.bonds + bonus,
        achievements: [...updated.achievements, ...newly.map((a) => a.id)],
      };
      progressRef.current = finalProgress;
      saveProgress(finalProgress);
      return finalProgress;
    });
  };

  const handleSelectLivery = (livery: LiveryChoice) => {
    setProgress((prev) => {
      const next = { ...prev, livery };
      progressRef.current = next;
      saveProgress(next);
      return next;
    });
  };

  const returnToCampaign = (openPanel: CampaignPanel = null) => {
    leaveLandscape();
    engineRef.current?.dispose();
    engineRef.current = null;
    setHud(null);
    generatedMission.current = null;
    if (openPanel) setPendingPanel(openPanel);
  };

  const handleDeploy = async (
    forceTraining = false,
    mission?: MissionConfig
  ) => {
    if (busy.current || !containerRef.current) return;
    if (mission && !openFieldOperations(progressRef.current.completed)) return;
    busy.current = true;
    generatedMission.current = mission ?? null;
    void enterLandscape();
    setError('');
    setDebriefUnlockedIds([]);
    setLoading('Connecting to the field renderer...');
    savedOutcomeRef.current = null;
    try {
      if (import.meta.env.DEV) await import('./game/runtime');
      else await import(/* @vite-ignore */ runtimeUrl);
      if (!alive.current || !containerRef.current) return;
      setLoading('Preparing terrain and armored units...');
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 0))
      );
      if (!alive.current || !containerRef.current) return;
      const engine = new window.IronfrontRuntime(
        containerRef.current,
        handleHud,
        minimapRef,
        settings,
        buildLoadout()
      );
      engineRef.current = engine;
      if (!mission && (forceTraining || needsTraining()))
        engine.enableTraining();
      await engine.startMission(mission ?? selectedMissionId, setLoading);
    } catch (e) {
      console.error('Unable to deploy:', e);
      engineRef.current?.dispose();
      engineRef.current = null;
      setHud(null);
      generatedMission.current = null;
      leaveLandscape();
      setError(
        'The 3D battlefield needs WebGL 2. Enable graphics acceleration in your browser, then try deploying again.'
      );
    } finally {
      if (alive.current) setLoading('');
      busy.current = false;
    }
  };

  const handleSelectShell = (s: ShellType) =>
    engineRef.current?.setShellType(s);

  const canvasFilterClass =
    hud?.phase === 'playing' && hud.thermal === 'white'
      ? 'thermal-canvas'
      : hud?.phase === 'playing' && hud.thermal === 'green'
        ? 'thermal-green-canvas'
        : '';

  const cursorClass =
    hud?.phase === 'playing' ? 'cursor-none' : 'cursor-default';

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const rankInfo = getRankInfo(progress.xp);
  const upgradeReady = canAffordAnyUpgrade(progress);
  const debriefStory = hud?.stats ? MISSION_STORIES[hud.stats.missionId] : null;
  const debriefMedals = debriefUnlockedIds
    .map((id) => ACHIEVEMENTS.find((a) => a.id === id))
    .filter((a): a is (typeof ACHIEVEMENTS)[number] => Boolean(a));

  return (
    <div
      className="game-shell relative overflow-hidden bg-[#0a0c0e]"
      data-combat={Boolean(hud && hud.phase !== 'title')}
    >
      {/* Full-Viewport 3D WebGL Battlefield */}
      <div
        ref={containerRef}
        className={`absolute inset-0 h-full w-full ${canvasFilterClass} ${cursorClass}`}
      />

      {/* ACTIVE GAMEPLAY HUD */}
      {hud?.phase === 'playing' && (
        <Hud
          hud={hud}
          objectiveSummary={activeMission.objectiveSummary}
          minimapRef={minimapRef}
          onSelectShell={handleSelectShell}
          onToggleScope={() => engineRef.current?.toggleScope()}
          onCycleThermal={() => engineRef.current?.cycleThermal()}
          onDeploySmoke={() => engineRef.current?.deploySmoke()}
          onRepair={() => engineRef.current?.triggerRepair()}
          onBoost={() => engineRef.current?.triggerBoost()}
          onCallArtillery={() => engineRef.current?.callArtillery()}
          onActiveReload={() => engineRef.current?.attemptActiveReload()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onAdvance={() => engineRef.current?.advanceOperation()}
        />
      )}

      {hud?.phase === 'playing' && hud.trainingStep !== null && (
        <FieldTraining
          step={hud.trainingStep}
          touch={isTouchPlay()}
          onEnd={(skip) => engineRef.current?.finishTraining(skip)}
        />
      )}
      {hud?.phase === 'playing' && isTouchPlay() && (
        <TouchControls
          hud={hud}
          drive={(f, t) => engineRef.current?.setDriveAxes(f, t)}
          fire={() => engineRef.current?.touchFire()}
          smoke={() => engineRef.current?.deploySmoke()}
          artillery={() => engineRef.current?.callArtillery()}
          optic={() => engineRef.current?.toggleScope()}
          repair={() => engineRef.current?.triggerRepair()}
          boost={() => engineRef.current?.triggerBoost()}
          thermal={() => engineRef.current?.cycleThermal()}
          ammo={() =>
            engineRef.current?.setShellType(
              hud.shellType === 'he' ? 'apfsds' : 'he'
            )
          }
          secondary={(held) => engineRef.current?.touchDrive('Space', held)}
        />
      )}
      {(!hud || hud.phase === 'title') && (
        <Campaign
          missionId={selectedMissionId}
          onSelect={setSelectedMissionId}
          onDeploy={() => void handleDeploy()}
          onTrain={() => void handleDeploy(true)}
          commandView={commandView}
          onCommandView={setCommandView}
          ops={{
            board: generateBoard(ledger),
            selection: dispatchSelection,
            onSelect: setDispatchSelection,
            ledger,
            unlocked: fieldUnlocked,
            chapters: MISSIONS.filter((m) => progress.completed[m.id]).length,
            loading,
            onDeploy: (m) => void handleDeploy(false, m),
            onReroll: () => {
              const next = {
                ...ledgerRef.current,
                revision: ledgerRef.current.revision + 1,
              };
              ledgerRef.current = next;
              setLedger(next);
              saveLedger(next);
              setDispatchSelection(0);
            },
            onCampaign: () => {
              setCommandView('campaign');
              const next = MISSIONS.find((m) => !progress.completed[m.id]);
              if (next) setSelectedMissionId(next.id);
            },
          }}
          progress={progress}
          difficultyTier={difficultyTier}
          onDifficultyTier={setDifficultyTier}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectLivery={handleSelectLivery}
          initialPanel={pendingPanel}
          onClearInitialPanel={() => setPendingPanel(null)}
          settings={settings}
          onSettings={updateSettings}
          loading={loading}
          error={error}
          onDismissError={() => setError('')}
        />
      )}

      {/* PAUSE MENU */}
      {hud?.phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-xs">
          <div className="animate-fade-up w-full max-w-sm border border-white/20 bg-[#0d1114]/94 p-6 shadow-2xl">
            <div className="font-mono-tech text-[10px] tracking-[0.25em] text-amber-300">
              {hud.missionCode} · {hud.missionName}
            </div>
            <h2 className="font-display mt-1 text-3xl font-bold tracking-[0.14em] text-white">
              PAUSED
            </h2>

            <div className="mt-3 flex items-center gap-2 border-l-2 border-amber-400/70 bg-white/5 px-2.5 py-1.5 font-mono-tech text-[10px] text-white/80">
              {hud.contractDone ? (
                <Check className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Target className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              )}
              <span>
                {hud.objective.title}: {hud.objective.instruction}
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="flex w-full items-center justify-center gap-2 bg-amber-400 py-2.5 font-display text-lg font-bold tracking-[0.16em] text-black transition hover:bg-amber-300 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" /> RESUME
              </button>
              <button
                type="button"
                onClick={() => {
                  savedOutcomeRef.current = null;
                  setDebriefUnlockedIds([]);
                  engineRef.current?.setLoadout(buildLoadout());
                  engineRef.current?.restartMission();
                }}
                className="flex w-full items-center justify-center gap-2 border border-white/25 bg-white/5 py-2.5 font-display text-base font-bold tracking-[0.14em] text-white transition hover:border-white/50 hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" /> RESTART MISSION
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!generatedMission.current)
                    setSelectedMissionId(hud.missionId);
                  returnToCampaign(null);
                }}
                className="flex w-full items-center justify-center gap-2 border border-white/15 py-2.5 font-display text-base font-semibold tracking-[0.14em] text-white/75 transition hover:border-white/40 hover:text-white cursor-pointer"
              >
                <Crosshair className="h-4 w-4" /> MISSION SELECT
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-white/10 pt-4 font-mono-tech text-[10px] text-white/65">
              <span>
                <strong className="text-white">WASD</strong> Hull Drive
              </span>
              <span>
                <strong className="text-white">LMB / E</strong> Fire / Reload
              </span>
              <span>
                <strong className="text-white">C</strong> Turbine Surge
              </span>
              <span>
                <strong className="text-white">RMB / V</strong> Scope 3x/8x
              </span>
              <span>
                <strong className="text-white">1 / 2</strong> Sabot / HE
              </span>
              <span>
                <strong className="text-white">SPACE</strong> .50 Cal MG
              </span>
              <span>
                <strong className="text-white">T</strong> FLIR Thermal
              </span>
              <span>
                <strong className="text-white">G / R</strong> Smoke / Repair
              </span>
            </div>
            <button
              className="pause-score"
              type="button"
              aria-pressed={settings.music}
              onClick={() =>
                updateSettings({ ...settings, music: !settings.music })
              }
            >
              <Music2 size={13} />
              Music {settings.music ? 'on' : 'off'}
            </button>
          </div>
        </div>
      )}

      {/* MISSION VICTORY DEBRIEF */}
      {hud?.phase === 'victory' && hud.stats && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/62 p-4 backdrop-blur-[3px]">
          <div className="animate-fade-up max-h-[92vh] w-full max-w-lg overflow-y-auto border border-amber-400/45 bg-[#111513]/95 p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono-tech flex items-center gap-1.5 text-[10px] tracking-[0.24em] text-emerald-300">
                  <Trophy className="h-3.5 w-3.5" />
                  {hud.stats.generated
                    ? 'FIELD OPERATION COMPLETE'
                    : hud.stats.missionId === MISSIONS.length && fieldUnlocked
                      ? 'CAMPAIGN COMPLETE'
                      : 'SECTOR CLEARED · INTEL RECOVERED'}
                </div>
                <h2 className="font-display mt-0.5 text-4xl font-bold tracking-[0.08em] text-white">
                  {hud.stats.missionName}
                </h2>
              </div>
              <div className="flex h-14 w-14 flex-col items-center justify-center border border-amber-400 bg-amber-400/15">
                <span className="font-mono-tech text-[9px] tracking-widest text-amber-200/80">
                  RANK
                </span>
                <span className="font-display text-3xl font-bold leading-none text-amber-300">
                  {hud.stats.rank}
                </span>
              </div>
            </div>

            {debriefStory && (
              <div className="mt-3 border-l-2 border-amber-400/75 bg-black/35 px-3 py-2 text-xs italic text-white/85">
                “{debriefStory.victoryLine.text}”
                <span className="font-mono-tech mt-1 block not-italic text-[9px] tracking-widest text-amber-300">
                  — {debriefStory.victoryLine.speaker.toUpperCase()} [
                  {debriefStory.victoryLine.role}]
                </span>
              </div>
            )}

            {/* Commander Rank XP & War Bonds Payout */}
            <div className="mt-4 border border-amber-400/30 bg-amber-400/8 p-3">
              <div className="flex items-baseline justify-between font-mono-tech text-xs">
                <span className="text-white">
                  <strong className="text-amber-300">
                    {rankInfo.current.abbr}
                  </strong>{' '}
                  {rankInfo.current.title}{' '}
                  <span className="text-emerald-300">
                    +{hud.stats.xpEarned} XP
                  </span>
                </span>
                <span className="font-bold text-amber-300">
                  +{hud.stats.bondsEarned} WB
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-yellow-200 transition-all duration-500"
                  style={{ width: `${Math.round(rankInfo.pct * 100)}%` }}
                />
              </div>
              <div className="font-mono-tech mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[9px] text-white/65">
                <span>BASE +{hud.stats.baseBonds}</span>
                {hud.stats.streakBonds > 0 && (
                  <span className="text-amber-200">
                    STREAK +{hud.stats.streakBonds}
                  </span>
                )}
                {hud.stats.salvageBonds > 0 && (
                  <span className="text-emerald-200">
                    SALVAGE +{hud.stats.salvageBonds}
                  </span>
                )}
                {hud.stats.contractBonus > 0 && (
                  <span className="text-emerald-300">
                    CONTRACT +{hud.stats.contractBonus}
                  </span>
                )}
                {hud.stats.medalBonus > 0 && (
                  <span className="text-yellow-200">
                    MEDALS +{hud.stats.medalBonus}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 font-mono-tech text-xs">
              <div className="border border-white/10 bg-white/5 px-2.5 py-2">
                <div className="text-[8px] tracking-widest text-white/50">
                  TIME / HULL
                </div>
                <div className="mt-0.5 font-bold text-white">
                  {formatDuration(hud.stats.elapsedSec)} ·{' '}
                  <span className="text-emerald-300">
                    {hud.stats.hpRemainingPct}%
                  </span>
                </div>
              </div>
              <div className="border border-white/10 bg-white/5 px-2.5 py-2">
                <div className="text-[8px] tracking-widest text-white/50">
                  ACCURACY
                </div>
                <div className="mt-0.5 font-bold text-white">
                  {hud.stats.shotsFired > 0
                    ? Math.round(
                        (hud.stats.shotsHit / hud.stats.shotsFired) * 100
                      )
                    : 100}
                  % · ×{Math.max(1, hud.stats.maxStreak)}
                </div>
              </div>
              <div className="border border-white/10 bg-white/5 px-2.5 py-2">
                <div className="text-[8px] tracking-widest text-white/50">
                  HIGHLIGHTS
                </div>
                <div className="mt-0.5 text-[10px] font-semibold text-amber-200">
                  {hud.stats.flankHits} FLK · {hud.stats.ammoRacks} RCK ·{' '}
                  {hud.stats.perfectReloads} HOT
                </div>
              </div>
            </div>

            {/* Tactical Contract & S-Rank Near-Miss Coaching Hints */}
            <div className="mt-2.5 flex items-center justify-between border border-white/10 bg-black/30 px-3 py-1.5 font-mono-tech text-[10px]">
              <span className="flex items-center gap-1.5 text-white/80">
                <Target className="h-3.5 w-3.5 text-amber-300" />
                Contract: {hud.stats.contractTitle}
              </span>
              <span
                className={
                  hud.stats.contractComplete
                    ? 'font-bold text-emerald-300'
                    : 'text-white/45'
                }
              >
                {hud.stats.contractComplete ? 'COMPLETE' : 'MISSED'}
              </span>
            </div>

            {hud.stats.sRankHints.length > 0 && (
              <div className="mt-1.5 font-mono-tech text-[10px] text-amber-200/80">
                Next rank target: {hud.stats.sRankHints.join(' · ')}
              </div>
            )}

            {/* Newly Unlocked Service Medals */}
            {debriefMedals.length > 0 && (
              <div className="mt-3 flex flex-col gap-1">
                <div className="font-mono-tech text-[9px] tracking-[0.2em] text-amber-300 uppercase">
                  Medals earned this sortie
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {debriefMedals.map((m) => (
                    <span
                      key={m.id}
                      className="inline-flex items-center gap-1 border border-amber-400/60 bg-amber-400/15 px-2 py-0.5 font-mono-tech text-[10px] text-amber-100"
                    >
                      <Award className="h-3 w-3 text-amber-300" />
                      {m.title} (+{m.rewardBonds})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2">
              {!hud.stats.generated && hud.stats.missionId < MISSIONS.length ? (
                <button
                  type="button"
                  onClick={() => {
                    const nextId = hud.stats!.missionId + 1;
                    setSelectedMissionId(nextId);
                    savedOutcomeRef.current = null;
                    setDebriefUnlockedIds([]);
                    engineRef.current?.setLoadout(buildLoadout());
                    engineRef.current?.nextMission();
                  }}
                  className="flex w-full items-center justify-center gap-2 bg-amber-400 py-3 font-display text-lg font-bold tracking-[0.16em] text-black transition hover:bg-amber-300 cursor-pointer"
                >
                  <span>NEXT MISSION · M-0{hud.stats.missionId + 1}</span>
                  <ChevronRight className="h-5 w-5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (fieldUnlocked) {
                      setCommandView('operations');
                      setDispatchSelection(0);
                    } else {
                      const next = MISSIONS.find(
                        (m) => !progress.completed[m.id]
                      );
                      if (next) setSelectedMissionId(next.id);
                      setCommandView('campaign');
                    }
                    returnToCampaign();
                  }}
                  className="flex w-full items-center justify-center gap-2 bg-amber-400 py-3 font-display text-lg font-bold tracking-[0.16em] text-black transition hover:bg-amber-300 cursor-pointer"
                >
                  <Trophy className="h-4 w-4" />{' '}
                  {hud.stats.generated
                    ? 'NEXT DISPATCH'
                    : fieldUnlocked
                      ? 'CONTINUE TO FIELD OPERATIONS'
                      : 'FINISH THE CAMPAIGN'}
                </button>
              )}

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!hud.stats?.generated)
                      setSelectedMissionId(
                        Math.min(MISSIONS.length, hud.stats!.missionId + 1)
                      );
                    returnToCampaign('armory');
                  }}
                  className={`flex items-center justify-center gap-1 border py-2 font-display text-sm font-bold tracking-[0.12em] transition cursor-pointer ${
                    upgradeReady
                      ? 'border-amber-400 bg-amber-400/18 text-amber-200 hover:bg-amber-400/28'
                      : 'border-white/20 bg-white/5 text-white/85 hover:border-white/45'
                  }`}
                >
                  <Wrench className="h-3.5 w-3.5" />
                  ARMORY{upgradeReady ? ' •' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    savedOutcomeRef.current = null;
                    setDebriefUnlockedIds([]);
                    engineRef.current?.setLoadout(buildLoadout());
                    engineRef.current?.restartMission();
                  }}
                  className="border border-white/20 bg-white/5 py-2 font-display text-sm font-bold tracking-[0.14em] text-white/85 transition hover:border-white/45 hover:text-white cursor-pointer"
                >
                  REPLAY
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!hud.stats?.generated)
                      setSelectedMissionId(hud.stats!.missionId);
                    returnToCampaign(null);
                  }}
                  className="border border-white/20 bg-white/5 py-2 font-display text-sm font-bold tracking-[0.14em] text-white/85 transition hover:border-white/45 hover:text-white cursor-pointer"
                >
                  {hud.stats.generated ? 'DISPATCH BOARD' : 'MISSIONS'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MISSION DEFEAT OVERLAY */}
      {hud?.phase === 'defeat' && hud.stats && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[3px]">
          <div className="animate-fade-up w-full max-w-md border border-red-500/45 bg-[#140d0d]/95 p-7 shadow-2xl">
            <div className="font-mono-tech flex items-center gap-1.5 text-[11px] tracking-[0.24em] text-red-400">
              <ShieldAlert className="h-4 w-4" />
              {hud.stats.failureReason
                ? 'CHECKPOINT BREACHED'
                : 'VEHICLE DISABLED'}
            </div>
            <h2 className="font-display mt-1 text-4xl font-bold tracking-[0.12em] text-white">
              MISSION FAILED
            </h2>

            {hud.stats.failureReason ? (
              <p className="mt-3 border-l-2 border-red-500/75 bg-black/35 px-3 py-2 text-sm text-white/85">
                {hud.stats.failureReason}
              </p>
            ) : (
              debriefStory && (
                <div className="mt-3 border-l-2 border-red-500/75 bg-black/35 px-3 py-2 text-xs italic text-white/82">
                  “{debriefStory.defeatLine.text}”
                  <span className="font-mono-tech mt-1 block not-italic text-[9px] tracking-widest text-red-300">
                    — {debriefStory.defeatLine.speaker.toUpperCase()}
                  </span>
                </div>
              )
            )}

            <div className="mt-4 grid grid-cols-3 gap-2 font-mono-tech text-xs">
              <div className="border border-white/10 bg-white/5 px-3 py-2">
                <div className="text-[8px] tracking-widest text-white/50">
                  DOWN
                </div>
                <div className="mt-0.5 text-base font-bold text-white">
                  {hud.stats.killsArmor +
                    hud.stats.killsStructures +
                    (hud.stats.killsLight ?? 0)}
                </div>
              </div>
              <div className="border border-white/10 bg-white/5 px-3 py-2">
                <div className="text-[8px] tracking-widest text-white/50">
                  XP SALVAGE
                </div>
                <div className="mt-0.5 text-base font-bold text-emerald-300">
                  +{hud.stats.xpEarned}
                </div>
              </div>
              <div className="border border-white/10 bg-white/5 px-3 py-2">
                <div className="text-[8px] tracking-widest text-white/50">
                  WAR BONDS
                </div>
                <div className="mt-0.5 text-base font-bold text-amber-300">
                  +{hud.stats.bondsEarned}
                </div>
              </div>
            </div>

            <div className="mt-3 font-mono-tech text-[10px] text-white/60">
              {hud.stats.generated
                ? 'The field director adjusts the pace after a difficult sortie. Replay this route or choose a different dispatch.'
                : 'Tip: take the full regroup break to reload or repair before starting the next phase.'}
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  savedOutcomeRef.current = null;
                  setDebriefUnlockedIds([]);
                  engineRef.current?.setLoadout(buildLoadout());
                  engineRef.current?.restartMission();
                }}
                className="flex w-full items-center justify-center gap-2 bg-red-500 py-3 font-display text-lg font-bold tracking-[0.16em] text-white transition hover:bg-red-400 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" /> REDEPLOY
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!hud.stats?.generated)
                      setSelectedMissionId(hud.stats!.missionId);
                    returnToCampaign('armory');
                  }}
                  className={`flex items-center justify-center gap-1.5 border py-2.5 font-display text-sm font-bold tracking-[0.14em] transition cursor-pointer ${
                    upgradeReady
                      ? 'border-amber-400 bg-amber-400/18 text-amber-200 hover:bg-amber-400/28'
                      : 'border-white/20 text-white/80 hover:border-white/45'
                  }`}
                >
                  <Wrench className="h-3.5 w-3.5" /> ARMORY
                  {upgradeReady ? ' •' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!hud.stats?.generated)
                      setSelectedMissionId(hud.stats!.missionId);
                    returnToCampaign(null);
                  }}
                  className="border border-white/20 py-2.5 font-display text-sm font-bold tracking-[0.14em] text-white/80 transition hover:border-white/45 hover:text-white cursor-pointer"
                >
                  {hud.stats.generated ? 'DISPATCH BOARD' : 'MISSIONS'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
