import { formatDate } from '@sorta/core';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePopover } from '../hooks/usePopover';
import { Icon } from './Icon';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/** yyyy-mm-dd in local time, the value a date input would give. */
const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parse = (value: string) => new Date(`${value}T00:00`);
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
/** The same day another month, or that month's last day. */
function addMonths(date: Date, months: number): Date {
  const last = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), last));
}

interface Props {
  label: string;
  /** yyyy-mm-dd, or empty for no date. */
  value: string;
  onChange: (value: string) => void;
}

/** A glass calendar, in place of the system date picker. */
export function DateField({ label, value, onChange }: Props) {
  const { open, setOpen, close, host, root, button, panel, onKeyDown } = usePopover({
    scrolls: false,
    floating: true,
  });
  /** The day the keyboard is on; its month is the one shown. */
  const [focus, setFocus] = useState(() => (value ? parse(value) : new Date()));

  const toggle = () => {
    if (!open) setFocus(value ? parse(value) : new Date());
    setOpen(!open);
  };
  const choose = (next: string) => {
    onChange(next);
    close();
  };
  /** Moves the keyboard to another day, redrawing the month if needed. */
  const move = (date: Date) => {
    setFocus(date);
    requestAnimationFrame(() =>
      panel.current?.querySelector<HTMLElement>(`[data-day="${iso(date)}"]`)?.focus(),
    );
  };

  const keys = (e: React.KeyboardEvent) => {
    onKeyDown(e);
    if (!(e.target as Element).closest('[data-day]')) return;
    const step = STEPS[e.key];
    const month = e.key === 'PageUp' ? -1 : e.key === 'PageDown' ? 1 : 0;
    if (!step && !month) return;
    e.preventDefault();
    move(step ? addDays(focus, step) : addMonths(focus, month));
  };

  const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i - first.getDay()));
  const today = iso(new Date());
  const arrows: [string, string, number][] = [
    ['Previous year', '«', -12],
    ['Previous month', '‹', -1],
    ['Next month', '›', 1],
    ['Next year', '»', 12],
  ];
  const arrow = ([name, sign, months]: [string, string, number]) => (
    <button
      key={name}
      type="button"
      className="calendar-arrow"
      aria-label={name}
      onClick={() => setFocus(addMonths(focus, months))}
    >
      {sign}
    </button>
  );

  const calendar = (
    <div ref={panel} className="calendar popup" role="dialog" aria-label={label}>
      <div className="calendar-head">
        {arrows.slice(0, 2).map(arrow)}
        <b aria-live="polite">
          {MONTHS[focus.getMonth()]} {focus.getFullYear()}
        </b>
        {arrows.slice(2).map(arrow)}
      </div>
      <div className="calendar-grid">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
        {days.map((date) => {
          const day = iso(date);
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              data-start={day === iso(focus) || undefined}
              tabIndex={day === iso(focus) ? 0 : -1}
              className={date.getMonth() === focus.getMonth() ? '' : 'other'}
              aria-current={day === today ? 'date' : undefined}
              aria-pressed={day === value}
              aria-label={formatDate(date.getTime())}
              onClick={() => choose(day)}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <div className="calendar-foot">
        <button type="button" className="linkbtn" onClick={() => choose('')}>
          Clear
        </button>
        <button type="button" className="linkbtn" onClick={() => choose(today)}>
          Today
        </button>
      </div>
    </div>
  );

  return (
    <div className="field datefield" ref={root} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className="filter"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <span>{value ? formatDate(parse(value).getTime()) : 'Any date'}</span>
        <Icon name="calendar" />
      </button>
      {host && createPortal(calendar, host)}
    </div>
  );
}
