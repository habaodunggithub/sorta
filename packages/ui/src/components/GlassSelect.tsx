import { createPortal } from 'react-dom';
import type { IconName } from '../design/icons';
import { usePopover } from '../hooks/usePopover';
import { Icon } from './Icon';

export interface Option<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

interface Props<T extends string> {
  /** Name of the list, for screen readers. */
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** Needed inside a dialog; see usePopover. */
  floating?: boolean;
}

/** The design's glass menu, in place of a system dropdown. */
export function GlassSelect<T extends string>(props: Props<T>) {
  const { label, value, options, onChange, floating = false } = props;
  const { open, setOpen, host, root, button, panel, onKeyDown } = usePopover({ floating });
  const current = options.find((option) => option.value === value);

  const arrows = (e: React.KeyboardEvent) => {
    onKeyDown(e);
    if (!open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const buttons = [...panel.current!.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? buttons.length - 1
          : (at + step + buttons.length) % buttons.length;
    buttons[next]!.focus();
  };

  const menu = (
    <div
      ref={panel}
      className={floating ? 'filter-menu popup' : 'filter-menu'}
      role="listbox"
      aria-label={label}
      hidden={!open}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={option.value === value}
          onClick={() => {
            setOpen(false);
            onChange(option.value);
          }}
        >
          {option.icon && <Icon name={option.icon} />}
          <span className="type-label">{option.label}</span>
          {option.value === value && <Icon name="check" />}
        </button>
      ))}
    </div>
  );

  return (
    <div className="filetype" ref={root} onKeyDown={arrows}>
      <button
        ref={button}
        type="button"
        className="filter"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>{current?.label}</span>
        <Icon name="chev" />
      </button>
      {floating ? host && createPortal(menu, host) : menu}
    </div>
  );
}
