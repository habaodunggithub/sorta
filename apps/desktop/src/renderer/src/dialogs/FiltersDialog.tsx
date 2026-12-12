import type { SortOrder } from '@sorta/core';
import { useState } from 'react';
import { Primary, Secondary } from '../components/Buttons';
import { Modal } from '../components/Modal';

export interface Filters {
  sort: SortOrder;
  /** Megabytes. */
  minSize: number;
  /** yyyy-mm-dd, or empty. */
  modifiedAfter: string;
}

export const NO_FILTERS: Filters = { sort: 'newest', minSize: 0, modifiedAfter: '' };

const SORTS: [SortOrder, string][] = [
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['largest', 'Largest first'],
  ['name', 'Name A–Z'],
];

interface Props {
  filters: Filters;
  onApply: (filters: Filters) => void;
  onReset: () => void;
  onClose: () => void;
}

export function FiltersDialog({ filters, onApply, onReset, onClose }: Props) {
  const [draft, setDraft] = useState(filters);
  const [minSize, setMinSize] = useState(String(filters.minSize));
  return (
    <Modal heading="Sort & filters" onClose={onClose}>
      <label className="control-label">
        Sort order
        <select
          value={draft.sort}
          onChange={(e) => setDraft({ ...draft, sort: e.target.value as SortOrder })}
        >
          {SORTS.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <label className="control-label">
        Minimum size (MB)
        <input
          type="number"
          min="0"
          step="0.1"
          value={minSize}
          onChange={(e) => setMinSize(e.target.value)}
        />
      </label>
      <label className="control-label">
        Modified on or after
        <input
          type="date"
          value={draft.modifiedAfter}
          onChange={(e) => setDraft({ ...draft, modifiedAfter: e.target.value })}
        />
      </label>
      <div className="modal-actions">
        <Secondary onClick={onReset}>Reset</Secondary>
        <Primary onClick={() => onApply({ ...draft, minSize: Math.max(0, Number(minSize) || 0) })}>
          Apply filters
        </Primary>
      </div>
    </Modal>
  );
}
