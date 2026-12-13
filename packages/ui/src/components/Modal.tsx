import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  heading: string;
  /** Shown before the heading text. */
  icon?: ReactNode;
  className?: string;
  /** Without it the dialog cannot be dismissed. */
  onClose?: () => void;
  children: ReactNode;
}

const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), video, audio';

export function Modal({ heading, icon, className, onClose, children }: Props) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus({ preventScroll: true });
  }, []);

  // Keep Tab inside the dialog.
  const trap = (event: React.KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const targets = [...panel.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (target) => target.getClientRects().length > 0,
    );
    const index = targets.indexOf(document.activeElement as HTMLElement);
    const leaving = event.shiftKey ? index <= 0 : index < 0 || index === targets.length - 1;
    if (!leaving) return;
    event.preventDefault();
    (event.shiftKey ? targets.at(-1) : targets[0])?.focus({ preventScroll: true });
  };

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <section
        ref={panel}
        className={className ? `modal ${className}` : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        tabIndex={-1}
        onKeyDown={trap}
      >
        <div className="modalhead">
          <h3>
            {icon}
            {icon ? ` ${heading}` : heading}
          </h3>
          {onClose && (
            <button className="iconbtn" aria-label="Close" onClick={onClose}>
              <Icon name="x" />
            </button>
          )}
        </div>
        {children}
      </section>
    </div>
  );
}
