import { formatSize, type DataItem, type GroupView } from '@sorta/core';
import { LinkButton, Primary, Secondary } from '../components/Buttons';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';

interface Props {
  view: GroupView;
  members: DataItem[];
  selection: ReadonlySet<string>;
  failed: boolean;
  canUndo: boolean;
  onToggle: (id: string) => void;
  onKeepAll: () => void;
  onKeepSelected: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onBack: () => void;
  onCompare: () => void;
  onGroups: () => void;
  onRescan: () => void;
}

function Thumbnail({ item }: { item: DataItem }) {
  const url = window.sorta.fileUrl(item.id);
  if (item.kind === 'image') {
    return <img src={url} alt={item.name} draggable={false} decoding="async" />;
  }
  if (item.kind === 'video') return <video src={`${url}#t=0.1`} preload="metadata" muted />;
  return (
    <span className="thumbfallback">
      <Icon name="file" />
    </span>
  );
}

export function SimilarScreen({ view, members, selection, ...props }: Props) {
  const hero = (
    <Hero
      label="02 / Similar mode"
      heading="Find the best."
      sub="Compare similar images side by side."
      progress={`${Math.min(view.index + 1, view.total)} / ${view.total} groups`}
    />
  );
  const { group } = view;

  if (!group) {
    return (
      <>
        {hero}
        <Empty
          icon="similar"
          title={props.failed ? 'Comparison failed.' : 'No more groups.'}
          text="Try another folder or select Images / All files."
        >
          <Primary onClick={props.onBack}>Back to Swipe</Primary>
          <LinkButton onClick={props.onUndo} disabled={!props.canUndo}>
            Undo last decision
          </LinkButton>
        </Empty>
      </>
    );
  }

  const exact = group.type === 'exact';
  return (
    <>
      {hero}
      <div className="group-tools">
        <span className="pill">{exact ? 'Exact duplicates' : 'Near duplicates'}</span>
        <Secondary onClick={props.onCompare}>Compare 2 files</Secondary>
        <Secondary onClick={props.onGroups}>Find groups</Secondary>
        <Secondary onClick={props.onRescan}>Rescan</Secondary>
      </div>
      <div className="group" key={group.id}>
        {members.map((item) => {
          const selected = selection.has(item.id);
          return (
            <button
              key={item.id}
              className={`similarcard ${selected ? 'selected' : ''}`}
              aria-pressed={selected}
              title={item.relativePath}
              onClick={() => props.onToggle(item.id)}
            >
              <Thumbnail item={item} />
              {item.id === group.suggestedKeepId && <span className="suggested">Suggested</span>}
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
        {members.length} {exact ? 'identical files' : 'similar images'} · {selection.size} selected
        to keep
      </div>
      <div className="actions groupactions">
        <button className="act remove" onClick={props.onKeepAll}>
          Keep all
        </button>
        <button className="act keep" onClick={props.onKeepSelected} disabled={!selection.size}>
          <Icon name="check" /> Keep selected ({selection.size})
        </button>
      </div>
      <div className="hint">
        <button className="linkbtn" onClick={props.onSkip}>
          Skip group
        </button>
        <button className="linkbtn" onClick={props.onUndo} disabled={!props.canUndo}>
          Undo
        </button>
      </div>
    </>
  );
}
