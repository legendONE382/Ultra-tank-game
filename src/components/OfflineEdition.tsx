import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  CheckCheck,
  Download,
  HardDriveDownload,
  MonitorSmartphone,
  ShieldCheck,
  X,
} from 'lucide-react';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let installEvent: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installEvent = event as InstallEvent;
  window.dispatchEvent(new Event('field-install-available'));
});
const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
export function OfflineEdition({ openRequest = 0 }: { openRequest?: number }) {
  const [isInstalled, setInstalled] = useState(installed);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('if3-install-dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [open, setOpen] = useState(false);
  const [canInstall, setCanInstall] = useState(!!installEvent);
  const [state, setState] = useState<
    'preparing' | 'ready' | 'error' | 'preview' | 'unsupported'
  >(import.meta.env.DEV ? 'preview' : 'preparing');
  const [percent, setPercent] = useState(0);
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const dialog = useRef<HTMLDialogElement>(null);
  const previous = useRef(openRequest);
  useEffect(() => {
    if (openRequest !== previous.current) {
      previous.current = openRequest;
      setOpen(true);
    }
  }, [openRequest]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  useEffect(() => {
    const available = () => setCanInstall(true);
    const done = () => {
      installEvent = null;
      setInstalled(true);
      setOpen(false);
      setCanInstall(false);
    };
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener('field-install-available', available);
    window.addEventListener('appinstalled', done);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      window.removeEventListener('field-install-available', available);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, []);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    if (!window.isSecureContext || !('serviceWorker' in navigator)) {
      setState('unsupported');
      return;
    }
    let live = true;
    const status = () =>
      navigator.serviceWorker.controller?.postMessage({ type: 'FIELD_STATUS' });
    const message = (e: MessageEvent) => {
      if (!live) return;
      if (e.data?.type === 'FIELD_READY') {
        setState('ready');
        setPercent(100);
      }
      if (e.data?.type === 'FIELD_PROGRESS') {
        setState('preparing');
        setPercent(Math.round((100 * e.data.saved) / e.data.total));
      }
      if (e.data?.type === 'FIELD_ERROR') setState('error');
    };
    const worker = navigator.serviceWorker;
    worker.addEventListener('message', message);
    worker.addEventListener('controllerchange', status);
    const setup = async () => {
      try {
        const registration = await worker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        });
        if (!live) return;
        if (retry) await registration.update();
        const pending = registration.installing;
        const watch = () => {
          if (live && pending?.state === 'redundant' && !registration.active)
            setState('error');
        };
        pending?.addEventListener('statechange', watch);
        const ready = await worker.ready;
        if (live)
          ready.active?.postMessage({
            type: retry ? 'FIELD_REPAIR' : 'FIELD_STATUS',
          });
        pending?.removeEventListener('statechange', watch);
      } catch {
        if (live) setState('error');
      }
    };
    void setup();
    return () => {
      live = false;
      worker.removeEventListener('message', message);
      worker.removeEventListener('controllerchange', status);
    };
  }, [retry]);
  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('if3-install-dismissed', '1');
    } catch {
      /* Optional storage. */
    }
  };
  const install = async () => {
    if (!installEvent) {
      setOpen(true);
      return;
    }
    const event = installEvent;
    installEvent = null;
    setCanInstall(false);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') {
        setNotice('Installation accepted. Look for Ironfront in your apps.');
        setOpen(true);
      } else
        setNotice(
          'You can install later. Your campaign is still available here.'
        );
    } catch {
      setNotice('Use your browser menu to install Ironfront.');
      setOpen(true);
    }
  };
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const message =
    state === 'ready'
      ? 'All six operations are saved on this device.'
      : state === 'preparing'
        ? `Saving your offline campaign${percent ? ` (${percent}%)` : ''}...`
        : state === 'error'
          ? 'Keep this page online to finish saving your campaign.'
          : 'Install the game for fullscreen, offline play.';
  return (
    <>
      {!isInstalled && !dismissed && (
        <aside
          className="off-grid-banner"
          aria-label="Install Ironfront for offline play"
        >
          <div className="offline-icon">
            <MonitorSmartphone size={23} strokeWidth={1.5} />
          </div>
          <div className="offline-copy">
            <strong>Take the campaign offline</strong>
            <span>{message}</span>
          </div>
          <button
            className="install-action"
            onClick={() => {
              void install();
            }}
          >
            <Download size={14} />
            Install game
            <ArrowRight size={13} />
          </button>
          <button
            className="notice-dismiss"
            aria-label="Dismiss installation notice"
            onClick={dismiss}
          >
            <X size={15} />
          </button>
        </aside>
      )}
      <dialog
        className="command-dialog offline-dialog"
        aria-label="Install and play offline"
        ref={dialog}
        onCancel={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="dialog-bar">
          <span>
            <HardDriveDownload size={15} /> FIELD INSTALLER
          </span>
          <button aria-label="Close installer" onClick={() => setOpen(false)}>
            <X size={19} />
          </button>
        </div>
        <div className="dialog-body">
          <div className="eyebrow">Ironfront / Offline edition</div>
          <h2>Play anywhere.</h2>
          <p>
            The complete campaign, field training, and your saved career. No
            account or connection needed after the first download.
          </p>
          <div className={`cache-check ${state === 'ready' ? 'is-ready' : ''}`}>
            <ShieldCheck size={22} />
            <div>
              <strong>
                {state === 'ready'
                  ? 'Offline campaign ready'
                  : state === 'preparing'
                    ? 'Saving game files'
                    : state === 'preview'
                      ? 'Offline edition in the release'
                      : state === 'error'
                        ? 'Download interrupted'
                        : 'Offline storage unavailable'}
              </strong>
              <small>
                {state === 'ready'
                  ? 'Game engine, fonts, and all six theaters verified.'
                  : state === 'preview'
                    ? 'Offline caching is enabled in the production build.'
                    : state === 'unsupported'
                      ? 'Open this game over HTTPS in a compatible browser.'
                      : state === 'error'
                        ? 'Reconnect and retry before going offline.'
                        : `Keep this tab open. ${percent}% saved.`}
              </small>
            </div>
            {state === 'ready' && <Check size={16} />}
          </div>
          {state === 'preparing' && (
            <progress
              max="100"
              value={percent}
              aria-label="Offline cache progress"
            />
          )}
          {state === 'error' && (
            <button
              className="brief-button full-button"
              onClick={() => {
                setState('preparing');
                setRetry((n) => n + 1);
              }}
            >
              Retry download
            </button>
          )}
          {!isInstalled && (
            <>
              <h3 className="install-subtitle">Add to your device</h3>
              {canInstall ? (
                <button
                  className="deploy-button full-button"
                  onClick={() => void install()}
                >
                  <ArrowDownToLine size={16} />
                  Install Ironfront
                </button>
              ) : (
                <ol className="install-steps">
                  {(ios
                    ? [
                        'Open Ironfront in Safari, then open the Share menu.',
                        'Choose Add to Home Screen and confirm Add.',
                      ]
                    : [
                        'Open this page in its own browser tab.',
                        'In Chrome or Edge, choose Install app from the address bar or browser menu.',
                      ]
                  ).map((line, i) => (
                    <li key={line}>
                      <b>0{i + 1}</b>
                      {line}
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
          {notice && (
            <p role="status" className="install-note">
              {notice}
            </p>
          )}
          <div className="install-footnote">
            <CheckCheck size={14} />
            {online ? 'Connected' : 'No connection'}
            <i />
            {isInstalled ? 'Installed edition' : 'Browser edition'}
          </div>
          <button
            className="brief-button full-button"
            onClick={() => setOpen(false)}
          >
            Return to command
            <ArrowRight size={14} />
          </button>
        </div>
      </dialog>
    </>
  );
}
