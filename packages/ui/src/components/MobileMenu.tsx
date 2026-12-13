import { KIND_FILTERS, type KindFilter } from '@sorta/core';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { IconName } from '../design/icons';
import { usePopover } from '../hooks/usePopover';
import { KIND_ICONS } from '../lib/labels';
import { Icon } from './Icon';
import type { Mode } from './NavButtons';

const SCREENS: [Mode, IconName, string][] = [
  ['swipe', 'swipe', 'Swipe'],
  ['similar', 'similar', 'Similar'],
  ['review', 'review', 'Review'],
];

interface Props {
  mode: Mode;
  pendingCount: number;
  /** null while every folder is shown. */
  folderName: string | null;
  kind: KindFilter;
  onMode: (mode: Mode) => void;
  onSources: () => void;
  onKind: (kind: KindFilter) => void;
  onFilters: () => void;
  onSettings: () => void;
}

/**
 * Everything a phone would otherwise spend rows of the screen on: the three
 * screens, the source, the file type, filters and settings, behind one button.
 */
export function MobileMenu(props: Props) {
  const [types, setTypes] = useState(false);
  const { open, setOpen, host, root, button, panel, onKeyDown } = usePopover({
    floating: true,
    align: 'end',
  });
  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  // The list of types replaces the menu; focus goes with it.
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>('[data-start]')?.focus();
  }, [types, open, panel]);

  const main = (
    <>
      {SCREENS.map(([value, icon, label]) => (
        <button
          key={value}
          type="button"
          role="menuitem"
          aria-current={props.mode === value ? 'page' : undefined}
          data-start={props.mode === value || undefined}
          onClick={choose(() => props.onMode(value))}
        >
          <Icon name={icon} />
          <span>{label}</span>
          {value === 'review' && props.pendingCount > 0 && (
            <span className="count">{props.pendingCount}</span>
          )}
        </button>
      ))}
      <hr />
      <button type="button" role="menuitem" data-item="source" onClick={choose(props.onSources)}>
        <Icon name="photo" />
        <span>{props.folderName ?? 'Library'}</span>
        <Icon name="chev" />
      </button>
      <button type="button" role="menuitem" data-item="type" onClick={() => setTypes(true)}>
        <Icon name={KIND_ICONS[props.kind]} />
        <span>{props.kind}</span>
        <Icon name="chev" />
      </button>
      <button type="button" role="menuitem" data-item="filters" onClick={choose(props.onFilters)}>
        <Icon name="sliders" />
        <span>Sort &amp; filters</span>
      </button>
      <button type="button" role="menuitem" data-item="settings" onClick={choose(props.onSettings)}>
        <Icon name="settings" />
        <span>Settings</span>
      </button>
    </>
  );

  const typeList = (
    <>
      <button type="button" role="menuitem" data-start onClick={() => setTypes(false)}>
        <Icon name="back" />
        <span>File type</span>
      </button>
      <hr />
      {KIND_FILTERS.map((kind) => (
        <button
          key={kind}
          type="button"
          role="menuitemradio"
          aria-checked={kind === props.kind}
          onClick={choose(() => props.onKind(kind))}
        >
          <Icon name={KIND_ICONS[kind]} />
          <span>{kind}</span>
          {kind === props.kind && <Icon name="check" />}
        </button>
      ))}
    </>
  );

  return (
    <div className="appmenu-root" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="iconbtn menubtn"
        aria-label="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setTypes(false);
          setOpen(!open);
        }}
      >
        <Icon name="more" />
        {props.pendingCount > 0 && <span className="count">{props.pendingCount}</span>}
      </button>
      {host &&
        createPortal(
          <div
            ref={panel}
            className="filter-menu popup appmenu"
            role="menu"
            aria-label="Menu"
            hidden={!open}
          >
            {types ? typeList : main}
          </div>,
          host,
        )}
    </div>
  );
}
