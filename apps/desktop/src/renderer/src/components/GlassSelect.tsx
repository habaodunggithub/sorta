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
}

/** The design's glass menu, in place of a system dropdown. */
export function GlassSelect<T extends string>({ label, value, options, onChange }: Props<T>) {
  const { open, setOpen, root, button, panel, onKeyDown } = usePopover();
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
      <div ref={panel} className="filter-menu" role="listbox" aria-label={label} hidden={!open}>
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
    </div>
  );
}
