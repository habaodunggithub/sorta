import { KIND_FILTERS, type KindFilter } from '@sorta/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { KIND_ICONS } from '../lib/labels';
import { Icon } from './Icon';

interface Props {
  value: KindFilter;
  onChange: (value: KindFilter) => void;
}

/** Opens upwards when there is not enough room below, and shows the current choice. */
function place(button: HTMLElement, menu: HTMLElement): void {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - 18;
  const above = box.top - 18;
  const up = below < Math.min(380, menu.scrollHeight) && above > below;
  menu.style.top = up ? 'auto' : 'calc(100% + 12px)';
  menu.style.bottom = up ? 'calc(100% + 12px)' : 'auto';
  menu.style.maxHeight = `${Math.max(65, Math.min(440, up ? above : below))}px`;
  const selected = menu.querySelector<HTMLElement>('[aria-selected=true]');
  if (selected) {
    menu.scrollTop = Math.max(
      0,
      selected.offsetTop - menu.clientHeight / 2 + selected.offsetHeight / 2,
    );
  }
}

export function TypePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    place(button.current!, menu.current!);
    menu
      .current!.querySelector<HTMLElement>('[aria-selected=true]')
      ?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!root.current!.contains(e.target as Node)) setOpen(false);
    };
    const resize = () => place(button.current!, menu.current!);
    document.addEventListener('click', outside);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('click', outside);
      window.removeEventListener('resize', resize);
    };
  }, [open]);

  const keys = (e: React.KeyboardEvent) => {
    // Nothing typed in the menu may reach the shortcuts of the page.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      button.current!.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const options = [...menu.current!.querySelectorAll('button')];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? options.length - 1
          : (at + step + options.length) % options.length;
    options[next]!.focus();
  };

  return (
    <div className="filetype" ref={root}>
      <button
        ref={button}
        type="button"
        className="filter"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>{value}</span>
        <Icon name="chev" />
      </button>
      <div
        ref={menu}
        className="filter-menu"
        role="listbox"
        aria-label="File type"
        hidden={!open}
        onKeyDown={keys}
      >
        {KIND_FILTERS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="option"
            aria-selected={kind === value}
            onClick={() => {
              setOpen(false);
              onChange(kind);
            }}
          >
            <Icon name={KIND_ICONS[kind]} />
            <span className="type-label">{kind}</span>
            {kind === value && <Icon name="check" />}
          </button>
        ))}
      </div>
    </div>
  );
}
