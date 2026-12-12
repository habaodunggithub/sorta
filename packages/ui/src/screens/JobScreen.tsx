import { Secondary } from '../components/Buttons';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';
import { percent, ProgressBar } from '../components/ProgressBar';

interface Props {
  type: 'scan' | 'compare';
  done: number;
  total: number;
  onCancel: () => void;
}

export function JobScreen({ type, done, total, onCancel }: Props) {
  const compare = type === 'compare';
  const value = percent(done, total);
  return (
    <>
      <Hero
        label="Workspace"
        heading={compare ? 'Finding similar files.' : 'Scanning your folders.'}
        sub="Working on this device."
      />
      <div className="empty">
        <Icon name={compare ? 'similar' : 'folder'} />
        <h3>{compare ? 'Comparing files…' : 'Scanning…'}</h3>
        <ProgressBar value={value} />
        <p>{total > 0 ? `${done} / ${total} files · ${value}%` : 'Looking for files.'}</p>
        <Secondary onClick={onCancel}>Cancel</Secondary>
      </div>
    </>
  );
}
