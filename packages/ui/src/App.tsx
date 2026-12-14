import {
  coveredIds,
  currentGroup,
  folderContents,
  holdsKeptFile,
  itemsInScope,
  matchesKind,
  nextUndecided,
  sessionStats,
  unpackedQueue,
  type DataItem,
  type Decision,
  type KindFilter,
} from '@sorta/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppChoice, Blocker, Listing, RemovalResult } from './api';
import { Icon } from './components/Icon';
import { MobileMenu } from './components/MobileMenu';
import type { Mode } from './components/NavButtons';
import { SessionSummary } from './components/SessionSummary';
import { Sidebar } from './components/Sidebar';
import brandmark from './design/assets/brandmark.png';
import { AddFolderDialog } from './dialogs/AddFolderDialog';
import { CloudFilesDialog } from './dialogs/CloudFilesDialog';
import { CompareDialog } from './dialogs/CompareDialog';
import { FiltersDialog, NO_FILTERS, type Filters } from './dialogs/FiltersDialog';
import { FolderFilterDialog } from './dialogs/FolderFilterDialog';
import { GroupsDialog } from './dialogs/GroupsDialog';
import { InspectorDialog } from './dialogs/InspectorDialog';
import { OpenWithDialog } from './dialogs/OpenWithDialog';
import { PreviewDialog } from './dialogs/PreviewDialog';
import {
  CancelPlanDialog,
  ConfirmDialog,
  RemovingDialog,
  ResultsDialog,
} from './dialogs/RemovalDialogs';
import { SettingsDialog } from './dialogs/SettingsDialog';
import { SourcesDialog } from './dialogs/SourcesDialog';
import { useFileDrop } from './hooks/useFileDrop';
import { useFitMedia } from './hooks/useFitMedia';
import { useLibrary } from './hooks/useLibrary';
import { useSimilarGroups } from './hooks/useSimilarGroups';
import { isContainer } from './lib/labels';
import { JobScreen } from './screens/JobScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { SimilarScreen } from './screens/SimilarScreen';
import { SwipeScreen } from './screens/SwipeScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';

type Dialog =
  | { type: 'sources' | 'settings' | 'filters' | 'compare' | 'groups' }
  | { type: 'add'; fromSources: boolean }
  | { type: 'reviewFolders' | 'cancelPlan' | 'removing' | 'results' }
  | { type: 'confirm'; blocked: Blocker[] }
  /** The item shown last; a folder's contents can be opened one after another. */
  | { type: 'preview'; trail: DataItem[] }
  | { type: 'openWith'; trail: DataItem[]; apps: AppChoice[] }
  | { type: 'inspect'; listing: Listing | null | undefined };

const DARK_KEY = 'sorta.dark';
const MB = 1024 * 1024;

/**
 * A mouse click must not leave focus on a button: Space would press that button
 * again instead of skipping. Keyboard focus is unaffected.
 */
function ignoreMouseFocus(e: React.MouseEvent) {
  if (!(e.target as Element).closest('button')) return;
  e.preventDefault();
  const focused = document.activeElement as HTMLElement | null;
  if (focused?.tagName === 'BUTTON' && !focused.closest('.modal')) focused.blur();
}

const TOASTS: Record<Decision, string> = {
  keep: 'Kept',
  remove: 'Marked for removal',
  skip: 'Skipped for later',
};

