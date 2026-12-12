import { formatDate, formatSize, type DataItem, type Decision } from '@sorta/core';
import { useRef } from 'react';
import { Icon } from './Icon';
import { Preview } from './Preview';

interface Props {
  item: DataItem;
  source: string;
  onDecide: (decision: Decision) => void;
  onOpen: () => void;
}

/** Drag behaviour and thresholds are the prototype's. */
export function SwipeCard({ item, source, onDecide, onOpen }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const drag = useRef({ active: false, start: 0, dx: 0 });

  const down = (e: React.PointerEvent) => {
    // A playing video has its own controls; dragging on them must not decide anything.
    if ((e.target as Element).closest('button, video[controls]') || e.button !== 0) return;
    e.preventDefault();
    drag.current = { active: true, start: e.clientX, dx: 0 };
    card.current!.setPointerCapture(e.pointerId);
    card.current!.classList.add('dragging');
  };

  const move = (e: React.PointerEvent) => {
    const state = drag.current;
    if (!state.active) return;
    state.dx = e.clientX - state.start;
    card.current!.style.transform = `translateX(${state.dx}px) rotate(${state.dx / 20}deg)`;
    stamp.current!.textContent = state.dx < 0 ? 'REMOVE' : 'KEEP';
    stamp.current!.className = `stamp ${state.dx < 0 ? 'remove' : 'keep'}`;
    stamp.current!.style.opacity = String(Math.min(Math.abs(state.dx) / 80, 1));
  };

  const end = (cancelled: boolean) => {
    const state = drag.current;
    if (!state.active) return;
    state.active = false;
    card.current!.classList.remove('dragging');
    if (!cancelled && Math.abs(state.dx) > Math.min(90, card.current!.offsetWidth * 0.24)) {
      onDecide(state.dx < 0 ? 'remove' : 'keep');
    } else {
      card.current!.style.transform = '';
      stamp.current!.style.opacity = '0';
    }
  };

  return (
    <div className="deck">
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
