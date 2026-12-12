import { KIND_FILTERS, type KindFilter } from '@sorta/core';
import { KIND_ICONS } from '../lib/labels';
import { GlassSelect } from './GlassSelect';

const OPTIONS = KIND_FILTERS.map((kind) => ({ value: kind, label: kind, icon: KIND_ICONS[kind] }));

interface Props {
  value: KindFilter;
  onChange: (value: KindFilter) => void;
}

export function TypePicker({ value, onChange }: Props) {
  return <GlassSelect label="File type" value={value} options={OPTIONS} onChange={onChange} />;
}
