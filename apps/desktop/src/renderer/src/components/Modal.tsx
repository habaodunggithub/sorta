import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  heading: string;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ heading, onClose, children }: Props) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
    return () => before?.focus();
  }, []);

  // Keep Tab inside the dialog.
  const trap = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const targets = [...panel.current!.querySelectorAll<HTMLElement>('button, video, audio')];
    const edge = event.shiftKey ? targets[0] : targets.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? targets.at(-1) : targets[0])?.focus();
  };

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section
        ref={panel}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onKeyDown={trap}
      >
        <div className="modalhead">
          <h3>{heading}</h3>
          <button className="iconbtn" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
