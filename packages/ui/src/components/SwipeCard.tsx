import { formatDate, formatSize, type DataItem, type Decision } from '@sorta/core';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { fitDeck } from '../hooks/useFitMedia';
import { Icon } from './Icon';
import { Preview } from './Preview';

/** Steepest lean of a dragged card, in degrees. */
const MAX_TILT = 10;
/** The card flies off while the next one finishes coming forward. */
const LEAVE_MS = 260;
/** Drag distance, in decision thresholds, over which the next card comes forward. */
const REVEAL_OVER = 2.4;

interface CardEvents {
  onDecide: (decision: Decision) => void;
  onOpen: (item: DataItem) => void;
  /** How to unpack a folder that has something inside to show. */
  unpacker?: (item: DataItem) => (() => void) | undefined;
}

interface DeckProps extends CardEvents {
  current: DataItem;
  next?: DataItem;
  sourceName: (item: DataItem) => string;
}

/** How far the card underneath has come forward, 0 to 1. */
function reveal(deck: HTMLElement, share: number): void {
  deck.style.setProperty('--reveal', String(share));
  deck.classList.toggle('revealing', share > 0);
}

/**
 * The top card and, under it, the next one as it will look: when the top card
 * leaves, that same element takes its place, so nothing reloads or resizes.
 */
export function SwipeDeck({ current, next, sourceName, ...events }: DeckProps) {
  const deck = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    reveal(deck.current!, 0);
    deck.current!.classList.remove('tracking');
    // Before painting, so the new top card never shows at the old card's size.
    fitDeck(deck.current!);
  }, [current.id, next?.id]);

  return (
    <div ref={deck} className="deck">
      {[next, current].map(
        (item) =>
          item && (
            <SwipeCard
              key={item.id}
              deck={deck}
              item={item}
              under={item.id !== current.id}
              source={sourceName(item)}
              {...events}
            />
          ),
      )}
    </div>
  );
}

interface CardProps extends CardEvents {
  deck: RefObject<HTMLDivElement | null>;
  item: DataItem;
  under: boolean;
  source: string;
}

const tilt = (dx: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, dx / 20));

/** Drag thresholds are the prototype's. */
function SwipeCard({ deck, item, under, source, onDecide, onOpen, unpacker }: CardProps) {
  const card = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, start: 0, dx: 0, past: false });
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Decided some other way while flying off: that decision must not be applied
  // to whichever file is on top by then.
  useEffect(() => () => clearTimeout(leaving.current), []);
  // Undo can push this card back underneath.
  useEffect(() => {
    if (!under) return;
    clearTimeout(leaving.current);
    leaving.current = undefined;
    drag.current.active = false;
    card.current!.style.transform = '';
    stamp.current!.style.opacity = '0';
  }, [under]);

  const threshold = () => Math.min(90, card.current!.offsetWidth * 0.24);

  const down = (e: React.PointerEvent) => {
    if (under || leaving.current) return;
    if ((e.target as Element).closest('button') || e.button !== 0) return;
    e.preventDefault();
    drag.current = { active: true, start: e.clientX, dx: 0, past: false };
    card.current!.setPointerCapture(e.pointerId);
    card.current!.classList.add('dragging');
    deck.current!.classList.add('tracking');
  };

  const move = (e: React.PointerEvent) => {
    const state = drag.current;
    if (!state.active) return;
    state.dx = e.clientX - state.start;
    const past = Math.abs(state.dx) > threshold();
    if (past !== state.past) {
      state.past = past;
      window.sorta.device?.haptic();
    }
    card.current!.style.transform = `translateX(${state.dx}px) rotate(${tilt(state.dx)}deg)`;
    stamp.current!.textContent = state.dx < 0 ? 'REMOVE' : 'KEEP';
    stamp.current!.className = `stamp ${state.dx < 0 ? 'remove' : 'keep'}`;
    stamp.current!.style.opacity = String(Math.min(Math.abs(state.dx) / 80, 1));
    reveal(deck.current!, Math.min(Math.abs(state.dx) / (threshold() * REVEAL_OVER), 1));
  };

  const end = (cancelled: boolean) => {
    const state = drag.current;
    if (!state.active) return;
    state.active = false;
    card.current!.classList.remove('dragging');
    deck.current!.classList.remove('tracking');
    const decision = state.dx < 0 ? 'remove' : 'keep';
    // A folder that cannot be moved whole comes back, and the app says why.
    const refused = decision === 'remove' && item.partial;
    if (cancelled || Math.abs(state.dx) <= threshold() || refused) {
      card.current!.style.transform = '';
      stamp.current!.style.opacity = '0';
      reveal(deck.current!, 0);
      if (refused && !cancelled) onDecide(decision);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onDecide(decision);
    const away = Math.sign(state.dx) * window.innerWidth;
    card.current!.classList.add('leaving');
    card.current!.style.transform = `translateX(${away}px) rotate(${tilt(state.dx)}deg)`;
    reveal(deck.current!, 1);
    leaving.current = setTimeout(() => onDecide(decision), LEAVE_MS);
  };

  return (
    <div
      ref={card}
      className={under ? 'filecard under' : 'filecard'}
      aria-label={under ? undefined : 'Swipe file card'}
      inert={under}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => end(false)}
      onPointerCancel={() => end(true)}
    >
      <Preview item={item} onExpand={() => onOpen(item)} onUnpack={unpacker?.(item)} />
      <div ref={stamp} className="stamp" />
      <div className="fileinfo">
        <div style={{ minWidth: 0 }}>
          <strong>{item.name}</strong>
          <small>{`${formatSize(item.size)} · ${formatDate(item.modifiedMs)} · ${source}`}</small>
        </div>
        <button
          className="iconbtn"
          aria-label="File information"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onOpen(item)}
        >
          <Icon name="info" />
        </button>
      </div>
    </div>
  );
}
