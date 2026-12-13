import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface Options {
  /** A list that scrolls when there is not room for all of it. */
  scrolls?: boolean;
  /**
   * Render the panel outside the dialog it belongs to. A panel inside something
   * that blurs its backdrop cannot blur anything itself.
   */
  floating?: boolean;
  /** Which edge of a floating panel lines up with its button. */
  align?: 'start' | 'end';
}

const FOCUSABLE = 'button:not(:disabled):not([tabindex="-1"])';

/** Opens upwards when there is not enough room below. */
function place(
  button: HTMLElement,
  panel: HTMLElement,
  { scrolls, floating, align }: Options,
): void {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - 18;
  const above = box.top - 18;
  const up = below < Math.min(380, panel.scrollHeight) && above > below;
  if (floating) {
    panel.style.position = 'fixed';
    panel.style.left = align === 'end' ? 'auto' : `${box.left}px`;
    panel.style.right = align === 'end' ? `${window.innerWidth - box.right}px` : 'auto';
    // A dropdown is as wide as its field; a menu from the corner keeps its own width.
    if (scrolls && align !== 'end') panel.style.width = `${box.width}px`;
    panel.style.top = up ? 'auto' : `${box.bottom + 12}px`;
    panel.style.bottom = up ? `${window.innerHeight - box.top + 12}px` : 'auto';
  } else {
    panel.style.top = up ? 'auto' : 'calc(100% + 12px)';
    panel.style.bottom = up ? 'calc(100% + 12px)' : 'auto';
  }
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
export function usePopover({ scrolls = true, floating = false, align = 'start' }: Options = {}) {
  /** Where a floating panel is rendered; null while closed. */
  const [host, setHost] = useState<Element | null>(null);
  const [open, setOpenState] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const setOpen = (next: boolean) => {
    setHost(next ? (button.current!.closest('.app') ?? document.body) : null);
    setOpenState(next);
  };

  useLayoutEffect(() => {
    if (!open) return;
    place(button.current!, panel.current!, { scrolls, floating, align });
    panel
      .current!.querySelector<HTMLElement>('[aria-selected=true], [data-start]')
      ?.focus({ preventScroll: true });
  }, [open, scrolls, floating, align]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      const target = e.target as Node;
      // A button inside the panel may already have been replaced by a redraw.
      if (!target.isConnected) return;
      if (!root.current!.contains(target) && !panel.current?.contains(target)) {
        setOpenState(false);
      }
    };
    const resize = () => place(button.current!, panel.current!, { scrolls, floating, align });
    document.addEventListener('click', outside);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('click', outside);
      window.removeEventListener('resize', resize);
    };
  }, [open, scrolls, floating, align]);

  const close = () => {
    setOpen(false);
    button.current!.focus();
  };

  /** For the element around button and panel; a portal's keys arrive here too. */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab' && floating) {
      // Outside the dialog in the page, so Tab is kept inside the panel.
      const targets = [...panel.current!.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const at = targets.indexOf(document.activeElement as HTMLElement);
      const step = e.shiftKey ? -1 : 1;
      e.preventDefault();
      targets[(at + step + targets.length) % targets.length]?.focus();
    }
  };

  return { open, setOpen, close, host, root, button, panel, onKeyDown };
}
