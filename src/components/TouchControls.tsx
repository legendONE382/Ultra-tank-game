import { useRef, useState } from 'react';
import {
  ChevronUp,
  Crosshair,
  Eye,
  Flame,
  HardHat,
  Layers3,
  ScanEye,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { isRotatedPlay, localPoint } from '../game/viewport';
import type { PointerEvent as ReactPointerEvent } from 'react';

type Props = {
  hud: HudSnapshot;
  drive: (forward: number, turn: number) => void;
  fire: () => void;
  smoke: () => void;
  artillery: () => void;
  optic: () => void;
  repair: () => void;
  boost: () => void;
  thermal: () => void;
  ammo: () => void;
  secondary: (held: boolean) => void;
};
export function TouchControls({
  hud,
  drive,
  fire,
  smoke,
  artillery,
  optic,
  repair,
  boost,
  thermal,
  ammo,
  secondary,
}: Props) {
  const pointer = useRef<number | null>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const [systems, setSystems] = useState(false);
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect(),
      p = localPoint(e.clientX, e.clientY, rect, isRotatedPlay());
    const radius = e.currentTarget.clientWidth / 2;
    const dx = p.x - radius,
      dy = p.y - radius,
      mag = Math.hypot(dx, dy),
      divider = Math.max(radius * 0.77, mag);
    const x = dx / divider,
      y = dy / divider;
    drive(Math.abs(y) < 0.12 ? 0 : -y, Math.abs(x) < 0.12 ? 0 : -x);
    if (knob.current)
      knob.current.style.transform = `translate(-50%, -50%) translate(${x * radius * 0.53}px,${y * radius * 0.53}px)`;
  };
  const release = () => {
    pointer.current = null;
    drive(0, 0);
    if (knob.current) knob.current.style.transform = 'translate(-50%, -50%)';
  };
  return (
    <div className="touch-layout" data-ui="controls">
      <div className="touch-telemetry">
        <span className={hud.lowHp ? 'damaged' : ''}>
          HULL <b>{Math.round((100 * hud.hp) / hud.maxHp)}%</b>
        </span>
        <i />
        <span>{hud.speedKmh} KM/H</span>
        <i />
        <span>
          {hud.shellType === 'he' ? 'HE' : 'AP'}{' '}
          {hud.shellType === 'he' ? hud.ammoHe : hud.ammoAp}
        </span>
      </div>
      <div
        className={`drive-stick ${hud.trainingStep === 0 ? 'lesson-highlight' : ''}`}
        role="group"
        aria-label="Drive joystick"
        onPointerDown={(e) => {
          e.preventDefault();
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        {[0, 90, 180, 270].map((a) => (
          <ChevronUp
            className="stick-notch"
            key={a}
            size={13}
            style={{
              transform: `translate(-50%, -50%) rotate(${a}deg) translateY(-37px)`,
            }}
          />
        ))}
        <span className="drive-knob" ref={knob} />
        <em>DRIVE</em>
      </div>
      <div className="touch-actions">
        <button
          className={`round-control smoke-control ${hud.trainingStep === 3 ? 'lesson-highlight' : ''}`}
          aria-label="Deploy smoke"
          disabled={!hud.smokeCharges || hud.smokeCooldown > 0}
          onClick={smoke}
        >
          <Wind size={19} />
          <span>{hud.smokeCooldown ? `${hud.smokeCooldown}s` : 'Smoke'}</span>
        </button>
        <button
          className="round-control artillery-control"
          aria-label="Call artillery barrage"
          disabled={!hud.artilleryReady}
          onClick={artillery}
        >
          <Crosshair size={19} />
          <span>
            {hud.artilleryCooldownSec
              ? `${hud.artilleryCooldownSec}s`
              : hud.artilleryCharges
                ? `×${hud.artilleryCharges}`
                : 'Arty'}
          </span>
        </button>
        <button
          className={`round-control scope-control ${hud.trainingStep === 4 ? 'lesson-highlight' : ''}`}
          aria-label="Toggle optics"
          onClick={optic}
        >
          <ScanEye size={18} />
          <span>{hud.scoped ? 'Exit optic' : 'Optic'}</span>
        </button>
        <button
          className={`fire-control ${hud.trainingStep === 2 ? 'lesson-highlight' : ''}`}
          aria-label="Fire main cannon"
          onPointerDown={(e) => {
            e.preventDefault();
            fire();
          }}
          onClick={(e) => {
            if (e.detail === 0) fire();
          }}
        >
          <Crosshair size={27} />
          <b>{hud.reloadProgress < 1 ? 'RELOAD' : 'FIRE'}</b>
        </button>
      </div>
      <button
        className="touch-systems-toggle"
        aria-label="Vehicle systems"
        aria-expanded={systems}
        onClick={() => setSystems(!systems)}
      >
        <Layers3 size={16} />
      </button>
      {systems && (
        <div className="touch-systems-panel">
          <button onClick={ammo}>
            <Flame />
            {hud.shellType === 'apfsds' ? 'Sabot' : 'HE'}{' '}
            {hud.shellType === 'apfsds' ? hud.ammoAp : hud.ammoHe}
          </button>
          <button onClick={thermal}>
            <Eye />
            {hud.thermal === 'off' ? 'Thermal off' : 'Thermal on'}
          </button>
          <button
            onClick={repair}
            disabled={hud.hp >= hud.maxHp || !hud.repairCharges}
          >
            <Wrench />
            Repair {hud.repairCharges}
          </button>
          <button onClick={boost} disabled={!hud.boostReady}>
            <Zap />
            {hud.boostReady ? 'Surge' : `${hud.boostCooldownSec}s`}
          </button>
          <button
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              secondary(true);
            }}
            onPointerUp={() => secondary(false)}
            onPointerCancel={() => secondary(false)}
            onLostPointerCapture={() => secondary(false)}
          >
            <HardHat />
            Hold MG
          </button>
        </div>
      )}
    </div>
  );
}
