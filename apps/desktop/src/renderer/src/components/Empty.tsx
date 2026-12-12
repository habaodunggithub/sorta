import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from '../design/icons';

interface Props {
  icon: IconName;
  title: string;
  text: string;
  /** Draws the icon the way the welcome and end-of-session states do. */
  emblem?: boolean;
  children?: ReactNode;
}

export function Empty({ icon, title, text, emblem, children }: Props) {
  return (
    <div className="empty">
      {emblem ? (
        <div className="brandmark">
          <Icon name={icon} />
        </div>
      ) : (
        <Icon name={icon} />
      )}
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
