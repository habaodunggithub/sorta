import type { IconName } from '../design/icons';
import { Icon } from './Icon';

export type Mode = 'swipe' | 'similar' | 'review';

const NAV: [Mode, IconName, string][] = [
  ['swipe', 'swipe', 'Swipe'],
  ['similar', 'similar', 'Similar'],
  ['review', 'review', 'Review'],
];

interface Props {
  mode: Mode;
  pendingCount: number;
  onMode: (mode: Mode) => void;
}

/** The three screens, in the sidebar and in the phone's bottom bar. */
export function NavButtons({ mode, pendingCount, onMode }: Props) {
  return NAV.map(([value, icon, label]) => (
    <button
      key={value}
      className={mode === value ? 'on' : ''}
      aria-current={mode === value ? 'page' : undefined}
      onClick={() => onMode(value)}
    >
      <Icon name={icon} />
      {label}
      {value === 'review' && pendingCount > 0 && <span className="count">{pendingCount}</span>}
    </button>
  ));
}
