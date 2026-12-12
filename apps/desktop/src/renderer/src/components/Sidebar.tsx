import type { KindFilter } from '@sorta/core';
import type { IconName } from '../design/icons';
import { Icon } from './Icon';
import { TypePicker } from './TypePicker';

export type Mode = 'swipe' | 'similar' | 'review';

const NAV: [Mode, IconName, string][] = [
  ['swipe', 'swipe', 'Swipe'],
  ['similar', 'similar', 'Similar'],
  ['review', 'review', 'Review'],
];

interface Props {
  mode: Mode;
  pendingCount: number;
  folderName: string;
  kind: KindFilter;
  onMode: (mode: Mode) => void;
  onSources: () => void;
  onKind: (kind: KindFilter) => void;
  onFilters: () => void;
}

export function Sidebar(props: Props) {
  return (
    <aside className="side">
      <div className="eyebrow">Workspace</div>
      <nav className="nav">
        {NAV.map(([value, icon, label]) => (
          <button
            key={value}
            className={props.mode === value ? 'on' : ''}
            aria-current={props.mode === value ? 'page' : undefined}
            onClick={() => props.onMode(value)}
          >
            <Icon name={icon} />
            {label}
            {value === 'review' && props.pendingCount > 0 && (
              <span className="count">{props.pendingCount}</span>
            )}
          </button>
        ))}
      </nav>
      <div className="eyebrow">Data source</div>
      <div className="sourcebox">
        <button className="sourcebtn" onClick={props.onSources}>
          <Icon name="folder" />
          <span>{props.folderName}</span>
          <Icon name="chev" />
        </button>
        <label className="filterlabel">File type</label>
        <TypePicker value={props.kind} onChange={props.onKind} />
        <button className="sourcebtn filtersbtn" onClick={props.onFilters}>
          <Icon name="settings" /> Sort &amp; filters <Icon name="chev" />
        </button>
      </div>
      <div className="sidefoot">
        <b>Private by design.</b>
        <br />
        Your files stay yours.
      </div>
    </aside>
  );
}
