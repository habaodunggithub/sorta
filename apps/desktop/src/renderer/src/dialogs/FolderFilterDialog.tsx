import type { Folder } from '../../../shared/api';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';

interface Props {
  folders: Folder[];
  onSelect: (folderId: string | null) => void;
  onClose: () => void;
}

export function FolderFilterDialog({ folders, onSelect, onClose }: Props) {
  const options = [{ id: null, name: 'All folders' }, ...folders];
  return (
    <Modal heading="Filter review by folder" onClose={onClose}>
      {options.map((folder) => (
        <button key={folder.id ?? 'all'} className="sourcebtn" onClick={() => onSelect(folder.id)}>
          <Icon name="folder" /> {folder.name}
        </button>
      ))}
    </Modal>
  );
}