export function App() {
  // Set on a phone, which gets the design's mobile layout.
  const device = window.sorta.device;
  const library = useLibrary();
  const { folders, items, session, scanning, decide, undo, notify } = library;
  const [mode, setMode] = useState<Mode>('swipe');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [kind, setKind] = useState<KindFilter>('All files');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dark, setDark] = useState(() => localStorage.getItem(DARK_KEY) === '1');
  const [focusedGroup, setFocusedGroup] = useState<string>();
  const [picked, setPicked] = useState<{ groupId: string; ids: ReadonlySet<string> }>();
  const [reviewKind, setReviewKind] = useState<KindFilter>('All files');
  const [reviewFolderId, setReviewFolderId] = useState<string | null>(null);
  const [reviewPicks, setReviewPicks] = useState<ReadonlySet<string>>(new Set());
  const [results, setResults] = useState<RemovalResult[]>([]);
  const [trashedCount, setTrashedCount] = useState(0);
  const [removal, setRemoval] = useState({ done: 0, total: 0 });
  const app = useRef<HTMLDivElement>(null);
  const inspection = useRef(0);

  useFitMedia(app);
  // A folder holds files kept only in the cloud (Mac): asked once per folder and
  // run, after its scan and when nothing else is open. Closing leaves them out for now.
  const [cloudAsked, setCloudAsked] = useState<ReadonlySet<string>>(new Set());
  const cloudQuestion =
    dialog === null && !library.scanning
      ? library.folders.find((f) => f.cloudOnly && !cloudAsked.has(f.id))
      : undefined;
  const dismissCloud = (id: string) => setCloudAsked((asked) => new Set(asked).add(id));
  // A video on the card must not keep sounding behind a dialog.
  const dialogOpen = dialog !== null || cloudQuestion !== undefined;
  useEffect(() => {
    if (!dialogOpen) return;
    app.current?.querySelectorAll<HTMLVideoElement>('.shell video').forEach((v) => v.pause());
  }, [dialogOpen]);
  useEffect(() => window.sorta.onRemovalProgress((done, total) => setRemoval({ done, total })), []);

  useEffect(() => (device ?? window.sorta).setDark?.(dark), [device, dark]);

  // A folder that was removed is no longer a valid selection.
  const folder = folders.find((f) => f.id === folderId);
  const scopeId = folder ? folder.id : null;
  const shallow = useMemo(
    () => new Set(folders.filter((f) => !f.subfolders).map((f) => f.id)),
    [folders],
  );
  const scoped = useMemo(
    () =>
      itemsInScope(items, {
        folderId: scopeId,
        kind,
        sort: filters.sort,
        minBytes: filters.minSize * MB,
        // Local midnight, not UTC.
        modifiedFromMs: filters.modifiedAfter
          ? new Date(`${filters.modifiedAfter}T00:00`).getTime()
          : undefined,
        shallowFolderIds: shallow,
      }),
    [items, shallow, scopeId, kind, filters],
  );
  // Files inside a folder that is leaving need no decision of their own.
  const covered = useMemo(() => coveredIds(items, session.decisions), [items, session.decisions]);
  const visible = useMemo(() => scoped.filter((i) => !covered.has(i.id)), [scoped, covered]);
  const comparable = useMemo(() => scoped.filter((i) => i.kind !== 'folder'), [scoped]);
  const similar = useSimilarGroups(comparable, mode === 'similar' && !scanning);
  const visibleIds = useMemo(() => new Set(visible.map((i) => i.id)), [visible]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  // Swipe goes one level at a time; a source without subfolders has nothing to unpack.
  const queue = useMemo(() => {
    const unpacked = session.unpackedIds.filter((id) => {
      const item = byId.get(id);
      return item && !shallow.has(item.folderId);
    });
    return unpackedQueue(visible, items, new Set(unpacked));
  }, [visible, items, byId, shallow, session.unpackedIds]);
  const view = currentGroup(similar.groups, session, visibleIds, focusedGroup);
  const members = view.memberIds.map((id) => byId.get(id)!);
  const defaultSelection = () => {
    const suggested = view.group?.suggestedKeepId;
    if (suggested === undefined) return [];
    return [view.memberIds.includes(suggested) ? suggested : view.memberIds[0]!];
  };
  const selection = new Set(
    view.group && picked?.groupId === view.group.id
      ? view.memberIds.filter((id) => picked.ids.has(id))
      : defaultSelection(),
  );

  const pending = useMemo(
    () => items.filter((item) => session.decisions[item.id] === 'remove'),
    [items, session.decisions],
  );
  const stats = useMemo(() => sessionStats(items, session.decisions), [items, session.decisions]);
  const reviewFolder = folders.find((f) => f.id === reviewFolderId);
  const shown = pending.filter(
    (item) =>
      matchesKind(item.kind, reviewKind) && (!reviewFolder || item.folderId === reviewFolder.id),
  );
  const reviewSelection = new Set(shown.filter((i) => reviewPicks.has(i.id)).map((i) => i.id));

  const names = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);
  const sourceName = (item: DataItem) => names.get(item.folderId) ?? '';
  const close = () => setDialog(null);

  const inspect = (request: () => Promise<Listing | null>, keepOnCancel = false) => {
    const turn = ++inspection.current;
    if (!keepOnCancel) setDialog({ type: 'inspect', listing: undefined });
    void request().then((listing) => {
      // A newer request, or a closed dialog, wins.
      if (turn !== inspection.current || (keepOnCancel && !listing)) return;
      if (!listing) {
        notify('This item is no longer there');
        return close();
      }
      setDialog((current) =>
        current?.type === 'inspect' ? { type: 'inspect', listing } : current,
      );
    });
  };

  const open = (item: DataItem) => {
    if (isContainer(item) && item.kind !== 'folder') {
      inspect(() => window.sorta.inspectItem(item.id));
    } else {
      setDialog({ type: 'preview', trail: [item] });
    }
  };

  const unpacker = (item: DataItem) => {
    if (item.kind !== 'folder' || shallow.has(item.folderId)) return undefined;
    if (!folderContents(item, items).length) return undefined;
    return () => {
      library.unpack(item.id);
      notify(`Unpacked ${item.name}`);
    };
  };

  const chooseApp = async (trail: DataItem[]) => {
    const answer = await window.sorta
      .openWithApps(trail.at(-1)!.id)
      .catch(() => ({ problem: 'Could not list your applications' }));
    if ('problem' in answer) return notify(answer.problem);
    setDialog({ type: 'openWith', trail, apps: answer.apps });
  };

  const openWith = async (trail: DataItem[], app: AppChoice) => {
    setDialog({ type: 'preview', trail });
    const problem = await window.sorta.openWith(trail.at(-1)!.id, app.id);
    notify(problem ?? `Opening in ${app.name}`);
  };

  const decideCurrent = (decision: Decision) => {
    const item = nextUndecided(queue, session.decisions);
    if (scanning || !item) return;
    if (decision === 'remove' && item.partial) {
      return notify(
        device
          ? 'Android cannot move a folder to Trash. Unpack it instead.'
          : 'This folder holds hidden files or links. Unpack it instead.',
      );
    }
    decide([[item.id, decision]]);
    notify(decision === 'keep' ? `${TOASTS.keep} ${item.name}` : TOASTS[decision]);
  };

  const addFolder = async (request = () => window.sorta.addFolder()) => {
    close();
    const added = await library.addFolder(request);
    if (added) setFolderId(added);
  };
  // A phone first asks what kind of folder to add.
  const chooseFolder = (fromSources = false) => {
    if (device) setDialog({ type: 'add', fromSources });
    else void addFolder();
  };

  const dragging = useFileDrop((files) => {
    for (const file of files) void addFolder(() => window.sorta.addDroppedFolder(file));
  });

  const rescan = async (id?: string) => {
    close();
    await library.rescan(id);
    similar.compareAgain();
  };

  const toggleSelection = (id: string) => {
    if (!view.group) return;
    const ids = new Set(selection);
    if (!ids.delete(id)) ids.add(id);
    setPicked({ groupId: view.group.id, ids });
  };

  const resolveGroup = (keepAll: boolean) => {
    decide(members.map((m) => [m.id, keepAll || selection.has(m.id) ? 'keep' : 'remove'] as const));
    // Keeping none is allowed, so say what it did; Review still has to confirm.
    notify(
      keepAll || selection.size
        ? 'Group decisions saved'
        : `${members.length} files marked for removal`,
    );
  };

  const askConfirm = async () => {
    const blocked = await window.sorta.preflight(pending.map((item) => item.id));
    setDialog({ type: 'confirm', blocked });
  };

  const allowAllFiles = async () => {
    await device?.requestAllFiles();
    await askConfirm();
  };

  const confirmRemoval = async () => {
    setRemoval({ done: 0, total: pending.length });
    setDialog({ type: 'removing' });
    const outcome = await library.confirmRemoval(pending.map((item) => item.id));
    if (!outcome) return close();
    setResults(outcome);
    setTrashedCount((count) => count + outcome.filter((r) => r.status === 'success').length);
    setDialog({ type: 'results' });
  };

  const replaceResult = (next: RemovalResult) =>
    setResults((all) => all.map((r) => (r.itemId === next.itemId ? next : r)));

  const retry = async (result: RemovalResult) => {
    if (result.status === 'changed') {
      // Its decision was already dropped, so it is waiting to be reviewed again.
      return replaceResult({
        ...result,
        message: 'Returned to review queue. Scan again before removing.',
      });
    }
    const [next] = (await library.confirmRemoval([result.itemId])) ?? [];
    if (!next) return;
    if (next.status === 'success') setTrashedCount((count) => count + 1);
    replaceResult(next);
  };

  const unmark = (targets: DataItem[], message: string) => {
    if (!targets.length) return;
    decide(targets.map((item) => [item.id, null] as const));
    setReviewPicks(new Set());
    notify(message);
  };

  const openTrash = async () => {
    if (await window.sorta.openTrash()) return;
    notify(
      device
        ? 'Open your Photos or Files app to see the Trash'
        : 'Open your file manager to see the Trash',
    );
  };

  const openElsewhere = async (trail: DataItem[]) => {
    if (!device) return chooseApp(trail);
    const problem = await device.openExternally(trail.at(-1)!.id);
    if (problem) notify(problem);
  };

  // Android's back closes what is open, then returns to Swipe, then leaves.
  const back = () => {
    const menu = app.current?.querySelector('[aria-haspopup][aria-expanded="true"]');
    if (menu) {
      const target = document.activeElement ?? menu;
      return target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    if (dialog) {
      if (dialog.type === 'removing') return;
      if (dialog.type === 'add' && dialog.fromSources) return setDialog({ type: 'sources' });
      if (dialog.type === 'preview' && dialog.trail.length > 1) {
        return setDialog({ type: 'preview', trail: dialog.trail.slice(0, -1) });
      }
      return close();
    }
    if (mode !== 'swipe') return setMode('swipe');
    device?.exit();
  };
  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  });
  useEffect(() => device?.onBack(() => backRef.current()), [device]);

  const resetSession = () => {
    close();
    setMode('swipe');
    setKind('All files');
    setFilters(NO_FILTERS);
    setReviewKind('All files');
    setReviewFolderId(null);
    setReviewPicks(new Set());
    setPicked(undefined);
    setFocusedGroup(undefined);
    setResults([]);
    setTrashedCount(0);
    void library.resetSession();
  };

  const clearCache = async () => {
    await window.sorta.clearCache();
    notify('Cache cleared');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (cloudQuestion) dismissCloud(cloudQuestion.id);
        else if (dialog?.type !== 'removing') close();
        return;
      }
      const tag = document.activeElement?.tagName ?? '';
      if (dialogOpen || e.repeat || ['SELECT', 'INPUT', 'VIDEO', 'AUDIO'].includes(tag)) return;
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        return undo();
      }
      if (mode !== 'swipe' || e.ctrlKey || e.metaKey || e.altKey) return;
      // A focused button keeps its own Space and Enter.
      if ((e.code === 'Space' || e.key === 'Enter') && tag === 'BUTTON') return;
      const item = nextUndecided(queue, session.decisions);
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

  const main = () => {
    if (mode !== 'review') {
      if (scanning) {
        return (
          <JobScreen
            type="scan"
            done={library.scan.found}
            total={library.scan.total}
            onCancel={() => {
              void window.sorta.cancelScan();
              notify('Operation cancelled');
            }}
          />
        );
      }
      if (folders.length === 0) return <WelcomeScreen onChooseFolder={() => chooseFolder()} />;
    }
    if (mode === 'review') {
      return (
        <ReviewScreen
          pending={pending}
          shown={shown}
          bytes={stats.removeBytes}
          selected={reviewSelection}
          kind={reviewKind}
          folderName={reviewFolder?.name ?? 'All folders'}
          trashedCount={trashedCount}
          hasResults={results.length > 0}
          busy={dialog?.type === 'removing'}
          sourceName={sourceName}
          warning={(item) =>
            item.kind === 'folder' && holdsKeptFile(item, items, session.decisions)
              ? 'Contains kept files'
              : null
          }
          onKind={(value) => {
            setReviewKind(value);
            setReviewPicks(new Set());
          }}
          onFolders={() => setDialog({ type: 'reviewFolders' })}
          onSelect={(id, on) => {
            const next = new Set(reviewSelection);
            if (on) next.add(id);
            else next.delete(id);
            setReviewPicks(next);
          }}
          onSelectAll={() =>
            setReviewPicks(
              new Set(reviewSelection.size === shown.length ? [] : shown.map((i) => i.id)),
            )
          }
          onUnmarkSelected={() =>
            unmark(
              shown.filter((i) => reviewSelection.has(i.id)),
              'Selected files returned to queue',
            )
          }
          onUnmark={(item) => unmark([item], 'Returned to queue')}
          onCancelPlan={() => setDialog({ type: 'cancelPlan' })}
          onOpen={open}
          onBack={() => setMode('swipe')}
          onConfirm={() => void askConfirm()}
          onOpenTrash={() => void openTrash()}
          onResults={() => setDialog({ type: 'results' })}
        />
      );
    }
    if (mode === 'similar') {
      if (similar.computing) {
        return (
          <JobScreen
            type="compare"
            done={similar.progress?.done ?? 0}
            total={similar.progress?.total ?? 0}
            onCancel={() => {
              setMode('swipe');
              notify('Operation cancelled');
            }}
          />
        );
      }
      return (
        <SimilarScreen
          view={view}
          members={members}
          selection={selection}
          failed={similar.failed}
          canUndo={session.history.length > 0}
          onToggle={toggleSelection}
          onKeepAll={() => resolveGroup(true)}
          onKeepSelected={() => resolveGroup(false)}
          onSkip={() => {
            if (!view.group) return;
            setFocusedGroup(undefined);
            library.skipGroup(view.group.id);
            notify('Group skipped');
          }}
          onUndo={undo}
          onBack={() => setMode('swipe')}
          onCompare={() => setDialog({ type: 'compare' })}
          onGroups={() => setDialog({ type: 'groups' })}
          onRescan={() => void rescan()}
        />
      );
    }
    return (
      <SwipeScreen
        items={queue}
        decisions={session.decisions}
        stats={stats}
        canUndo={session.history.length > 0}
        sourceName={sourceName}
        onDecide={decideCurrent}
        onUndo={undo}
        onOpen={open}
        unpacker={unpacker}
        onReview={() => setMode('review')}
        onRevisit={(skipped) => {
          if (!skipped.length) return;
          decide(skipped.map((item) => [item.id, null] as const));
          notify('Skipped files returned to queue');
        }}
      />
    );
  };

  return (
    <div
      ref={app}
      className={['app meadow', device && 'mobile', dark && 'dark'].filter(Boolean).join(' ')}
      onMouseDown={ignoreMouseFocus}
    >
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
          {device ? (
            <>
              <button
                className="iconbtn undobtn"
                title="Undo"
                aria-label="Undo"
                disabled={!session.history.length}
                onClick={undo}
              >
                <Icon name="undo" />
              </button>
              <MobileMenu
                mode={mode}
                pendingCount={pending.length}
                folderName={folder?.name ?? null}
                kind={kind}
                onMode={setMode}
                onSources={() => setDialog({ type: 'sources' })}
                onKind={setKind}
                onFilters={() => setDialog({ type: 'filters' })}
                onSettings={() => setDialog({ type: 'settings' })}
              />
            </>
          ) : (
            <button
              className="iconbtn"
              title="Settings"
              aria-label="Settings"
              onClick={() => setDialog({ type: 'settings' })}
            >
              <Icon name="settings" />
            </button>
          )}
        </div>
      </header>
      <div className="shell">
        <Sidebar
          mode={mode}
          pendingCount={pending.length}
          folderName={folder?.name ?? 'All folders'}
          kind={kind}
          onMode={setMode}
          onSources={() => setDialog({ type: 'sources' })}
          onKind={setKind}
          onFilters={() => setDialog({ type: 'filters' })}
        />
        <section className="main">{main()}</section>
        <SessionSummary stats={stats} onReview={() => setMode('review')} />
      </div>
      <footer className="footer">
        <span>
          {`●\u00a0\u00a0 ${folder?.name ?? 'Local library'} \u00a0 / \u00a0 ${
            scanning ? `scanning… ${library.scan.found}` : scoped.length
          } files`}
        </span>
        <span>Less clutter. More clarity.</span>
      </footer>

      {dialog?.type === 'sources' && (
        <SourcesDialog
          folders={folders}
          items={items}
          folderId={scopeId}
          onSelect={(id) => {
            setFolderId(id);
            close();
          }}
          onSubfolders={library.setSubfolders}
          onRescan={(id) => void rescan(id)}
          onRemove={(id) => void library.removeFolder(id)}
          onAdd={() => chooseFolder(true)}
          onInspect={() => setDialog({ type: 'inspect', listing: null })}
          onClose={close}
        />
      )}
      {dialog?.type === 'add' && device && (
        <AddFolderDialog
          device={device}
          onLibrary={(albumId) => void addFolder(() => device.addLibrary(albumId))}
          onFolder={() => void addFolder()}
          onBack={dialog.fromSources ? () => setDialog({ type: 'sources' }) : undefined}
          onClose={close}
        />
      )}
      {dialog?.type === 'preview' && (
        <PreviewDialog
          trail={dialog.trail}
          items={items}
          sourceName={sourceName}
          onTrail={(trail) => setDialog({ type: 'preview', trail })}
          onShowInFolder={(item) =>
            void window.sorta.showInFolder(item.id).then((shownIt) => {
              if (shownIt) return;
              notify(
                device ? 'Open your Files app to find this file' : 'This file is no longer there',
              );
            })
          }
          onOpenWith={() => void openElsewhere(dialog.trail)}
          onStructure={(item) => inspect(() => window.sorta.inspectItem(item.id))}
          onClose={close}
        />
      )}
      {dialog?.type === 'openWith' && (
        <OpenWithDialog
          apps={dialog.apps}
          onChoose={(app) => void openWith(dialog.trail, app)}
          onClose={() => setDialog({ type: 'preview', trail: dialog.trail })}
        />
      )}
      {dialog?.type === 'inspect' && (
        <InspectorDialog
          key={dialog.listing?.name ?? ''}
          listing={dialog.listing}
          onPick={(type) => inspect(() => window.sorta.inspectPick(type), true)}
          onClose={close}
        />
      )}
      {dialog?.type === 'compare' && view.group && (
        <CompareDialog
          items={members.slice(0, 2)}
          selection={selection}
          onToggle={toggleSelection}
          onClose={close}
        />
      )}
      {dialog?.type === 'groups' && (
        <GroupsDialog
          groups={similar.groups
            .map((group, index) => ({
              group,
              number: index + 1,
              size: group.memberIds.filter((id) => visibleIds.has(id) && !session.decisions[id])
                .length,
            }))
            .filter((entry) => entry.size >= 2)}
          onJump={(groupId) => {
            setFocusedGroup(groupId);
            setPicked({ groupId, ids: new Set() });
            close();
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'reviewFolders' && (
        <FolderFilterDialog
          folders={folders}
          onSelect={(id) => {
            setReviewFolderId(id);
            setReviewPicks(new Set());
            close();
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'filters' && (
        <FiltersDialog
          filters={filters}
          onApply={(next) => {
            setFilters(next);
            close();
          }}
          onReset={() => {
            setFilters(NO_FILTERS);
            setKind('All files');
            close();
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'confirm' && (
        <ConfirmDialog
          count={pending.length}
          folders={pending.filter((item) => item.kind === 'folder').length}
          bytes={stats.removeBytes}
          blocked={dialog.blocked}
          onAllow={device ? () => void allowAllFiles() : undefined}
          onConfirm={() => void confirmRemoval()}
          onClose={close}
        />
      )}
      {dialog?.type === 'removing' && <RemovingDialog {...removal} />}
      {dialog?.type === 'results' && (
        <ResultsDialog
          results={results}
          onRetry={(result) => void retry(result)}
          onOpenTrash={() => void openTrash()}
          onClose={close}
        />
      )}
      {dialog?.type === 'cancelPlan' && (
        <CancelPlanDialog
          count={pending.length}
          onConfirm={() => {
            close();
            unmark(pending, 'Removal plan cancelled');
          }}
          onClose={close}
        />
      )}
      {cloudQuestion?.cloudOnly && (
        <CloudFilesDialog
          folder={cloudQuestion}
          count={cloudQuestion.cloudOnly}
          onAnswer={(download) => {
            dismissCloud(cloudQuestion.id);
            void library.setCloudFiles(cloudQuestion.id, download);
          }}
          onClose={() => dismissCloud(cloudQuestion.id)}
        />
      )}
      {dialog?.type === 'settings' && (
        <SettingsDialog
          dark={dark}
          onDark={(value) => {
            localStorage.setItem(DARK_KEY, value ? '1' : '0');
            setDark(value);
          }}
          onManageSources={() => setDialog({ type: 'sources' })}
          onResetSession={resetSession}
          onClearCache={() => void clearCache()}
          onClose={close}
        />
      )}
      {dragging && (
        <div className="drop-layer">
          <div>
            <h2>Drop to add a folder</h2>
            <p>Sorta only looks inside folders you add.</p>
          </div>
        </div>
      )}
      {library.message && (
        <div className="toast" role="status">
          {library.message}
        </div>
      )}
    </div>
  );
}
