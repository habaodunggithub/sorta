import {
  formatSize,
  itemsInScope,
  KIND_FILTERS,
  nextUndecided,
  sessionStats,
  type DataItem,
  type Decision,
  type KindFilter,
} from '@sorta/core';
import { useEffect, useMemo, useState } from 'react';
import { AboutDialog, ConfirmDialog, PreviewDialog, SourceDialog } from './components/Dialogs';
import { Empty } from './components/Empty';
import { Icon } from './components/Icon';
import brandmark from './design/assets/brandmark.png';
import type { IconName } from './design/icons';
import { useLibrary } from './hooks/useLibrary';
import { useSimilarGroups } from './hooks/useSimilarGroups';
import { ReviewScreen } from './screens/ReviewScreen';
import { SimilarScreen } from './screens/SimilarScreen';
import { SwipeScreen } from './screens/SwipeScreen';

type Mode = 'swipe' | 'similar' | 'review';
type Dialog = { type: 'source' | 'confirm' | 'about' } | { type: 'preview'; item: DataItem } | null;

const NAV: [Mode, IconName, string][] = [
  ['swipe', 'swipe', 'Swipe'],
  ['similar', 'similar', 'Similar'],
  ['review', 'review', 'Review'],
];

const TOASTS: Record<Decision, string> = {
  keep: 'Kept',
  remove: 'Marked for removal',
  skip: 'Skipped for later',
};

