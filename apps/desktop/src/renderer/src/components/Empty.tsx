import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from '../design/icons';

interface Props {
  icon: IconName;
  title: string;
  text: string;
  children?: ReactNode;
}

export function Empty({ icon, title, text, children }: Props) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
