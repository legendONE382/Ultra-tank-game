import {
  ArrowDownRight,
  ArrowRight,
  Check,
  ChevronRight,
  Compass,
  Fingerprint,
  Flag,
  Layers,
  Lock,
  MapPin,
  Radio,
  RefreshCw,
  Route,
  ScanLine,
  Shield,
  Truck,
} from 'lucide-react';
import type { MissionConfig, OperationKind } from '../game/types';
import {
  directorTempo,
  OPERATION_LABELS,
  type FieldLedger,
} from '../game/operations';

const marks = {
  raid: Flag,
  bridge: Shield,
  signal: Radio,
  escort: Truck,
  recovery: Compass,
  recon: ScanLine,
  hunt: ScanLine,
  defense: Shield,
  finale: Flag,
};
interface Props {
  board: MissionConfig[];
  selection: number;
  onSelect: (i: number) => void;
  ledger: FieldLedger;
  unlocked: boolean;
  chapters: number;
  loading: string;
  onDeploy: (mission: MissionConfig) => void;
  onReroll: () => void;
  onCampaign: () => void;
}
export function OperationsDesk({
  board,
  selection,
  onSelect,
  ledger,
  unlocked,
  chapters,
  loading,
  onDeploy,
  onReroll,
  onCampaign,
}: Props) {
  const chosen = board[selection] ?? board[0];
  const kind = chosen.operation!.kind;
  const Glyph = marks[kind];
  const intelligence = chosen.generated!;
  const report = ledger.recent[0];
  const tempo = directorTempo(ledger);
  return (
    <div className="dispatch-desk">
      <section className="dispatch-hero" aria-label="Field operations">
        <div className="dispatch-art" aria-hidden="true">
          <img
            key={unlocked ? intelligence.key : 'preview'}
            src={unlocked ? intelligence.art : '/images/breakwater.webp'}
            alt=""
            fetchPriority="high"
          />
        </div>
        <div className="dispatch-intro">
          <div className="dispatch-kicker">
            <Radio size={14} />
            IRONFRONT / FIELD DIRECTOR
          </div>
          <h1>{unlocked ? chosen.name : 'Field operations'}</h1>
          <div className="dispatch-subline">
            {unlocked ? (
              <>
                <Glyph size={16} />
                {OPERATION_LABELS[kind]}
                <i />
                <MapPin size={14} />
                {intelligence.venue}
              </>
            ) : (
              <>
                <Lock size={14} />
                POST-CAMPAIGN COMMAND
              </>
            )}
          </div>
          <p>
            {unlocked
              ? chosen.objectiveSummary
              : 'The campaign ends. Your next assignment does not. Clear the six story operations to open a new board of adaptive field missions.'}
          </p>
          {unlocked ? (
            <div className="dispatch-actions">
              <button
                className="deploy-button"
                disabled={!!loading}
                onClick={() => onDeploy(chosen)}
              >
                <ArrowDownRight size={17} />
                Deploy operation
                <ArrowRight size={16} />
              </button>
              <button
                className="brief-button"
                disabled={!!loading}
                onClick={onReroll}
              >
                <RefreshCw size={14} />
                New dispatches
              </button>
            </div>
          ) : (
            <button className="deploy-button" onClick={onCampaign}>
              Continue campaign
              <ArrowRight size={16} />
            </button>
          )}
        </div>
        <div className="dispatch-corner" aria-hidden="true">
          <Fingerprint size={23} />
          <small>{unlocked ? 'DISPATCH IDENTIFIER' : 'COMMAND ACCESS'}</small>
          <b>{unlocked ? chosen.code : `0${chapters} / 06`}</b>
        </div>
      </section>
      {unlocked ? (
        <section
          className="dispatch-content"
          aria-label="Generated assignment board"
        >
          <div className="dispatch-options">
            <div className="dispatch-heading">
              <h2>
                <Layers size={16} />
                Available dispatches
              </h2>
              <span>BOARD {String(ledger.revision + 1).padStart(2, '0')}</span>
            </div>
            {board.map((entry, i) => {
              const meta = entry.generated!,
                type = entry.operation!.kind as OperationKind;
              return (
                <button
                  key={meta.key}
                  className="dispatch-option"
                  aria-pressed={entry.id === chosen.id}
                  onClick={() => onSelect(i)}
                >
                  <img src={meta.thumb} alt="" width="128" height="65" />
                  <span className="dispatch-option-copy">
                    <small>
                      {entry.code} / {OPERATION_LABELS[type]}
                    </small>
                    <strong>{entry.name}</strong>
                    <em>{meta.venue}</em>
                  </span>
                  <ChevronRight size={15} />
                </button>
              );
            })}
          </div>
          <div className="dispatch-brief">
            <div className="dispatch-heading">
              <h2>
                <Route size={16} />
                Operation sequence
              </h2>
              <span>{tempo.toUpperCase()} TEMPO</span>
            </div>
            <ol key={intelligence.key}>
              {chosen.operation!.stages.map((stage, i) => (
                <li key={stage.title}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <h3>{stage.title}</h3>
                    <p>{stage.instruction}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="director-note">
              <Radio size={15} />
              <span>
                <strong>Director assessment</strong>
                {tempo === 'Measured'
                  ? report
                    ? 'More time between contacts after a difficult sortie.'
                    : 'Smaller contact groups for your first field deployment.'
                  : tempo === 'Intense'
                    ? 'Recent strong clears increased the challenge. Waves still arrive separately.'
                    : 'Balanced force and regroup time based on your recent clears.'}
              </span>
            </div>
          </div>
        </section>
      ) : (
        <section
          className="dispatch-locked"
          aria-label="Campaign unlock progress"
        >
          <div>
            <small>REQUIRED CLEARANCE</small>
            <h2>Complete the story campaign</h2>
            <p>
              Base assaults, protected crossings, recovery searches, signal
              holds, and supply escorts. The local director varies the theater,
              route, and pressure after each sortie.
            </p>
          </div>
          <div className="dispatch-clearance">
            <span>{chapters} of 6 chapters cleared</span>
            <div>
              {Array.from({ length: 6 }, (_, i) => (
                <i key={i} data-clear={i < chapters}>
                  {i < chapters ? <Check size={13} /> : <Lock size={11} />}
                </i>
              ))}
            </div>
          </div>
        </section>
      )}
      <footer className="dispatch-foot">
        <span>
          <i />
          LOCAL DIRECTOR / NO NETWORK REQUIRED
        </span>
        {unlocked && (
          <span>
            {ledger.cleared} DISPATCHES CLEARED <b>/</b> BEST SCORE{' '}
            {ledger.bestScore.toLocaleString()}
          </span>
        )}
      </footer>
    </div>
  );
}
