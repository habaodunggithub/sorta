import {
  currentGroup,
  formatSize,
  type DataItem,
  type SessionState,
  type SimilarityGroup,
} from '@sorta/core';
import { useState } from 'react';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';
import type { Updates } from '../hooks/useLibrary';
import type { useSimilarGroups } from '../hooks/useSimilarGroups';

interface Props {
  items: DataItem[];
  session: SessionState;
  similar: ReturnType<typeof useSimilarGroups>;
  onResolve: (updates: Updates) => void;
  onSkip: (groupId: string) => void;
  onUndo: () => void;
  onBack: () => void;
}

export function SimilarScreen({ items, session, similar, ...actions }: Props) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const view = currentGroup(similar.groups, session, new Set(byId.keys()));
  const canUndo = session.history.length > 0;
  const hero = (
    <Hero
      label="02 / Similar mode"
      heading="Find the best."
      sub="Compare similar images side by side."
      progress={
        similar.computing
          ? undefined
          : `${Math.min(view.index + 1, view.total)} / ${view.total} groups`
      }
    />
  );

  if (similar.computing) {
    const { progress } = similar;
    return (
      <>
        {hero}
        <Empty
          icon="similar"
          title="Comparing files…"
          text={progress ? `${progress.done} / ${progress.total} images` : 'Reading your files.'}
        />
      </>
    );
  }

  return (
    <>
      {hero}
      {view.group ? (
        <Group
          key={view.group.id + view.memberIds.join()}
          group={view.group}
          members={view.memberIds.map((id) => byId.get(id)!)}
          canUndo={canUndo}
          {...actions}
        />
      ) : (
        <Empty
          icon="similar"
          title={similar.failed ? 'Comparison failed.' : 'No more groups.'}
          text="Try another folder or select Images / All files."
        >
          <button className="primary" onClick={actions.onBack}>
            Back to Swipe
          </button>
          <button className="linkbtn" onClick={actions.onUndo} disabled={!canUndo}>
            Undo last decision
          </button>
        </Empty>
      )}
    </>
  );
}

function Thumbnail({ item }: { item: DataItem }) {
  const url = window.sorta.fileUrl(item.id);
  if (item.kind === 'image') {
    return <img src={url} alt={item.name} draggable={false} decoding="async" loading="lazy" />;
  }
  if (item.kind === 'video') return <video src={`${url}#t=0.1`} preload="metadata" muted />;
  return (
    <span className="thumbfallback">
      <Icon name="file" />
    </span>
  );
}

interface GroupProps {
  group: SimilarityGroup;
  members: DataItem[];
  canUndo: boolean;
  onResolve: (updates: Updates) => void;
  onSkip: (groupId: string) => void;
  onUndo: () => void;
}

function Group({ group, members, canUndo, onResolve, onSkip, onUndo }: GroupProps) {
  const [selection, setSelection] = useState(() => {
    const suggested = members.some((m) => m.id === group.suggestedKeepId)
      ? group.suggestedKeepId
      : members[0]!.id;
    return new Set([suggested]);
  });

  const toggle = (id: string) => {
    const next = new Set(selection);
    if (!next.delete(id)) next.add(id);
    setSelection(next);
  };

  const resolve = (keepAll: boolean) =>
    onResolve(
      members.map((m) => [m.id, keepAll || selection.has(m.id) ? 'keep' : 'remove'] as const),
    );

  return (
    <>
      <div className="group">
        {members.map((item) => {
          const selected = selection.has(item.id);
          return (
            <button
              key={item.id}
              className={`similarcard ${selected ? 'selected' : ''}`}
              aria-pressed={selected}
              title={item.relativePath}
              onClick={() => toggle(item.id)}
            >
              <Thumbnail item={item} />
              <span className="check">{selected ? '✓' : '○'}</span>
              <div className="siminfo">
                <strong>{item.name}</strong>
                <small>{formatSize(item.size)}</small>
              </div>
            </button>
          );
        })}
      </div>
      <div className="groupnote">
        {members.length} {group.type === 'exact' ? 'identical files' : 'similar images'} ·{' '}
        {selection.size} selected to keep
      </div>
      <div className="actions groupactions">
        <button className="act remove" onClick={() => resolve(true)}>
          Keep all
        </button>
        <button className="act keep" onClick={() => resolve(false)} disabled={!selection.size}>
          <Icon name="check" /> Keep selected ({selection.size})
        </button>
      </div>
      <div className="hint">
        <button className="linkbtn" onClick={() => onSkip(group.id)}>
          Skip group
        </button>
        <button className="linkbtn" onClick={onUndo} disabled={!canUndo}>
          Undo
        </button>
      </div>
    </>
  );
}
