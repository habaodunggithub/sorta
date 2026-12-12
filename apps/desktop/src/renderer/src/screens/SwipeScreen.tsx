import {
  nextUndecided,
  type DataItem,
  type Decision,
  type SessionState,
  type SessionStats,
} from '@sorta/core';
import { LinkButton, Primary, Secondary } from '../components/Buttons';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';
import { SummaryGrid } from '../components/SummaryGrid';
import { SwipeCard } from '../components/SwipeCard';

interface Props {
  items: DataItem[];
  decisions: SessionState['decisions'];
  stats: SessionStats;
  canUndo: boolean;
  sourceName: (item: DataItem) => string;
  onDecide: (decision: Decision) => void;
  onUndo: () => void;
  onOpen: (item: DataItem) => void;
  onReview: () => void;
  onRevisit: (items: DataItem[]) => void;
}

export function SwipeScreen(props: Props) {
  const { items, decisions, canUndo, onDecide, onUndo } = props;
  const current = nextUndecided(items, decisions);
  const done = items.filter((item) => decisions[item.id]).length;

  if (!current) {
    const skipped = items.filter((item) => decisions[item.id] === 'skip');
    return (
      <>
        <Hero
          label="01 / Swipe mode"
          heading="All caught up."
          sub="You have reviewed every file in this scope."
        />
        <Empty
          emblem
          icon="check"
          title="A little more room."
          text="Take another look at skipped files or review your removal plan."
        >
          <SummaryGrid stats={props.stats} />
          <div className="modal-actions">
            <Primary onClick={props.onReview}>Review decisions</Primary>
            <Secondary onClick={() => props.onRevisit(skipped)}>
              Revisit skipped ({skipped.length})
            </Secondary>
          </div>
          <LinkButton onClick={onUndo} disabled={!canUndo}>
            Undo last decision
          </LinkButton>
        </Empty>
      </>
    );
  }

  return (
    <>
      <Hero
        label="01 / Swipe mode"
        heading="Keep what matters."
        sub="One file. One simple decision."
        progress={`${done} / ${items.length}`}
      />
      <div className="progress">
        <i style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <SwipeCard
        key={current.id}
        item={current}
        source={props.sourceName(current)}
        onDecide={onDecide}
        onOpen={() => props.onOpen(current)}
      />
      <div className="actions">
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
      <div className="hint">
        <span>← Remove · → Keep</span>
        <button className="linkbtn" onClick={() => onDecide('skip')}>
          Skip (Space)
        </button>
      </div>
    </>
  );
}
