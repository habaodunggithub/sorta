import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Opens upwards when there is not enough room below. */
function place(button: HTMLElement, panel: HTMLElement, scrolls: boolean): void {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - 18;
  const above = box.top - 18;
  const up = below < Math.min(380, panel.scrollHeight) && above > below;
  panel.style.top = up ? 'auto' : 'calc(100% + 12px)';
  panel.style.bottom = up ? 'calc(100% + 12px)' : 'auto';
  if (!scrolls) return;
  panel.style.maxHeight = `${Math.max(65, Math.min(440, up ? above : below))}px`;
  const selected = panel.querySelector<HTMLElement>('[aria-selected=true]');
  if (selected) {
    panel.scrollTop = Math.max(
      0,
      selected.offsetTop - panel.clientHeight / 2 + selected.offsetHeight / 2,
    );
  }
}

/**
 * A button with a panel under it: closes on a click outside or Escape, and keeps
 * its keys away from the shortcuts of the page and the dialog around it.
 */
export function usePopover({ scrolls = true } = {}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    place(button.current!, panel.current!, scrolls);
    panel
      .current!.querySelector<HTMLElement>('[aria-selected=true], [data-start]')
      ?.focus({ preventScroll: true });
  }, [open, scrolls]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      // A button inside the panel may already have been replaced by a redraw.
      if (e.target instanceof Node && !e.target.isConnected) return;
      if (!root.current!.contains(e.target as Node)) setOpen(false);
    };
    const resize = () => place(button.current!, panel.current!, scrolls);
    document.addEventListener('click', outside);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('click', outside);
      window.removeEventListener('resize', resize);
    };
  }, [open, scrolls]);

  const close = () => {
    setOpen(false);
    button.current!.focus();
  };

  /** For the element around button and panel. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    e.stopPropagation();
    if (e.key !== 'Escape') return;
    e.preventDefault();
    close();
  };

  return { open, setOpen, close, root, button, panel, onKeyDown };
}
