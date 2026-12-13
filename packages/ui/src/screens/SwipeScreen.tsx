import {
  nextUndecided,
  type DataItem,
  type Decision,
  type SessionState,
  type SessionStats,
} from '@sorta/core';
import { useEffect } from 'react';
import { LinkButton, Primary, Secondary } from '../components/Buttons';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';
import { SummaryGrid } from '../components/SummaryGrid';
import { SwipeDeck } from '../components/SwipeCard';

interface Props {
  items: DataItem[];
  decisions: SessionState['decisions'];
  stats: SessionStats;
  canUndo: boolean;
  sourceName: (item: DataItem) => string;
  onDecide: (decision: Decision) => void;
  onUndo: () => void;
  onOpen: (item: DataItem) => void;
  /** Undefined for an item that cannot be unpacked. */
  unpacker: (item: DataItem) => (() => void) | undefined;
  onReview: () => void;
  onRevisit: (items: DataItem[]) => void;
}

/** HEIC takes a moment to convert, so the next cards are asked for early. */
function usePrefetch(upcoming: DataItem[]) {
  const ids = upcoming.filter((item) => /^hei[cf]$/.test(item.ext)).map((item) => item.id);
  const key = ids.join();
  useEffect(() => {
    for (const id of key.split(',').filter(Boolean)) {
      void fetch(window.sorta.fileUrl(id))
        .then((response) => response.arrayBuffer())
        .catch(() => {});
    }
  }, [key]);
}

export function SwipeScreen(props: Props) {
  const { items, decisions, canUndo, onDecide, onUndo } = props;
  const phone = !!window.sorta.device;
  const current = nextUndecided(items, decisions);
  const done = items.filter((item) => decisions[item.id]).length;
  usePrefetch(items.filter((item) => !decisions[item.id]).slice(1, 3));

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
      <SwipeDeck
        current={current}
        next={items.filter((item) => !decisions[item.id])[1]}
        sourceName={props.sourceName}
        onDecide={onDecide}
        onOpen={props.onOpen}
        unpacker={props.unpacker}
      />
      {/* On a phone the swipe itself is Keep and Remove; Undo is at the top. */}
      {!phone && (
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
      )}
      <div className="hint">
        <span>{phone ? 'Swipe left to remove · right to keep' : '← Remove · → Keep'}</span>
        <button className="linkbtn" onClick={() => onDecide('skip')}>
          {phone ? 'Skip' : 'Skip (Space)'}
        </button>
      </div>
      {phone && (
        // A screen reader cannot swipe a card: it gets the two decisions as buttons.
        <div className="sronly">
          <button onClick={() => onDecide('remove')}>Remove this file</button>
          <button onClick={() => onDecide('keep')}>Keep this file</button>
        </div>
      )}
    </>
  );
}
