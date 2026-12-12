import { formatDate, formatSize, type DataItem, type Decision } from '@sorta/core';
import { useEffect, useRef } from 'react';
import { Icon } from './Icon';
import { NextCard } from './NextCard';
import { Preview } from './Preview';

/** Steepest lean of a dragged card, in degrees. */
const MAX_TILT = 10;
const LEAVE_MS = 180;

interface Props {
  item: DataItem;
  /** Shown underneath while this card is dragged away. */
  next?: DataItem;
  source: string;
  onDecide: (decision: Decision) => void;
  onOpen: () => void;
}

const tilt = (dx: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, dx / 20));

/** Drag thresholds are the prototype's. */
export function SwipeCard({ item, next, source, onDecide, onOpen }: Props) {
  const deck = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, start: 0, dx: 0 });
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Decided some other way while flying off: that decision must not be applied
  // to whichever file is on top by then.
  useEffect(() => () => clearTimeout(leaving.current), []);

  const threshold = () => Math.min(90, card.current!.offsetWidth * 0.24);

  /** How far the card underneath has come forward, 0 to 1. */
  const reveal = (share: number) => {
    deck.current!.style.setProperty('--reveal', String(share));
    deck.current!.classList.toggle('revealing', share > 0);
  };

  const down = (e: React.PointerEvent) => {
    if (leaving.current) return;
    if ((e.target as Element).closest('button') || e.button !== 0) return;
    e.preventDefault();
    drag.current = { active: true, start: e.clientX, dx: 0 };
    card.current!.setPointerCapture(e.pointerId);
    card.current!.classList.add('dragging');
  };

  const move = (e: React.PointerEvent) => {
    const state = drag.current;
    if (!state.active) return;
    state.dx = e.clientX - state.start;
    card.current!.style.transform = `translateX(${state.dx}px) rotate(${tilt(state.dx)}deg)`;
    stamp.current!.textContent = state.dx < 0 ? 'REMOVE' : 'KEEP';
    stamp.current!.className = `stamp ${state.dx < 0 ? 'remove' : 'keep'}`;
    stamp.current!.style.opacity = String(Math.min(Math.abs(state.dx) / 80, 1));
    reveal(Math.min(Math.abs(state.dx) / threshold(), 1));
  };

  const end = (cancelled: boolean) => {
    const state = drag.current;
    if (!state.active) return;
    state.active = false;
    card.current!.classList.remove('dragging');
    if (cancelled || Math.abs(state.dx) <= threshold()) {
      card.current!.style.transform = '';
      stamp.current!.style.opacity = '0';
      reveal(0);
      return;
    }
    const decision = state.dx < 0 ? 'remove' : 'keep';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return onDecide(decision);
    const away = Math.sign(state.dx) * window.innerWidth;
    card.current!.classList.add('leaving');
    card.current!.style.transform = `translateX(${away}px) rotate(${tilt(state.dx)}deg)`;
    reveal(1);
    leaving.current = setTimeout(() => onDecide(decision), LEAVE_MS);
  };

  return (
    <div ref={deck} className="deck">
      {next && <NextCard key={next.id} item={next} />}
      <div
        ref={card}
        className="filecard"
        aria-label="Swipe file card"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => end(false)}
        onPointerCancel={() => end(true)}
      >
        <Preview item={item} onExpand={onOpen} />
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
            onClick={onOpen}
          >
            <Icon name="info" />
          </button>
        </div>
      </div>
    </div>
  );
}
