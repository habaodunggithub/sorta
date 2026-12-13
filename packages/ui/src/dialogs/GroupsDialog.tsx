import type { SimilarityGroup } from '@sorta/core';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';

export interface ListedGroup {
  group: SimilarityGroup;
  /** Position among all groups, counted from 1. */
  number: number;
  size: number;
}

interface Props {
  groups: ListedGroup[];
  onJump: (groupId: string) => void;
  onClose: () => void;
}

export function GroupsDialog({ groups, onJump, onClose }: Props) {
  return (
    <Modal heading="Similarity groups" onClose={onClose}>
      <p>Exact duplicates use content hashes; near duplicates use image similarity.</p>
      {groups.map(({ group, number, size }) => (
        <button key={group.id} className="sourcebtn" onClick={() => onJump(group.id)}>
          <Icon name="similar" /> Group {number} · {size} files ·{' '}
          {group.type === 'exact' ? 'Exact duplicates' : 'Near duplicates'} <Icon name="chev" />
        </button>
      ))}
    </Modal>
  );
}
