import { type ComponentProps, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Award,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Crosshair,
  FileText,
  Flag,
  Lock,
  MapPin,
  Play,
  GraduationCap,
  Download,
  ChevronDown,
  Signal,
  Music2,
  RadioTower,
  Maximize,
  Minimize,
  Monitor,
  Settings2,
  Shield,
  Target,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { OfflineEdition } from './OfflineEdition';
import { OperationsDesk } from './OperationsDesk';
import { OPERATION_LABELS, STORY_OPERATIONS } from '../game/operations';
import { getMissionArt, MISSIONS } from '../game/missions';
import { CREW_ROSTER, MISSION_STORIES } from '../game/narrative';
import {
  ACHIEVEMENTS,
  canAffordAnyUpgrade,
  DIFFICULTY_TIERS,
  getRankInfo,
  LIVERIES,
  UPGRADE_CATALOG,
} from '../game/progression';
import type {
  CampaignProgress,
  DifficultyTier,
  LiveryChoice,
  MissionConfig,
  UpgradeKey,
} from '../game/types';
import type { Quality, Settings } from '../game/settings';

export type CampaignPanel =
  | 'armory'
  | 'medals'
  | 'intel'
  | 'manual'
  | 'briefing'
  | 'settings'
  | null;

export const sectorName = (m: MissionConfig) =>
  m.name
    .replace(/^OP\. /, '')
    .toLowerCase()
    .replace(/\b\w/g, (s) => s.toUpperCase());

const pad = (n: number) => String(n).padStart(2, '0');

const controls = [
  ['W A S D', 'Drive and steer hull'],
  ['Mouse', 'Aim 120mm cannon'],
  ['Left click', 'Fire cannon / snap active reload'],
  ['E / X', 'Snap active reload sweet spot'],
  ['C', 'Turbine Surge speed boost'],
  ['Right click / V', 'Toggle Gunner Sight (3× / 8×)'],
  ['Scroll', 'Change optical zoom'],
  ['1 / 2', 'Switch APFSDS Sabot / HE shells'],
  ['Space', 'Fire roof .50 cal HMG'],
  ['G', 'Launch smoke screen'],
  ['R', 'Field repair kit'],
  ['T', 'Cycle FLIR thermal optics'],
  ['Double-click', 'Capture mouse for free look'],
  ['Esc / P', 'Pause or resume'],
];

function Insignia() {
  return (
    <svg
      className="insignia"
      viewBox="0 0 40 40"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="m2 11 17-9 17 9-7 4-10-5-10 5zM2 17l7-4 10 6 10-6 7 4-17 10zM3 24l7-4 9 5 9-5 7 4-16 11z" />
    </svg>
  );
}

export function Threat({ level }: { level: number }) {
  return (
    <span className="threat-bars" aria-label={`Difficulty ${level} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i
          key={n}
          className={n <= level ? 'lit' : ''}
          style={{ height: `${4 + n * 1.5}px` }}
        />
      ))}
    </span>
  );
}

interface Props {
  missionId: number;
  onSelect: (id: number) => void;
  onDeploy: () => void;
  onTrain: () => void;
  commandView: 'campaign' | 'operations';
  onCommandView: (mode: 'campaign' | 'operations') => void;
  ops: ComponentProps<typeof OperationsDesk>;
  progress: CampaignProgress;
  difficultyTier: DifficultyTier;
  onDifficultyTier: (tier: DifficultyTier) => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onSelectLivery: (livery: LiveryChoice) => void;
  initialPanel?: CampaignPanel;
  onClearInitialPanel?: () => void;
  settings: Settings;
  onSettings: (value: Settings) => void;
  loading: string;
  error: string;
  onDismissError: () => void;
}

export function Campaign({
  missionId,
  onSelect,
  onDeploy,
  onTrain,
  commandView,
  onCommandView,
  ops,
  progress,
  difficultyTier,
  onDifficultyTier,
  onBuyUpgrade,
  onSelectLivery,
  initialPanel = null,
  onClearInitialPanel,
  settings,
  onSettings,
  loading,
  error,
  onDismissError,
}: Props) {
  const [panel, setPanel] = useState<CampaignPanel>(initialPanel);
  const [medalFilter, setMedalFilter] = useState<
    'all' | 'combat' | 'mastery' | 'campaign' | 'engineering'
  >('all');
  const [intelTab, setIntelTab] = useState<'logs' | 'crew'>('logs');
  const [installRequest, setInstallRequest] = useState(0);
  const [full, setFull] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (initialPanel) {
      setPanel(initialPanel);
      onClearInitialPanel?.();
    }
  }, [initialPanel, onClearInitialPanel]);

  const selected =
    STORY_OPERATIONS.find((m) => m.id === missionId) ?? STORY_OPERATIONS[0];
  const story = MISSION_STORIES[selected.id];
  const heroArt = getMissionArt(selected.id).hero;
  const completed = Object.keys(progress.completed).length;
  const tierLabel = DIFFICULTY_TIERS.find(
    (t) => t.id === difficultyTier
  )!.label;
  const rank = getRankInfo(progress.xp);
  const upgradeReady = canAffordAnyUpgrade(progress);
  const wideDialog =
    panel === 'armory' || panel === 'medals' || panel === 'intel';
  const modalOpen = !!(panel || error);

  useEffect(() => {
    const el = dialog.current;
    if (modalOpen) {
      if (!el?.open) el?.showModal();
    } else el?.close();
  }, [modalOpen]);

  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  const close = () => {
    setPanel(null);
    onDismissError();
  };
  const deploy = () => {
    close();
    onDeploy();
  };
  const cycle = (delta: number) =>
    onSelect(((missionId - 1 + delta + MISSIONS.length) % MISSIONS.length) + 1);

  const visibleMedals =
    medalFilter === 'all'
      ? ACHIEVEMENTS
      : ACHIEVEMENTS.filter((a) => a.category === medalFilter);

  return (
    <main className="campaign field-command">
      <div className="campaign-grain" aria-hidden="true" />
      <header className="command-header">
        <div className="brand-lockup" aria-label="Ironfront command">
          <Insignia />
          <div className="brand-words">
            <span>IRONFRONT</span>
            <small>ARMORED WARFARE</small>
          </div>
        </div>
        <span className="header-divider" />
        <nav className="command-nav" aria-label="Game menu">
          <button
            className={
              panel === null && commandView === 'campaign' ? 'nav-current' : ''
            }
            onClick={() => {
              setPanel(null);
              onCommandView('campaign');
            }}
          >
            <Crosshair size={14} />
            Campaign
          </button>
          <button
            className={
              panel === null && commandView === 'operations'
                ? 'nav-current'
                : ''
            }
            onClick={() => {
              setPanel(null);
              onCommandView('operations');
            }}
          >
            <RadioTower size={14} />
            Field Ops
          </button>
          <button
            className={panel === 'armory' ? 'nav-current' : ''}
            onClick={() => setPanel('armory')}
          >
            <Wrench size={14} />
            Armory
            {upgradeReady && (
              <span className="nav-pip" aria-label="Upgrade available" />
            )}
          </button>
          <button
            className={panel === 'medals' ? 'nav-current' : ''}
            onClick={() => setPanel('medals')}
          >
            <Award size={14} />
            Medals
            <em className="nav-count">
              {progress.achievements.length}/{ACHIEVEMENTS.length}
            </em>
          </button>
          <button
            className={panel === 'intel' ? 'nav-current' : ''}
            onClick={() => setPanel('intel')}
          >
            <FileText size={14} />
            Intel
          </button>
          <button
            className={panel === 'manual' ? 'nav-current' : ''}
            onClick={() => setPanel('manual')}
          >
            <BookOpen size={14} />
            Field guide
          </button>
        </nav>
        <div className="header-tools">
          <button
            className="commander-profile"
            title="Open commander armory"
            onClick={() => setPanel('armory')}
          >
            <span className="rank-insignia">
              <svg viewBox="0 0 26 28" aria-hidden="true">
                <path
                  d="m3 8 10-6 10 6v5l-10-6-10 6zm0 9 10-6 10 6v5l-10-6-10 6z"
                  fill="currentColor"
                />
              </svg>
            </span>
            <span>
              <small>COMMANDER</small>
              <b>{rank.current.title}</b>
            </span>
            <ChevronDown size={12} />
          </button>
          <span className="tool-divider" />
          <button
            className="icon-tool"
            aria-label={settings.muted ? 'Enable audio' : 'Mute audio'}
            title={settings.muted ? 'Enable audio' : 'Mute audio'}
            onClick={() => onSettings({ ...settings, muted: !settings.muted })}
          >
            {settings.muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            className="icon-tool fullscreen-tool"
            aria-label="Toggle fullscreen"
            title="Toggle fullscreen"
            onClick={() => {
              if (document.fullscreenElement)
                void document.exitFullscreen().catch(() => {});
              else
                void document.documentElement
                  .requestFullscreen?.()
                  .catch(() => {});
            }}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
          <button
            className="icon-tool"
            aria-label="Game settings"
            title="Game settings"
            onClick={() => setPanel('settings')}
          >
            <Settings2 />
          </button>
        </div>
      </header>

      {commandView === 'operations' ? (
        <OperationsDesk {...ops} />
      ) : (
        <>
          <section
            className="hero-region theater-stage"
            aria-label="Selected operation"
          >
            <div className="theater-backdrop" aria-hidden="true">
              <img
                key={selected.id}
                className="theater-image"
                src={heroArt}
                alt=""
                fetchPriority="high"
              />
            </div>
            <div className="hero-typography">
              <div className="hero-eyebrow">
                <span className="campaign-kicker">
                  <i />
                  STORY CAMPAIGN
                </span>
                <span className="kicker-slash">/</span>
                <span>CHAPTER {pad(selected.id)}</span>
              </div>
              <h1>IRONFRONT</h1>
              <div className="brand-subtitle">ARMORED WARFARE</div>
              <div key={selected.id} className="operation-intro">
                <div className="mission-heading">
                  <span className="op-code">OP {pad(selected.id)}</span>
                  <h2>{sectorName(selected)}</h2>
                </div>
                <p>
                  {selected.id === 1
                    ? 'Lead Sable-1 beneath the shattered viaduct. Break the armored blockade and reclaim the canyon.'
                    : story.shortPitch}
                </p>
              </div>
              <div className="hero-actions">
                <button
                  className="deploy-button"
                  onClick={deploy}
                  disabled={!!loading}
                >
                  <Play size={16} fill="currentColor" />
                  {loading ? 'Deploying' : 'Deploy mission'}
                  <ArrowRight size={17} />
                </button>
                <button
                  className="brief-button"
                  onClick={() => setPanel('briefing')}
                >
                  <FileText size={15} />
                  Mission briefing
                </button>
              </div>
              <div className="hero-training">
                <button
                  onClick={() => {
                    close();
                    onTrain();
                  }}
                >
                  <GraduationCap size={15} />
                  New commander? <b>Start field training</b>
                  <ChevronRight size={12} />
                </button>
              </div>
            </div>
            <div className="theater-caption">
              <span />
              <MapPin size={13} />
              {selected.location}
              <i>//</i>
              {selected.timeOfDay.split('·')[0].trim()} LOCAL
            </div>
            <div className="scene-index" aria-hidden="true">
              <b>{pad(selected.id)}</b>
              <span>/ {pad(MISSIONS.length)}</span>
            </div>
          </section>
          <section className="operations" aria-label="Campaign operations">
            <div className="operations-heading">
              <div>
                <span className="section-bracket" />
                <h2>Operation selection</h2>
                <span className="op-total">06</span>
              </div>
              <span className="heading-rule" />
              <span className="sector-count">
                {pad(completed)} / 06 <span>CLEARED</span>
              </span>
              <div className="cycle-buttons">
                <button
                  aria-label="Previous operation"
                  title="Previous operation"
                  onClick={() => cycle(-1)}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  aria-label="Next operation"
                  title="Next operation"
                  onClick={() => cycle(1)}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
            <div className="mission-strip six-col">
              {MISSIONS.map((m) => {
                const active = m.id === missionId,
                  rec = progress.completed[m.id];
                return (
                  <button
                    key={m.id}
                    className={`mission-tile ${active ? 'selected' : ''}`}
                    aria-pressed={active}
                    aria-label={`Mission ${m.id}: ${sectorName(m)}`}
                    onClick={() => onSelect(m.id)}
                  >
                    <img
                      src={getMissionArt(m.id).thumb}
                      alt=""
                      width="430"
                      height="230"
                    />
                    <span className="tile-fade" />
                    <span className="tile-number">
                      {pad(m.id)}
                      <i>/</i>OP
                    </span>
                    {active ? (
                      <span className="tile-state">
                        <span />
                        Selected
                      </span>
                    ) : rec ? (
                      <Check className="tile-completed" size={14} />
                    ) : null}
                    <span className="tile-text">
                      <strong>{sectorName(m)}</strong>
                      <span className="tile-meta">
                        <span className="terrain-dash" />
                        {
                          OPERATION_LABELS[
                            STORY_OPERATIONS[m.id - 1].operation!.kind
                          ]
                        }
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
      <OfflineEdition openRequest={installRequest} />
      <footer className="command-footer">
        <span className="terminal-label">
          <i className="online-lamp" />
          Command link active <em>/</em> <b>SABLE-1</b>
        </span>
        <span className="footer-controls">
          <button onClick={() => setPanel('briefing')}>
            <Signal size={13} />
            {tierLabel}
            <ChevronDown size={10} />
          </button>
          <i />
          <button onClick={() => setPanel('manual')}>
            <BookOpen size={13} />
            Controls
          </button>
          <i />
          <button onClick={() => setInstallRequest((n) => n + 1)}>
            <Download size={13} />
            Offline edition
          </button>
          <i />
          <span>BUILD 4.0</span>
        </span>
      </footer>

      <dialog
        ref={dialog}
        aria-label={
          error
            ? 'Deployment notice'
            : panel === 'armory'
              ? 'Tank armory'
              : panel === 'medals'
                ? 'Service medals'
                : panel === 'intel'
                  ? 'Crew and black-box intel'
                  : panel === 'manual'
                    ? 'Field manual'
                    : panel === 'briefing'
                      ? 'Mission briefing'
                      : 'Game settings'
        }
        className={`command-dialog ${wideDialog ? 'wide' : ''}`}
        onCancel={close}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div className="dialog-shell">
          <div className="dialog-bar">
            <span>
              <Insignia />
              IRONFRONT <i>/</i> {panel ? panel.toUpperCase() : 'COMMAND'}
            </span>
            <button onClick={close} aria-label="Close panel">
              <X size={18} />
            </button>
          </div>

          {error ? (
            <div className="dialog-body">
              <div className="eyebrow">Deployment interrupted</div>
              <h2>Renderer unavailable</h2>
              <p>{error}</p>
              <button className="deploy-button" onClick={close}>
                Return to campaign
              </button>
            </div>
          ) : panel === 'briefing' ? (
            <>
              <div
                className="briefing-art"
                style={{
                  backgroundImage: `url(${getMissionArt(selected.id).thumb})`,
                }}
              >
                <div className="eyebrow">{story.act}</div>
                <h2>{sectorName(selected)}</h2>
              </div>
              <div className="dialog-body">
                <div className="eyebrow">Operational dossier</div>
                <p>{story.dossierBrief}</p>
                <ol
                  className="campaign-sequence"
                  aria-label="Mission phase briefing"
                >
                  {selected.operation!.stages.map((stage, i) => (
                    <li key={stage.title}>
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <div>
                        <strong>{stage.title}</strong>
                        <small>{stage.instruction}</small>
                      </div>
                    </li>
                  ))}
                </ol>

                <blockquote className="intel-quote">
                  {story.intelQuote}
                  <cite>{story.intelSource}</cite>
                </blockquote>
                <dl className="briefing-list">
                  <div>
                    <dt>Location</dt>
                    <dd>{selected.location.toLowerCase()}</dd>
                  </div>
                  <div>
                    <dt>Theater</dt>
                    <dd>{story.environmentLabel}</dd>
                  </div>
                  <div>
                    <dt>Local time</dt>
                    <dd>{selected.timeOfDay.split('·')[0].trim()}</dd>
                  </div>
                  <div>
                    <dt>Par time (S-rank)</dt>
                    <dd>
                      {Math.floor(selected.parTimeSec / 60)}:
                      {pad(selected.parTimeSec % 60)}
                    </dd>
                  </div>
                </dl>
                <div className="contract-box">
                  <Target size={16} />
                  <div>
                    <strong>Bonus contract · {selected.contract.title}</strong>
                    <span>{selected.contract.description}</span>
                  </div>
                  <em>+{selected.contract.rewardBonds} WB</em>
                </div>
                <div className="setting-section" style={{ paddingTop: 10 }}>
                  <div className="eyebrow">Challenge tier</div>
                  <div className="quality-options">
                    {DIFFICULTY_TIERS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={difficultyTier === t.id}
                        className={difficultyTier === t.id ? 'active' : ''}
                        onClick={() => onDifficultyTier(t.id)}
                      >
                        {t.label} ({t.rewardTag})
                      </button>
                    ))}
                  </div>
                </div>
                <div className="objective-line">
                  <Crosshair size={16} />
                  {
                    selected.enemies.filter((e) =>
                      ['ifv', 'mbt', 'heavy'].includes(e.kind)
                    ).length
                  }{' '}
                  armored contacts <span>/</span>{' '}
                  {
                    selected.enemies.filter(
                      (e) => !['ifv', 'mbt', 'heavy'].includes(e.kind)
                    ).length
                  }{' '}
                  installations
                </div>
                <button className="deploy-button full-button" onClick={deploy}>
                  <ChevronsRight size={18} />
                  Deploy mission
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          ) : panel === 'armory' ? (
            <div className="dialog-body">
              <div className="armory-top">
                <div>
                  <div className="eyebrow">M1A2 SEPv3 · Callsign Sable-1</div>
                  <h2>Iron Sable Armory</h2>
                </div>
                <div className="wallet-badge">
                  <span>WAR BONDS</span>
                  <strong>{progress.bonds.toLocaleString()} WB</strong>
                </div>
              </div>

              <div className="rank-card">
                <div className="rank-card-row">
                  <span>
                    <b>{rank.current.abbr}</b> · {rank.current.title} (LVL{' '}
                    {rank.current.level})
                  </span>
                  <em>
                    {rank.next
                      ? `${rank.xpToNext.toLocaleString()} XP to ${rank.next.title}`
                      : 'MAX COMMAND RANK'}
                  </em>
                </div>
                <div className="xp-bar">
                  <i style={{ width: `${Math.round(rank.pct * 100)}%` }} />
                </div>
              </div>

              <div className="upgrade-grid">
                {UPGRADE_CATALOG.map((spec) => {
                  const lvl = progress.upgrades[spec.key];
                  const maxed = lvl >= 3;
                  const cost = maxed ? 0 : spec.costs[lvl];
                  const canBuy = !maxed && progress.bonds >= cost;
                  return (
                    <div
                      key={spec.key}
                      className={`upgrade-card ${canBuy ? 'affordable' : ''}`}
                    >
                      <div className="upgrade-head">
                        <h3>{spec.name}</h3>
                        <div
                          className="tier-pips"
                          aria-label={`Level ${lvl} of 3`}
                        >
                          {[0, 1, 2].map((i) => (
                            <i key={i} className={i < lvl ? 'filled' : ''} />
                          ))}
                        </div>
                      </div>
                      <p>{spec.subtitle}</p>
                      <div className="upgrade-foot">
                        <span>{spec.effectSummary(lvl)}</span>
                        <button
                          type="button"
                          disabled={!canBuy}
                          onClick={() => onBuyUpgrade(spec.key)}
                          className={maxed ? 'maxed' : canBuy ? 'buy' : ''}
                        >
                          {maxed
                            ? 'MAXED'
                            : `${spec.tierLabels[lvl]} · ${cost} WB`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="livery-section">
                <div className="eyebrow">Hull camouflage livery</div>
                <div className="livery-grid">
                  {LIVERIES.map((liv) => {
                    const unlocked = liv.isUnlocked(progress);
                    const active = progress.livery === liv.id;
                    return (
                      <button
                        key={liv.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => onSelectLivery(liv.id)}
                        className={`livery-card ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}
                      >
                        <span className="swatch" aria-hidden="true">
                          <i style={{ background: liv.swatch[0] }} />
                          <i style={{ background: liv.swatch[1] }} />
                          <i style={{ background: liv.swatch[2] }} />
                        </span>
                        <strong>{liv.name}</strong>
                        <span>
                          {unlocked ? (
                            active ? (
                              'Equipped'
                            ) : (
                              'Equip'
                            )
                          ) : (
                            <>
                              <Lock size={9} /> {liv.unlockText}
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : panel === 'medals' ? (
            <div className="dialog-body">
              <div className="armory-top">
                <div>
                  <div className="eyebrow">Service record & achievements</div>
                  <h2>Commendation Medals</h2>
                </div>
                <div className="wallet-badge">
                  <span>UNLOCKED</span>
                  <strong>
                    {progress.achievements.length} / {ACHIEVEMENTS.length}
                  </strong>
                </div>
              </div>

              <div className="career-kpis">
                <div>
                  <span>TOTAL KILLS</span>
                  <strong>{progress.stats.totalKills}</strong>
                </div>
                <div>
                  <span>AMMO RACKS</span>
                  <strong>{progress.stats.ammoRacks}</strong>
                </div>
                <div>
                  <span>PERFECT RELOADS</span>
                  <strong>{progress.stats.perfectReloads}</strong>
                </div>
                <div>
                  <span>BEST STREAK</span>
                  <strong>×{Math.max(1, progress.stats.bestStreak)}</strong>
                </div>
              </div>

              <div className="filter-row">
                {(
                  [
                    'all',
                    'combat',
                    'mastery',
                    'campaign',
                    'engineering',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={medalFilter === cat ? 'active' : ''}
                    onClick={() => setMedalFilter(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="medal-list">
                {visibleMedals.map((m) => {
                  const unlocked = progress.achievements.includes(m.id);
                  const cur = Math.min(m.target, m.getProgress(progress));
                  const pct = unlocked
                    ? 100
                    : Math.round((cur / m.target) * 100);
                  return (
                    <div
                      key={m.id}
                      className={`medal-row ${unlocked ? 'unlocked' : ''} tier-${m.tier}`}
                    >
                      <div className="medal-icon">
                        {unlocked ? <Award size={17} /> : <Lock size={14} />}
                      </div>
                      <div className="medal-main">
                        <div className="medal-head">
                          <strong>{m.title}</strong>
                          <span className={`medal-tier ${m.tier}`}>
                            {m.tier}
                          </span>
                        </div>
                        <p>{m.description}</p>
                        <div className="medal-bar-row">
                          <div className="medal-bar">
                            <i style={{ width: `${pct}%` }} />
                          </div>
                          <span>
                            {unlocked ? 'EARNED' : `${cur}/${m.target}`}
                          </span>
                        </div>
                      </div>
                      <div className="medal-reward">
                        +{m.rewardBonds}
                        <span>WB</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : panel === 'intel' ? (
            <div className="dialog-body">
              <div className="armory-top">
                <div>
                  <div className="eyebrow">Classified campaign archive</div>
                  <h2>Story & Crew Intel</h2>
                </div>
                <div className="filter-row" style={{ margin: 0 }}>
                  <button
                    type="button"
                    className={intelTab === 'logs' ? 'active' : ''}
                    onClick={() => setIntelTab('logs')}
                  >
                    Black Boxes ({completed}/{MISSIONS.length})
                  </button>
                  <button
                    type="button"
                    className={intelTab === 'crew' ? 'active' : ''}
                    onClick={() => setIntelTab('crew')}
                  >
                    Crew Roster
                  </button>
                </div>
              </div>

              {intelTab === 'logs' ? (
                <div className="intel-list">
                  {MISSIONS.map((m) => {
                    const st = MISSION_STORIES[m.id];
                    const unlocked = Boolean(progress.completed[m.id]);
                    return (
                      <article
                        key={m.id}
                        className={`intel-card ${unlocked ? 'unlocked' : 'locked'}`}
                      >
                        <div className="intel-card-head">
                          <span>{st.act}</span>
                          <em>
                            {unlocked
                              ? 'DECRYPTED'
                              : `CLEAR ${m.code} TO UNLOCK`}
                          </em>
                        </div>
                        <h3>
                          {unlocked
                            ? st.intelLogTitle
                            : `REDACTED — ${sectorName(m).toUpperCase()}`}
                        </h3>
                        <p>
                          {unlocked
                            ? st.intelLogBody
                            : 'Complete this operation to recover the enemy vehicle black box and decrypt Col. Varga’s dispatch.'}
                        </p>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="crew-grid">
                  {CREW_ROSTER.map((member) => (
                    <div
                      key={member.callsign}
                      className={`crew-card tone-${member.tone}`}
                    >
                      <div className="crew-head">
                        <span>{member.callsign}</span>
                        <em>{member.role}</em>
                      </div>
                      <h3>{member.name}</h3>
                      <p>{member.bio}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : panel === 'manual' ? (
            <div className="dialog-body">
              <div className="eyebrow">Crew documentation / 01</div>
              <h2>Field manual</h2>
              <button
                className="training-launch"
                onClick={() => {
                  close();
                  onTrain();
                }}
              >
                <GraduationCap size={20} />
                <span>
                  <strong>Interactive field training</strong>
                  <small>Five hands-on lessons. No enemy fire.</small>
                </span>
                <ArrowRight size={15} />
              </button>
              <p>
                Time a second click or press <b>E</b> inside the glowing reload
                zone to load an overcharged round (+28% DMG). Hit enemy side and
                rear flanks with APFSDS sabot to trigger ammo-rack cook-offs,
                and roll over glowing salvage crates dropped from wrecks.
              </p>
              <div className="control-table">
                {controls.map(([key, label]) => (
                  <div key={key}>
                    <span>{label}</span>
                    <kbd>{key}</kbd>
                  </div>
                ))}
              </div>
              <p className="touch-note">
                <b>Field supply:</b> find the green cross on the minimap. Stop
                inside the marked bay for 2.5 seconds for hull repairs and
                ammunition, once per operation.
              </p>
              <p className="touch-note">
                Touch: move with the left stick, drag the battlefield to aim,
                and tap Fire. Open Systems for ammunition, thermal view, and
                repairs.
              </p>
              <button className="brief-button full-button" onClick={close}>
                Return to campaign
                <ArrowRight size={15} />
              </button>
            </div>
          ) : panel === 'settings' ? (
            <div className="dialog-body">
              <div className="eyebrow">System configuration</div>
              <h2>Game settings</h2>
              <div className="setting-section">
                <h3>
                  <Monitor size={16} />
                  Rendering quality
                </h3>
                <div className="quality-options">
                  {(['performance', 'balanced', 'high'] as Quality[]).map(
                    (q) => (
                      <button
                        aria-pressed={settings.quality === q}
                        className={settings.quality === q ? 'active' : ''}
                        key={q}
                        onClick={() => onSettings({ ...settings, quality: q })}
                      >
                        {q}
                      </button>
                    )
                  )}
                </div>
                <p className="setting-help">
                  {settings.quality === 'performance'
                    ? 'Lower resolution, contact shadows, and fewer particles.'
                    : settings.quality === 'high'
                      ? 'Higher resolution, detailed shadows, and full effects.'
                      : 'Detailed terrain and dynamic shadows with an efficient render budget.'}
                </p>
              </div>
              <div className="setting-row">
                <label htmlFor="sensitivity">Look sensitivity</label>
                <output>{settings.sensitivity.toFixed(1)}x</output>
              </div>
              <input
                id="sensitivity"
                type="range"
                min="0.4"
                max="1.8"
                step="0.1"
                value={settings.sensitivity}
                onChange={(e) =>
                  onSettings({
                    ...settings,
                    sensitivity: Number(e.target.value),
                  })
                }
              />
              <div className="setting-row">
                <span>
                  <AudioLines size={16} />
                  Game audio
                </span>
                <button
                  className={`switch ${!settings.muted ? 'on' : ''}`}
                  role="switch"
                  aria-label="Game audio"
                  aria-checked={!settings.muted}
                  onClick={() =>
                    onSettings({ ...settings, muted: !settings.muted })
                  }
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <span>
                  <Shield size={16} />
                  Camera shake
                </span>
                <button
                  className={`switch ${settings.shake ? 'on' : ''}`}
                  role="switch"
                  aria-label="Camera shake"
                  aria-checked={settings.shake}
                  onClick={() =>
                    onSettings({ ...settings, shake: !settings.shake })
                  }
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <span>
                  <Music2 size={16} />
                  Original soundtrack
                </span>
                <button
                  className={`switch ${settings.music ? 'on' : ''}`}
                  role="switch"
                  aria-label="Background music"
                  aria-checked={settings.music}
                  onClick={() =>
                    onSettings({ ...settings, music: !settings.music })
                  }
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <label htmlFor="score-volume">Music volume</label>
                <output>{Math.round(settings.musicVolume * 100)}%</output>
              </div>
              <input
                id="score-volume"
                type="range"
                min="0"
                max="1"
                step=".05"
                value={settings.musicVolume}
                onChange={(event) =>
                  onSettings({
                    ...settings,
                    musicVolume: Number(event.target.value),
                  })
                }
              />
              <p className="score-note">
                <b>Steel Horizon</b> in command. <b>Overwatch</b> in battle.
                Music starts on the first interaction if autoplay is blocked.
              </p>
              <div className="settings-links">
                <button
                  onClick={() => {
                    close();
                    setInstallRequest((n) => n + 1);
                  }}
                >
                  <Download size={15} />
                  Install & offline status
                  <ChevronRight size={13} />
                </button>
                <a href="/downloads/ironfront-vercel.zip" download>
                  <FileText size={15} />
                  Download GitHub deployment kit
                  <Download size={13} />
                </a>
              </div>
              <div className="saved-note">
                <Check size={13} />
                Preferences saved on this device
              </div>
              <button className="deploy-button full-button" onClick={close}>
                Back to campaign
                <ArrowRight size={16} />
              </button>
            </div>
          ) : null}
        </div>
      </dialog>

      {loading && (
        <div className="deploy-screen" role="status">
          <Flag size={25} />
          <div className="eyebrow">
            {story.act} · {pad(selected.id)}
          </div>
          <h2>{sectorName(selected)}</h2>
          <div className="load-track">
            <i />
          </div>
          <span>{loading}</span>
        </div>
      )}
    </main>
  );
}
