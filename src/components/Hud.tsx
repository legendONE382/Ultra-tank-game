import React from 'react';
import {
  AlertTriangle,
  Award,
  Crosshair,
  ArrowRight,
  MapPin,
  ChevronUp,
  Eye,
  Flame,
  Pause,
  Radio,
  Shield,
  Target,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import { HudSnapshot, ShellType } from '../game/types';

interface HudProps {
  hud: HudSnapshot;
  objectiveSummary: string;
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  onSelectShell: (s: ShellType) => void;
  onToggleScope: () => void;
  onCycleThermal: () => void;
  onDeploySmoke: () => void;
  onRepair: () => void;
  onBoost: () => void;
  onCallArtillery: () => void;
  onActiveReload: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onAdvance: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const Hud: React.FC<HudProps> = ({
  hud,
  objectiveSummary,
  minimapRef,
  onSelectShell,
  onToggleScope,
  onCycleThermal,
  onDeploySmoke,
  onRepair,
  onBoost,
  onCallArtillery,
  onActiveReload,
  onToggleMute,
  onTogglePause,
  onAdvance,
}) => {
  const hpPct = Math.max(
    0,
    Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)
  );
  // Heading: yaw 0 faces -Z (North = 000°), turning left (positive yaw) goes West (270°)
  const headingDeg = ((((-hud.cameraYaw * 180) / Math.PI) % 360) + 360) % 360;
  const hullRelDeg = -((hud.hullYaw - hud.cameraYaw) * 180) / Math.PI;
  const turretRelDeg = -((hud.turretYaw - hud.cameraYaw) * 180) / Math.PI;

  const penColor =
    hud.aimPenChance === 'high'
      ? '#4ade80'
      : hud.aimPenChance === 'medium'
        ? '#fbbf24'
        : hud.aimPenChance === 'low'
          ? '#f87171'
          : hud.reloadProgress >= 1
            ? '#e2e8f0'
            : '#f59e0b';

  const compassPoints = [
    { deg: 0, label: 'N' },
    { deg: 45, label: 'NE' },
    { deg: 90, label: 'E' },
    { deg: 135, label: 'SE' },
    { deg: 180, label: 'S' },
    { deg: 225, label: 'SW' },
    { deg: 270, label: 'W' },
    { deg: 315, label: 'NW' },
  ];

  const reloadCirc = 2 * Math.PI * 19;
  const reloadDash = reloadCirc * (1 - hud.reloadProgress);

  return (
    <div
      className={`combat-hud pointer-events-none absolute inset-0 z-10 overflow-hidden select-none ${hud.trainingStep !== null ? 'in-training' : ''}`}
    >
      {hud.fieldService && (
        <div className="service-strip">
          <span>
            <Wrench size={13} />
            Field supply bay
          </span>
          <strong>
            {hud.fieldService.used
              ? 'Supplies collected'
              : hud.fieldService.progress > 0
                ? 'Resupplying your crew'
                : 'Stop inside the marked bay'}
          </strong>
          {!hud.fieldService.used && (
            <progress max="1" value={hud.fieldService.progress} />
          )}
        </div>
      )}
      {/* Low HP critical edge vignette */}
      {hud.lowHp && (
        <div
          className="absolute inset-0 animate-pulse-warn"
          style={{
            boxShadow: 'inset 0 0 120px 18px rgba(190, 28, 20, 0.55)',
          }}
        />
      )}

      {/* Gunner's Primary Sight (Scoped) optical vignette + authentic reticle */}
      {hud.scoped && (
        <div className="absolute inset-0">
          <div
            className="absolute inset-0 optic-scanlines"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, transparent 34%, rgba(5, 8, 7, 0.72) 58%, rgba(3, 5, 4, 0.96) 76%)',
            }}
          />
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 1000 600"
            preserveAspectRatio="xMidYMid meet"
          >
            <g
              stroke={
                hud.thermal === 'green'
                  ? 'rgba(130,255,155,0.75)'
                  : 'rgba(245,235,205,0.72)'
              }
              strokeWidth="1.2"
              fill="none"
            >
              {/* Horizontal stadia lines */}
              <line x1="180" y1="300" x2="462" y2="300" />
              <line x1="538" y1="300" x2="820" y2="300" />
              {/* Vertical drop line */}
              <line x1="500" y1="155" x2="500" y2="266" />
              <line x1="500" y1="334" x2="500" y2="475" />
              {/* Mil-dot range ticks */}
              {[-200, -150, -100, -60, 60, 100, 150, 200].map((dx) => (
                <line
                  key={dx}
                  x1={500 + dx}
                  y1={293}
                  x2={500 + dx}
                  y2={Math.abs(dx) % 100 === 0 ? 310 : 306}
                />
              ))}
              {[355, 385, 415, 445].map((dy, i) => (
                <line
                  key={dy}
                  x1={500 - (18 - i * 2)}
                  y1={dy}
                  x2={500 + (18 - i * 2)}
                  y2={dy}
                />
              ))}
              {/* Outer scope frame brackets */}
              <path d="M 270 150 L 235 150 L 235 185" />
              <path d="M 730 150 L 765 150 L 765 185" />
              <path d="M 270 450 L 235 450 L 235 415" />
              <path d="M 730 450 L 765 450 L 765 415" />
              {/* Center chevron */}
              <path
                d="M 492 308 L 500 300 L 508 308"
                stroke={penColor}
                strokeWidth="2"
              />
            </g>
          </svg>
          {/* Scope telemetry readouts */}
          <div className="font-mono-tech absolute left-1/2 top-[24%] -translate-x-1/2 flex items-center gap-6 text-xs tracking-widest text-amber-100/90 drop-shadow">
            <span>GPS · {hud.zoomLevel}.0X</span>
            <span>
              {hud.thermal === 'off'
                ? 'DAY OPTIC'
                : hud.thermal === 'white'
                  ? 'FLIR W-HOT'
                  : 'FLIR GRN'}
            </span>
            <span>
              EL{' '}
              {hud.gunPitchDeg >= 0
                ? `+${hud.gunPitchDeg.toFixed(1)}`
                : hud.gunPitchDeg.toFixed(1)}
              °
            </span>
          </div>
          <div className="font-mono-tech absolute left-1/2 top-[67%] -translate-x-1/2 flex flex-col items-center gap-1">
            <div className="rounded border border-white/25 bg-black/55 px-3 py-0.5 text-sm font-semibold tracking-wider text-amber-200">
              {String(hud.rangeMeters).padStart(3, '0')} M
            </div>
            {hud.aimTargetName && (
              <div
                className="text-[11px] font-semibold tracking-widest"
                style={{ color: penColor }}
              >
                {hud.aimTargetName} ·{' '}
                {hud.aimPenChance === 'high'
                  ? 'PEN'
                  : hud.aimPenChance === 'medium'
                    ? 'ANGLED'
                    : 'HEAVY'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3D-Projected floating enemy target markers */}
      {hud.markers.map((m) => {
        if (!m.inView || !m.spotted) return null;
        if (
          hud.markers.some(
            (other) =>
              other.id !== m.id &&
              other.inView &&
              other.spotted &&
              other.dist < m.dist &&
              Math.abs(other.x - m.x) < 95 &&
              Math.abs(other.y - m.y) < 30
          )
        )
          return null;
        const opacity = m.dist > 280 ? 0.52 : m.dist > 210 ? 0.72 : 0.92;
        const barColor = m.isBoss
          ? 'bg-red-500'
          : m.isPrimary
            ? 'bg-amber-400'
            : 'bg-red-400';
        const textColor = m.isBoss
          ? 'text-red-300'
          : m.isPrimary
            ? 'text-amber-200'
            : 'text-red-200';
        return (
          <div
            key={m.id}
            style={{
              left: `${m.x}px`,
              top: `${m.y}px`,
              opacity,
            }}
            className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
          >
            <div
              className={`font-mono-tech flex items-center gap-1.5 text-[10px] font-semibold tracking-wider drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${textColor}`}
            >
              {m.isBoss && (
                <span className="inline-block h-1.5 w-1.5 rotate-45 bg-red-500" />
              )}
              <span>{m.label}</span>
              <span className="text-white/70">{m.dist}m</span>
            </div>
            <div
              className={`mt-0.5 h-[3px] overflow-hidden bg-black/65 ${m.isBoss ? 'w-16' : 'w-11'}`}
            >
              <div
                className={`h-full ${barColor}`}
                style={{ width: `${Math.round(m.hpRatio * 100)}%` }}
              />
            </div>
            <div
              className={`mt-1 h-1.5 w-1.5 rotate-45 border-r border-b ${m.isBoss ? 'border-red-400' : m.isPrimary ? 'border-amber-300' : 'border-red-400/90'}`}
            />
          </div>
        );
      })}

      {/* Dual-Reticle (Commander aim + Actual 120mm gun-bore reticle with reload arc) */}
      {!hud.scoped && (
        <div
          style={{ left: `${hud.aimX}px`, top: `${hud.aimY}px` }}
          className="absolute -translate-x-1/2 -translate-y-1/2"
        >
          <div className="h-2 w-2 rounded-full border border-white/80 bg-white/25 shadow-[0_0_4px_rgba(0,0,0,0.85)]" />
        </div>
      )}

      {/* Gun Bore Reticle & Circular Reload Indicator */}
      <div
        style={{
          left: `${hud.boreX}px`,
          top: `${hud.boreY}px`,
        }}
        className="bore-marker absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
      >
        <svg
          width="38"
          height="38"
          viewBox="0 0 48 48"
          className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
        >
          {/* Background ring */}
          <circle
            cx="24"
            cy="24"
            r="19"
            fill="none"
            stroke="rgba(0,0,0,0.45)"
            strokeWidth="2.4"
          />
          {/* Reload arc */}
          <circle
            cx="24"
            cy="24"
            r="19"
            fill="none"
            stroke={
              hud.overcharged
                ? '#fef08a'
                : hud.reloadState === 'jammed'
                  ? '#ef4444'
                  : hud.reloadProgress >= 1
                    ? penColor
                    : '#f59e0b'
            }
            strokeWidth={
              hud.overcharged ? '2.8' : hud.reloadProgress >= 1 ? '1.8' : '2.6'
            }
            strokeDasharray={reloadCirc}
            strokeDashoffset={reloadDash}
            strokeLinecap="round"
            transform="rotate(-90 24 24)"
          />
          {/* Cross ticks */}
          <line
            x1="24"
            y1="8"
            x2="24"
            y2="14"
            stroke={penColor}
            strokeWidth="1.5"
          />
          <line
            x1="24"
            y1="34"
            x2="24"
            y2="40"
            stroke={penColor}
            strokeWidth="1.5"
          />
          <line
            x1="8"
            y1="24"
            x2="14"
            y2="24"
            stroke={penColor}
            strokeWidth="1.5"
          />
          <line
            x1="34"
            y1="24"
            x2="40"
            y2="24"
            stroke={penColor}
            strokeWidth="1.5"
          />
          {/* Center penetration pip */}
          <circle
            cx="24"
            cy="24"
            r={hud.boreAligned ? '2.4' : '1.7'}
            fill={penColor}
          />
        </svg>

        {/* Compact inline range & reload readout beside reticle */}
        {!hud.scoped && (
          <div className="font-mono-tech absolute left-12 top-1/2 -translate-y-1/2 flex flex-col text-[10px] leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            <span className="font-semibold text-white/90">
              {hud.rangeMeters}m
            </span>
            {hud.reloadProgress < 1 ? (
              <span
                className={
                  hud.reloadState === 'jammed'
                    ? 'text-red-400'
                    : 'text-amber-300'
                }
              >
                {hud.reloadRemaining.toFixed(1)}s
              </span>
            ) : hud.overcharged ? (
              <span className="font-bold text-yellow-200">HOT +28%</span>
            ) : hud.aimTargetName ? (
              <span style={{ color: penColor }} className="font-semibold">
                {hud.aimTargetName}
              </span>
            ) : null}
          </div>
        )}

        {hud.aimObstructed && <span className="cover-indicator">COVER</span>}
      </div>
      {hud.reloadProgress < 1 && (
        <button
          className="reload-control"
          data-ui="reload"
          aria-label="Snap active reload"
          onClick={onActiveReload}
        >
          <span>
            <b>
              {hud.reloadState === 'jammed' ? 'BREECH RECOVERY' : 'RELOADING'}
            </b>
            <em>{hud.reloadRemaining.toFixed(1)}s</em>
          </span>
          <i className="reload-rail">
            <i
              style={{
                left: `${hud.reloadZoneStart * 100}%`,
                width: `${(hud.reloadZoneEnd - hud.reloadZoneStart) * 100}%`,
              }}
            />
            <b style={{ left: `${hud.reloadProgress * 100}%` }} />
          </i>
          <small>SNAP RELOAD [X]</small>
        </button>
      )}

      {/* Hit / Penetration / Ricochet / Kill Feedback */}
      {hud.hitFeedback && (
        <div
          key={hud.hitFeedback.id}
          style={{ left: '50%', top: hud.scoped ? '58%' : '54%' }}
          className="animate-fade-up absolute -translate-x-1/2 flex flex-col items-center text-center"
        >
          <div
            className={`font-display font-bold tracking-[0.18em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] ${
              hud.hitFeedback.type === 'ammo_rack'
                ? 'text-2xl text-yellow-200'
                : hud.hitFeedback.type === 'overcharge'
                  ? 'text-lg text-yellow-200'
                  : hud.hitFeedback.type === 'salvage'
                    ? 'text-base text-emerald-300'
                    : hud.hitFeedback.type === 'kill'
                      ? 'text-xl text-amber-300'
                      : hud.hitFeedback.type === 'crit'
                        ? 'text-lg text-emerald-300'
                        : hud.hitFeedback.type === 'ricochet'
                          ? 'text-base text-sky-300'
                          : 'text-base text-white'
            }`}
          >
            {hud.hitFeedback.text}
          </div>
          {hud.hitFeedback.detail && (
            <div className="font-mono-tech text-[11px] font-medium tracking-widest text-white/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {hud.hitFeedback.detail}
            </div>
          )}
        </div>
      )}

      {/* Directional Incoming Damage Arcs */}
      {hud.damageArcs.map((arc) => {
        const deg = (-arc.angle * 180) / Math.PI;
        return (
          <div
            key={arc.id}
            style={{ transform: `translate(-50%, -50%) rotate(${deg}deg)` }}
            className="absolute left-1/2 top-1/2 h-64 w-64"
          >
            <svg viewBox="0 0 200 200" className="h-full w-full">
              <path
                d="M 56 26 A 90 90 0 0 1 144 26"
                fill="none"
                stroke="rgba(239, 68, 68, 0.85)"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        );
      })}

      <div className="hud-mission phase-console">
        <div className="phase-mission">
          <span>
            {hud.missionCode} / {formatTime(hud.elapsedSec)}
          </span>
          <b>{hud.missionName}</b>
        </div>
        {hud.trainingStep === null && (
          <div
            className="mission-objective"
            data-state={hud.objective.state}
            aria-label="Current field objective"
          >
            <header>
              <span>
                {hud.objective.state === 'regroup'
                  ? 'REGROUP'
                  : `PHASE ${String(hud.objective.step).padStart(2, '0')} / ${String(hud.objective.total).padStart(2, '0')}`}
              </span>
              <Target size={13} />
            </header>
            <h2>
              {hud.objective.state === 'regroup'
                ? 'Phase complete'
                : hud.objective.title}
            </h2>
            <p>
              {hud.objective.state === 'regroup'
                ? 'Use the break to reload, repair, or move into position.'
                : hud.objective.instruction}
            </p>
            {hud.objective.state === 'regroup' ? (
              <div className="phase-action">
                <span>
                  NEXT IN <b>{hud.objective.remaining}S</b>
                </span>
                <button onClick={onAdvance}>
                  Continue <ArrowRight size={12} />
                </button>
              </div>
            ) : (
              <>
                {hud.objective.timeLeft !== null && (
                  <div className="mt-1 flex items-center justify-between border border-red-500/45 bg-red-950/35 px-2 py-0.5 font-mono-tech text-[9px] tracking-[0.18em] text-red-200">
                    <span>ASSAULT WINDOW</span>
                    <b className={hud.objective.timeLeft <= 10 ? 'animate-pulse text-red-300' : 'text-red-200'}>
                      T-{hud.objective.timeLeft}S
                    </b>
                  </div>
                )}
                <div className="phase-status">
                  <span>
                    {hud.objective.contacts > 0
                      ? `${hud.objective.contacts} ${hud.objective.contacts === 1 ? 'contact' : 'contacts'}`
                      : 'No active contacts'}
                    {hud.objective.pending > 0
                      ? ` · +${hud.objective.pending} inbound`
                      : ''}
                  </span>
                  {hud.objective.rule === 'hold' ||
                  hud.objective.rule === 'survive' ? (
                    <b>{hud.objective.remaining}s</b>
                  ) : hud.objective.rule === 'escort' ? (
                    <b>{Math.round(hud.objective.progress * 100)}% DELIVERED</b>
                  ) : hud.objective.distance !== null ? (
                    <b>{hud.objective.distance} M</b>
                  ) : null}
                </div>
              </>
            )}
            {(hud.objective.rule === 'hold' ||
              hud.objective.rule === 'survive' ||
              hud.objective.rule === 'escort') &&
              hud.objective.state === 'active' && (
                <div className="phase-progress">
                  <i style={{ width: `${hud.objective.progress * 100}%` }} />
                </div>
              )}
          </div>
        )}
        {hud.trainingStep === null &&
          hud.hitFeedback &&
          hud.killFeed[0]?.isGold && (
            <div className="quiet-feed">{hud.killFeed[0].text}</div>
          )}
      </div>

      {hud.trainingStep === null &&
        hud.objective.marker &&
        (hud.objective.marker.visible ? (
          <div
            className="objective-marker"
            style={{
              left: hud.objective.marker.x,
              top: hud.objective.marker.y,
            }}
          >
            <MapPin size={18} />
            <span>{hud.objective.distance} M</span>
          </div>
        ) : (
          <div className="objective-direction">
            <ChevronUp
              size={16}
              style={{
                transform: `rotate(${-hud.objective.marker.bearing}rad)`,
              }}
            />
            <span>OBJECTIVE · {hud.objective.distance} M</span>
          </div>
        ))}
      {hud.threatCue && (
        <div
          className={`shot-warning ${hud.threatCue.visible ? '' : 'offscreen'}`}
          style={
            hud.threatCue.visible
              ? { left: hud.threatCue.x, top: hud.threatCue.y }
              : undefined
          }
        >
          <AlertTriangle size={14} />
          <span>INCOMING</span>
        </div>
      )}

      {hud.barrageIn !== null && hud.barrageIn < 3.5 && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-30 -translate-x-1/2 border border-red-500/70 bg-red-950/70 px-3 py-1 font-mono-tech text-[10px] font-bold tracking-[0.22em] text-red-200 shadow-[0_0_24px_rgba(220,38,38,0.45)] animate-pulse">
          ARTILLERY IMPACT · {hud.barrageIn.toFixed(1)}S
        </div>
      )}

      {/* TOP-CENTER: Sleek Bearing Compass Strip + Contact Pips */}
      <div className="hud-compass absolute left-1/2 top-4 -translate-x-1/2 flex flex-col items-center">
        <div className="relative h-7 w-80 overflow-hidden border-b border-white/25 bg-black/35 backdrop-blur-[2px]">
          <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-amber-300/85" />
          {compassPoints.map((cp) => {
            let diff = ((cp.deg - headingDeg + 540) % 360) - 180;
            if (Math.abs(diff) > 65) return null;
            const leftPct = 50 + (diff / 65) * 50;
            return (
              <div
                key={cp.label}
                style={{ left: `${leftPct}%` }}
                className="font-mono-tech absolute bottom-1 -translate-x-1/2 text-[10px] font-semibold tracking-wider text-white/80"
              >
                {cp.label}
              </div>
            );
          })}
          {/* Enemy contact pips on compass */}
          {hud.markers.map((m) => {
            const diffDeg = (-m.bearingDiff * 180) / Math.PI;
            const clamped = Math.max(-62, Math.min(62, diffDeg));
            const leftPct = 50 + (clamped / 65) * 50;
            return (
              <div
                key={`c-${m.id}`}
                style={{ left: `${leftPct}%` }}
                className={`absolute top-1 -translate-x-1/2 h-1.5 w-1.5 rotate-45 ${
                  m.isBoss
                    ? 'bg-red-500 scale-125'
                    : m.isPrimary
                      ? 'bg-amber-400'
                      : 'bg-red-400'
                }`}
              />
            );
          })}
        </div>
        <div className="font-mono-tech mt-0.5 text-[10px] tracking-[0.2em] text-amber-200/90 drop-shadow">
          {String(Math.round(headingDeg)).padStart(3, '0')}°
        </div>

        {/* Super-Heavy Boss Armor Bar */}
        {hud.bossLabel && (
          <div className="mt-2 w-72 border border-red-500/55 bg-black/65 px-3 py-1 backdrop-blur-xs">
            <div className="flex items-center justify-between font-mono-tech text-[9px] font-semibold tracking-[0.2em] text-red-300">
              <span>
                {hud.bossLabel}
                {hud.bossPhase > 0 && (
                  <em className="ml-1.5 not-italic text-orange-300">
                    PHASE {hud.bossPhase + 1}
                  </em>
                )}
              </span>
              <span>{Math.round(hud.bossHpRatio * 100)}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-red-600 to-orange-400 transition-all duration-150"
                style={{ width: `${Math.round(hud.bossHpRatio * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Tactical Minimap + Audio/Pause controls + Live Medal Toast */}
      <div className="hud-map absolute right-5 top-4 flex flex-col items-end gap-2">
        <div className="flex items-start gap-2">
          <div className="pointer-events-auto flex flex-col gap-1.5">
            <button
              type="button"
              onClick={onTogglePause}
              title="Pause (ESC)"
              className="flex h-8 w-8 items-center justify-center border border-white/20 bg-black/50 text-white/80 transition hover:border-amber-400/70 hover:text-white cursor-pointer"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              title="Mute / Unmute (M)"
              className="flex h-8 w-8 items-center justify-center border border-white/20 bg-black/50 text-white/80 transition hover:border-amber-400/70 hover:text-white cursor-pointer"
            >
              {hud.muted ? (
                <VolumeX className="h-3.5 w-3.5 text-red-300" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="relative h-36 w-36 overflow-hidden border border-white/25 bg-black/60 shadow-lg backdrop-blur-xs">
            <canvas
              ref={minimapRef}
              width={144}
              height={144}
              className="h-full w-full block"
            />
            <div className="font-mono-tech absolute left-1.5 top-1 text-[9px] tracking-widest text-emerald-200/75">
              N
            </div>
          </div>
        </div>

        {/* Live Achievement / Medal Unlocked Ribbon Toast */}
        {hud.achievementToast && (
          <div
            key={hud.achievementToast.id}
            className="animate-fade-up flex items-center gap-2.5 border border-amber-400/80 bg-[#141714]/92 px-3 py-2 shadow-xl backdrop-blur-xs"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-amber-400/60 bg-amber-400/15 text-amber-300">
              <Award className="h-4 w-4" />
            </div>
            <div className="text-left">
              <div className="font-mono-tech text-[8px] tracking-[0.22em] text-amber-300 uppercase">
                Medal unlocked · +{hud.achievementToast.rewardBonds} bonds
              </div>
              <div className="font-display text-sm font-bold leading-tight tracking-wider text-white uppercase">
                {hud.achievementToast.title}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Transient Mission Start Callout */}
      {hud.trainingStep === null && !hud.scoped && hud.briefingAlpha > 0.02 && (
        <div
          style={{ opacity: hud.briefingAlpha }}
          className="hud-start absolute left-1/2 top-24 -translate-x-1/2 text-center transition-opacity duration-200"
        >
          <div className="font-mono-tech text-[11px] tracking-[0.3em] text-amber-300 drop-shadow">
            {hud.missionCode} // SECTOR ACTIVE
          </div>
          <div className="font-display text-3xl font-bold tracking-[0.16em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            {hud.missionName}
          </div>
          <div className="font-mono-tech mt-0.5 text-xs tracking-wider text-white/85 drop-shadow">
            {objectiveSummary}
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT: Encrypted Crew Radio Intercom + Hull Silhouette + Armor HP */}
      <div className="hud-instruments absolute bottom-5 left-5 flex flex-col items-start gap-2">
        {hud.trainingStep === null && hud.radio && (
          <div
            key={hud.radio.id}
            className={`animate-fade-up max-w-[345px] border-l-2 bg-[#0c100e]/84 px-3.5 py-2 shadow-xl backdrop-blur-xs ${
              hud.radio.tone === 'enemy'
                ? 'border-red-500'
                : hud.radio.tone === 'gunner'
                  ? 'border-sky-400'
                  : hud.radio.tone === 'driver'
                    ? 'border-emerald-400'
                    : hud.radio.tone === 'command'
                      ? 'border-yellow-300'
                      : 'border-amber-400'
            }`}
          >
            <div className="font-mono-tech flex items-center gap-1.5 text-[9px] font-semibold tracking-[0.18em] uppercase">
              <Radio
                className={`h-2.5 w-2.5 ${
                  hud.radio.tone === 'enemy'
                    ? 'text-red-400'
                    : hud.radio.tone === 'gunner'
                      ? 'text-sky-300'
                      : hud.radio.tone === 'driver'
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                }`}
              />
              <span
                className={
                  hud.radio.tone === 'enemy' ? 'text-red-300' : 'text-amber-200'
                }
              >
                {hud.radio.speaker}
              </span>
              <span className="text-white/40">[{hud.radio.role}]</span>
              <span
                className="ml-auto flex items-end gap-[2px] h-2.5"
                aria-hidden="true"
              >
                <i className="block w-[2px] h-1.5 bg-amber-300/80 animate-pulse" />
                <i className="block w-[2px] h-2.5 bg-amber-300 animate-pulse" />
                <i className="block w-[2px] h-1 bg-amber-300/70 animate-pulse" />
              </span>
            </div>
            <p className="mt-0.5 text-[12px] leading-snug text-white/92">
              {hud.radio.text}
            </p>
          </div>
        )}
        <div className="flex items-end gap-3">
          {/* Live Hull vs Turret SVG diagram */}
          <div className="relative flex h-20 w-20 items-center justify-center border border-white/20 bg-black/45 backdrop-blur-xs">
            <svg viewBox="0 0 80 80" className="h-16 w-16">
              {/* Hull */}
              <g transform={`rotate(${hullRelDeg} 40 40)`}>
                <rect
                  x="27"
                  y="18"
                  width="26"
                  height="44"
                  rx="2"
                  fill="rgba(74,222,128,0.16)"
                  stroke={
                    hud.trackDamaged
                      ? '#f59e0b'
                      : hud.lowHp
                        ? '#ef4444'
                        : '#86efac'
                  }
                  strokeWidth="1.6"
                />
                <line
                  x1="27"
                  y1="22"
                  x2="53"
                  y2="22"
                  stroke="#86efac"
                  strokeWidth="2.2"
                />
              </g>
              {/* Turret + 120mm Barrel */}
              <g transform={`rotate(${turretRelDeg} 40 40)`}>
                <polygon
                  points="32,31 40,26 48,31 47,49 33,49"
                  fill="rgba(255,255,255,0.22)"
                  stroke="#f8fafc"
                  strokeWidth="1.4"
                />
                <line
                  x1="40"
                  y1="26"
                  x2="40"
                  y2="7"
                  stroke="#f8fafc"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </div>

          {/* Armor & Speed Telemetry */}
          <div className="flex flex-col gap-1.5 border border-white/15 bg-black/45 px-3.5 py-2.5 backdrop-blur-xs min-w-[188px]">
            <div className="flex items-center justify-between font-mono-tech text-[11px]">
              <span className="flex items-center gap-1.5 tracking-widest text-white/70">
                <Shield className="h-3.5 w-3.5 text-emerald-400" /> HULL
              </span>
              <span
                className={
                  hud.lowHp
                    ? 'font-bold text-red-400'
                    : 'font-semibold text-white'
                }
              >
                {Math.round(hpPct)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden bg-white/10">
              <div
                className={`h-full transition-all duration-150 ${
                  hud.lowHp
                    ? 'bg-red-500'
                    : hpPct < 55
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>

            <div className="mt-0.5 flex items-baseline justify-between font-mono-tech">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold leading-none text-white">
                  {String(hud.speedKmh).padStart(2, '0')}
                </span>
                <span className="text-[10px] tracking-widest text-white/55">
                  KM/H
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px]">
                {hud.boostActive && (
                  <span className="rounded bg-amber-400/30 px-1.5 py-0.5 font-semibold text-amber-200">
                    SURGE
                  </span>
                )}
                {hud.inSmoke && (
                  <span className="rounded bg-white/20 px-1.5 py-0.5 font-semibold text-white">
                    SMOKE
                  </span>
                )}
                {hud.trackDamaged && (
                  <span className="rounded bg-amber-500/30 px-1.5 py-0.5 font-semibold text-amber-200">
                    TRACK
                  </span>
                )}
                <span className="border border-white/25 px-1.5 py-0.5 font-bold text-amber-300">
                  {hud.gear}
                </span>
              </div>
            </div>

            {hud.repairProgress > 0 && (
              <div className="mt-0.5">
                <div className="font-mono-tech text-[9px] tracking-widest text-emerald-300">
                  REPAIRING HULL...
                </div>
                <div className="mt-0.5 h-1 w-full bg-white/10">
                  <div
                    className="h-full bg-emerald-400"
                    style={{
                      width: `${Math.round(hud.repairProgress * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Compact Interactive Ordnance & Systems Bar */}
      <div className="hud-ordnance pointer-events-auto absolute bottom-5 right-5 flex items-end gap-1.5">
        {/* APFSDS Shell */}
        <button
          type="button"
          onClick={() => onSelectShell('apfsds')}
          className={`flex h-16 w-16 flex-col items-center justify-between border px-1.5 py-1.5 transition cursor-pointer ${
            hud.shellType === 'apfsds'
              ? 'border-amber-400 bg-amber-500/20 text-white'
              : 'border-white/20 bg-black/45 text-white/65 hover:border-white/40'
          }`}
        >
          <span className="font-mono-tech self-start text-[9px] text-white/60">
            [1]
          </span>
          <span className="font-display text-sm font-bold leading-none tracking-wider">
            SABOT
          </span>
          <span className="font-mono-tech text-[11px] font-semibold text-amber-200">
            {hud.ammoAp}
          </span>
        </button>

        {/* HE-MP Shell */}
        <button
          type="button"
          onClick={() => onSelectShell('he')}
          className={`flex h-16 w-16 flex-col items-center justify-between border px-1.5 py-1.5 transition cursor-pointer ${
            hud.shellType === 'he'
              ? 'border-orange-400 bg-orange-500/20 text-white'
              : 'border-white/20 bg-black/45 text-white/65 hover:border-white/40'
          }`}
        >
          <span className="font-mono-tech self-start text-[9px] text-white/60">
            [2]
          </span>
          <span className="font-display text-sm font-bold leading-none tracking-wider flex items-center gap-0.5">
            <Flame className="h-3 w-3 text-orange-300" /> HE
          </span>
          <span className="font-mono-tech text-[11px] font-semibold text-orange-200">
            {hud.ammoHe}
          </span>
        </button>

        {/* .50 Cal HMG indicator */}
        <div className="flex h-16 w-14 flex-col items-center justify-between border border-white/15 bg-black/45 px-1.5 py-1.5 text-white/75">
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [SPC]
          </span>
          <span className="font-display text-xs font-bold tracking-wider">
            .50
          </span>
          <div className="h-1 w-full bg-white/15">
            <div
              className={`h-full ${hud.mgHeat > 0.75 ? 'bg-red-500' : 'bg-amber-300'}`}
              style={{ width: `${Math.round(hud.mgHeat * 100)}%` }}
            />
          </div>
        </div>

        {/* AGT-1500 Turbine Surge Boost */}
        <button
          type="button"
          onClick={onBoost}
          disabled={!hud.boostReady && !hud.boostActive}
          title="Turbine Surge Boost (C)"
          className={`flex h-16 w-14 flex-col items-center justify-between border px-1.5 py-1.5 transition cursor-pointer ${
            hud.boostActive
              ? 'border-amber-300 bg-amber-400/30 text-yellow-100'
              : hud.boostReady
                ? 'border-white/25 bg-black/45 text-white/85 hover:border-amber-400/70'
                : 'border-white/15 bg-black/45 text-white/40'
          }`}
        >
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [C]
          </span>
          <Zap
            className={`h-4 w-4 ${hud.boostActive || hud.boostReady ? 'text-amber-300' : 'text-white/40'}`}
          />
          {hud.boostActive ? (
            <div className="h-1 w-full bg-white/20">
              <div
                className="h-full bg-yellow-200"
                style={{ width: `${Math.round(hud.boostActivePct * 100)}%` }}
              />
            </div>
          ) : (
            <span className="font-mono-tech text-[10px]">
              {hud.boostCooldownSec > 0 ? `${hud.boostCooldownSec}s` : 'SURGE'}
            </span>
          )}
        </button>

        {/* Off-map Artillery Barrage */}
        <button
          type="button"
          onClick={onCallArtillery}
          disabled={!hud.artilleryReady}
          title="Call artillery barrage on the aim point (B)"
          className={`flex h-16 w-14 flex-col items-center justify-between border px-1.5 py-1.5 transition cursor-pointer ${
            hud.artilleryReady
              ? 'border-red-400/60 bg-red-950/45 text-red-100 hover:border-red-300'
              : 'border-white/15 bg-black/45 text-white/40'
          }`}
        >
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [B]
          </span>
          <Target
            className={`h-4 w-4 ${hud.artilleryReady ? 'text-red-300' : 'text-white/40'}`}
          />
          <span className="font-mono-tech text-[10px]">
            {hud.artilleryCooldownSec > 0
              ? `${hud.artilleryCooldownSec}s`
              : hud.artilleryCharges > 0
                ? `×${hud.artilleryCharges}`
                : 'EMPTY'}
          </span>
        </button>

        {/* Smoke Grenades */}
        <button
          type="button"
          onClick={onDeploySmoke}
          disabled={hud.smokeCharges <= 0 || hud.smokeCooldown > 0}
          className="flex h-16 w-14 flex-col items-center justify-between border border-white/20 bg-black/45 px-1.5 py-1.5 text-white/80 transition hover:border-white/45 disabled:opacity-40 cursor-pointer"
        >
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [G]
          </span>
          <Wind className="h-4 w-4" />
          <span className="font-mono-tech text-[10px]">
            {hud.smokeCooldown > 0
              ? `${hud.smokeCooldown}s`
              : `×${hud.smokeCharges}`}
          </span>
        </button>

        {/* Repair Kit */}
        <button
          type="button"
          onClick={onRepair}
          disabled={
            hud.repairCharges <= 0 ||
            hud.repairProgress > 0 ||
            (hud.hp >= hud.maxHp * 0.98 && !hud.trackDamaged)
          }
          className="flex h-16 w-14 flex-col items-center justify-between border border-white/20 bg-black/45 px-1.5 py-1.5 text-white/80 transition hover:border-emerald-400/60 disabled:opacity-40 cursor-pointer"
        >
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [R]
          </span>
          <Wrench className="h-4 w-4 text-emerald-300" />
          <span className="font-mono-tech text-[10px]">
            ×{hud.repairCharges}
          </span>
        </button>

        {/* Optic Scope */}
        <button
          type="button"
          onClick={onToggleScope}
          className={`flex h-16 w-14 flex-col items-center justify-between border px-1.5 py-1.5 transition cursor-pointer ${
            hud.scoped
              ? 'border-sky-400 bg-sky-500/20 text-white'
              : 'border-white/20 bg-black/45 text-white/80 hover:border-white/45'
          }`}
        >
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [RMB]
          </span>
          <Crosshair className="h-4 w-4" />
          <span className="font-mono-tech text-[10px]">
            {hud.scoped ? `${hud.zoomLevel}X` : 'OPTIC'}
          </span>
        </button>

        {/* FLIR Thermal */}
        <button
          type="button"
          onClick={onCycleThermal}
          className={`flex h-16 w-14 flex-col items-center justify-between border px-1.5 py-1.5 transition cursor-pointer ${
            hud.thermal !== 'off'
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
              : 'border-white/20 bg-black/45 text-white/80 hover:border-white/45'
          }`}
        >
          <span className="font-mono-tech self-start text-[9px] text-white/55">
            [T]
          </span>
          <Eye className="h-4 w-4" />
          <span className="font-mono-tech text-[10px]">
            {hud.thermal === 'off'
              ? 'FLIR'
              : hud.thermal === 'white'
                ? 'W-HOT'
                : 'GRN'}
          </span>
        </button>
      </div>
    </div>
  );
};
