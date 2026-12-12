import type { SortOrder } from '@sorta/core';
import { useState } from 'react';
import { Primary, Secondary } from '../components/Buttons';
import { DateField } from '../components/DateField';
import { GlassSelect } from '../components/GlassSelect';
import { Modal } from '../components/Modal';
import { NumberField } from '../components/NumberField';

export interface Filters {
  sort: SortOrder;
  /** Megabytes. */
  minSize: number;
  /** yyyy-mm-dd, or empty. */
  modifiedAfter: string;
}

export const NO_FILTERS: Filters = { sort: 'newest', minSize: 0, modifiedAfter: '' };

const SORTS: { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest first' },
  { value: 'name', label: 'Name A–Z' },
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
    // Its menu and calendar may reach past the edge of the dialog.
    <Modal heading="Sort & filters" className="filters-modal" onClose={onClose}>
      <div className="control-label">
        Sort order
        <div className="field">
          <GlassSelect
            label="Sort order"
            value={draft.sort}
            options={SORTS}
            onChange={(sort) => setDraft({ ...draft, sort })}
          />
        </div>
      </div>
      <div className="control-label">
        Minimum size (MB)
        <NumberField label="Minimum size" value={minSize} onChange={setMinSize} />
      </div>
      <div className="control-label">
        Modified on or after
        <DateField
          label="Modified on or after"
          value={draft.modifiedAfter}
          onChange={(modifiedAfter) => setDraft({ ...draft, modifiedAfter })}
        />
      </div>
      <div className="modal-actions">
        <Secondary onClick={onReset}>Reset</Secondary>
        <Primary onClick={() => onApply({ ...draft, minSize: Math.max(0, Number(minSize) || 0) })}>
          Apply filters
        </Primary>
      </div>
    </Modal>
  );
}
