import type { Folder } from '../api';
import { Primary, Secondary } from '../components/Buttons';
import { Modal } from '../components/Modal';
import { plural } from '../lib/labels';

interface Props {
  folder: Folder;
  count: number;
  onAnswer: (download: boolean) => void;
  onClose: () => void;
}

/**
 * Some files of a folder are kept only in iCloud Drive or another cloud service,
 * and opening one downloads it. Until the user answers they are left out.
 * Stopgap: the design has no such screen (docs/design-requests.md).
 */
export function CloudFilesDialog({ folder, count, onAnswer, onClose }: Props) {
  return (
    <Modal heading="Files in the cloud" onClose={onClose}>
      <p>
        <b>{plural(count, 'file')}</b> in <b>{folder.name}</b> {count === 1 ? 'is' : 'are'} kept in
        iCloud or another cloud service, not on this computer. Showing {count === 1 ? 'it' : 'them'}{' '}
        downloads each file as you look at it or compare it.
      </p>
      <div className="warn">
        Files you leave out stay untouched, and the folders that hold them cannot be removed whole.
      </div>
      <div className="modal-actions">
        <Secondary onClick={() => onAnswer(false)}>Leave them out</Secondary>
        <Primary onClick={() => onAnswer(true)}>Show them</Primary>
      </div>
    </Modal>
  );
}
