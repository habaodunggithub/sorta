import { nextUndecided, type DataItem, type Decision } from '@sorta/core';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';
import { SwipeCard } from '../components/SwipeCard';

interface Props {
  items: DataItem[];
  decisions: Record<string, Decision>;
  canUndo: boolean;
  sourceName: (item: DataItem) => string;
  onDecide: (decision: Decision) => void;
  onUndo: () => void;
  onOpen: (item: DataItem) => void;
  onReview: () => void;
}

/** Stop a mouse click from leaving focus behind, so Space keeps meaning Skip. */
export const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export function SwipeScreen(props: Props) {
  const { items, decisions, canUndo, onDecide, onUndo } = props;
  const current = nextUndecided(items, decisions);
  const done = items.filter((item) => decisions[item.id]).length;

  return (
    <>
      <Hero
        label="01 / Swipe mode"
        heading="Keep what matters."
        sub="One file. One simple decision."
        progress={`${done} / ${items.length}`}
      />
      <div className="progress">
        <i style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} />
      </div>
      {current ? (
        <>
          <SwipeCard
            key={current.id}
            item={current}
            source={props.sourceName(current)}
            onDecide={onDecide}
            onOpen={() => props.onOpen(current)}
          />
          <div className="actions" onMouseDown={keepFocus}>
            <button className="act remove" onClick={() => onDecide('remove')}>
              <Icon name="x" /> Remove
            </button>
            <button className="act undo" aria-label="Undo" onClick={onUndo} disabled={!canUndo}>
              <Icon name="undo" />
            </button>
            <button className="act keep" onClick={() => onDecide('keep')}>
              <Icon name="check" /> Keep
            </button>
          </div>
          <div className="hint" onMouseDown={keepFocus}>
            <span>← Remove · → Keep</span>
            <button className="linkbtn" onClick={() => onDecide('skip')}>
              Skip (Space)
            </button>
          </div>
        </>
      ) : (
        <Empty icon="check" title="All caught up." text="No more undecided files in this scope.">
          <button className="primary" onClick={props.onReview}>
            Review decisions <Icon name="chev" />
          </button>
          <button className="linkbtn" onClick={onUndo} disabled={!canUndo}>
            Undo last decision
          </button>
        </Empty>
      )}
    </>
  );
}
