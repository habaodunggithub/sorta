import type { AppChoice } from '../../../shared/api';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';

interface Props {
  apps: AppChoice[];
  onChoose: (app: AppChoice) => void;
  onClose: () => void;
}

export function OpenWithDialog({ apps, onChoose, onClose }: Props) {
  return (
    <Modal heading="Open with" onClose={onClose}>
      <p>
        {apps.length
          ? 'Applications on this computer that can open this file.'
          : 'No installed application is registered for this kind of file.'}
      </p>
      {apps.map((app) => (
        <button key={app.id} className="sourcebtn" onClick={() => onChoose(app)}>
          <Icon name="expand" />
          <span>{app.isDefault ? `${app.name} · Default` : app.name}</span>
          <span className="chev">›</span>
        </button>
      ))}
    </Modal>
  );
}
