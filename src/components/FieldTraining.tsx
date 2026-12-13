import {
  ArrowRight,
  Check,
  Crosshair,
  GraduationCap,
  Move,
  ScanEye,
  Wind,
} from 'lucide-react';
import { LESSONS } from '../game/fieldTraining';

export function FieldTraining({
  step,
  touch,
  onEnd,
}: {
  step: number;
  touch: boolean;
  onEnd: (skip: boolean) => void;
}) {
  const lesson = LESSONS[step];
  const Glyph = [Move, ScanEye, Crosshair, Wind, ScanEye][step] ?? Check;
  return (
    <aside className="training-brief" aria-label="Interactive field training">
      <header>
        <span>
          <GraduationCap size={14} />
          Field training
        </span>
        <b>
          {lesson ? `${String(step + 1).padStart(2, '0')} / 05` : 'COMPLETE'}
        </b>
      </header>
      <div className="lesson-content" key={step} aria-live="polite">
        <Glyph size={23} />
        <div>
          <h3>{lesson?.title ?? 'Crew ready.'}</h3>
          <p>
            {lesson
              ? touch
                ? lesson.touch
                : lesson.desktop
              : 'Controls checked. Your tank will be resupplied before the mission begins.'}
          </p>
        </div>
      </div>
      <div className="lesson-track">
        {LESSONS.map((s, i) => (
          <i
            key={s.action}
            className={i < step ? 'done' : i === step ? 'now' : ''}
          />
        ))}
      </div>
      <footer>
        <span>
          <i />
          Protected practice
        </span>
        {lesson ? (
          <button onClick={() => onEnd(true)}>
            Skip training <ArrowRight size={12} />
          </button>
        ) : (
          <button className="start-operation" onClick={() => onEnd(false)}>
            Begin operation <ArrowRight size={14} />
          </button>
        )}
      </footer>
    </aside>
  );
}