export function App() {
  const library = useLibrary();
  const { folders, items, session, loading, decide, undo, notify } = library;
  const [mode, setMode] = useState<Mode>('swipe');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [kind, setKind] = useState<KindFilter>('All files');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [trashedCount, setTrashedCount] = useState(0);
  const [removing, setRemoving] = useState(false);

  // A folder removed by a reset is no longer a valid selection.
  const folder = folders.find((f) => f.id === folderId);
  const scopeId = folder ? folder.id : null;
  const scoped = useMemo(
    () => itemsInScope(items, { folderId: scopeId, kind }),
    [items, scopeId, kind],
  );
  const similar = useSimilarGroups(scoped, mode === 'similar' && !loading);
  const pending = useMemo(
    () => items.filter((item) => session.decisions[item.id] === 'remove'),
    [items, session.decisions],
  );
  const stats = useMemo(() => sessionStats(items, session.decisions), [items, session.decisions]);
  const [amount, unit] = stats.removeBytes ? formatSize(stats.removeBytes).split(' ') : ['0', 'MB'];

  const names = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);
  const sourceName = (item: DataItem) => names.get(item.folderId) ?? '';
  const close = () => setDialog(null);
  const open = (item: DataItem) => setDialog({ type: 'preview', item });

  const decideCurrent = (decision: Decision) => {
    const item = nextUndecided(scoped, session.decisions);
    if (loading || !item) return;
    decide([[item.id, decision]]);
    notify(decision === 'keep' ? `${TOASTS.keep} ${item.name}` : TOASTS[decision]);
  };

  const addFolder = async () => {
    close();
    const added = await library.addFolder(() => window.sorta.addFolder());
    if (added) setFolderId(added);
  };

  const confirmRemoval = async () => {
    close();
    setRemoving(true);
    const trashed = await library.confirmRemoval(pending.map((item) => item.id));
    setTrashedCount((count) => count + trashed);
    setRemoving(false);
  };

  const openTrash = async () => {
    if (!(await window.sorta.openTrash())) notify('Open your file manager to see the Trash');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close();
      const tag = document.activeElement?.tagName ?? '';
      if (dialog || e.repeat || ['SELECT', 'INPUT', 'VIDEO', 'AUDIO'].includes(tag)) return;
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        return undo();
      }
      if (mode !== 'swipe' || e.ctrlKey || e.metaKey || e.altKey) return;
      // A focused button keeps its own Space and Enter.
      if ((e.code === 'Space' || e.key === 'Enter') && tag === 'BUTTON') return;
      const item = nextUndecided(scoped, session.decisions);
      if (e.key === 'ArrowLeft') decideCurrent('remove');
      else if (e.key === 'ArrowRight') decideCurrent('keep');
      else if (e.code === 'Space') decideCurrent('skip');
      else if (e.key === 'Enter' && item) open(item);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    for (const file of e.dataTransfer.files) {
      void library
        .addFolder(() => window.sorta.addDroppedFolder(file))
        .then((added) => added && setFolderId(added));
    }
  };

  const main = () => {
    if (loading && items.length === 0) {
      const found = library.scanned ? `${library.scanned} files found.` : 'Looking for files.';
      return <Empty icon="folder" title="Scanning…" text={found} />;
    }
    if (folders.length === 0) {
      return (
        <Empty
          icon="folder"
          title="Choose a folder."
          text="Sorta only looks inside folders you add."
        >
          <button className="primary" onClick={addFolder}>
            Add folder
          </button>
        </Empty>
      );
    }
    if (mode === 'review') {
      return (
        <ReviewScreen
          pending={pending}
          trashedCount={trashedCount}
          busy={removing}
          sourceName={sourceName}
          onRestore={(item) => {
            decide([[item.id, null]]);
            notify('Returned to queue');
          }}
          onBack={() => setMode('swipe')}
          onConfirm={() => setDialog({ type: 'confirm' })}
          onOpenTrash={openTrash}
        />
      );
    }
    if (mode === 'similar') {
      return (
        <SimilarScreen
          items={scoped}
          session={session}
          similar={similar}
          onResolve={(updates) => {
            decide(updates);
            notify('Group decisions saved');
          }}
          onSkip={(id) => {
            library.skipGroup(id);
            notify('Group skipped');
          }}
          onUndo={undo}
          onBack={() => setMode('swipe')}
        />
      );
    }
    return (
      <SwipeScreen
        items={scoped}
        decisions={session.decisions}
        canUndo={session.history.length > 0}
        sourceName={sourceName}
        onDecide={decideCurrent}
        onUndo={undo}
        onOpen={open}
        onReview={() => setMode('review')}
      />
    );
  };

  return (
    <div className="app meadow" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <header className="apphead">
        <div className="brand">
          <span className="brandmark">
            <img src={brandmark} alt="" />
          </span>
          Sorta
        </div>
        <div className="topright">
          <span className="pill">
            <Icon name="shield" /> On device
          </span>
          <button className="iconbtn" title="Settings" onClick={() => setDialog({ type: 'about' })}>
            <Icon name="settings" />
          </button>
        </div>
      </header>
      <div className="shell">
        <aside className="side">
          <div className="eyebrow">Workspace</div>
          <nav className="nav">
            {NAV.map(([value, icon, label]) => (
              <button
                key={value}
                className={mode === value ? 'on' : ''}
                aria-current={mode === value ? 'page' : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMode(value)}
              >
                <Icon name={icon} />
                {label}
                {value === 'review' && pending.length > 0 && (
                  <span className="count">{pending.length}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="eyebrow">Data source</div>
          <div className="sourcebox">
            <button className="sourcebtn" onClick={() => setDialog({ type: 'source' })}>
              <Icon name="folder" />
              <span>{folder?.name ?? 'All folders'}</span>
              <Icon name="chev" />
            </button>
            <label className="filterlabel" htmlFor="kind">
              File type
            </label>
            <select
              id="kind"
              className="filter"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as KindFilter);
                e.target.blur();
              }}
            >
              {KIND_FILTERS.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </div>
          <div className="sidefoot">
            <b>Private by design.</b>
            <br />
            Your files stay yours.
          </div>
        </aside>
        <section className="main">{main()}</section>
        <aside className="aside">
          <div className="summary">
            <h3>This session</h3>
            <div className="bigstat">
              {`${amount} `}
              <small>{unit}</small>
            </div>
            <div className="statcaption">Potential space to free</div>
            <div className="statrow">
              <span>Kept</span>
              <b>{stats.keep}</b>
            </div>
            <div className="statrow">
              <span>To remove</span>
              <b>{stats.remove}</b>
            </div>
            <div className="statrow">
              <span>Skipped</span>
              <b>{stats.skip}</b>
            </div>
            <button className="primary" onClick={() => setMode('review')}>
              Review queue <Icon name="chev" />
            </button>
          </div>
          <div className="safe">
            <Icon name="shield" />
            <span>
              Decide now, delete later.
              <br />
              Every removal needs confirmation.
            </span>
          </div>
        </aside>
      </div>
      <footer className="footer">
        <span>
          {`●\u00a0\u00a0 ${folder?.name ?? 'Local library'} \u00a0 / \u00a0 ${
            loading ? `scanning… ${library.scanned}` : scoped.length
          } files`}
        </span>
        <span>Less clutter. More clarity.</span>
      </footer>

      {dialog?.type === 'source' && (
        <SourceDialog
          folders={folders}
          folderId={scopeId}
          onSelect={(id) => {
            setFolderId(id);
            close();
          }}
          onAdd={addFolder}
          onClose={close}
        />
      )}
      {dialog?.type === 'preview' && (
        <PreviewDialog item={dialog.item} source={sourceName(dialog.item)} onClose={close} />
      )}
      {dialog?.type === 'confirm' && (
        <ConfirmDialog
          count={pending.length}
          bytes={stats.removeBytes}
          onConfirm={confirmRemoval}
          onClose={close}
        />
      )}
      {dialog?.type === 'about' && (
        <AboutDialog
          onReset={() => {
            close();
            setTrashedCount(0);
            setMode('swipe');
            void library.reset();
          }}
          onClose={close}
        />
      )}
      {library.message && (
        <div className="toast" role="status">
          {library.message}
        </div>
      )}
    </div>
  );
}
