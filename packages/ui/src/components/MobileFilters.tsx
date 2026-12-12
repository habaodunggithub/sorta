import type { KindFilter } from '@sorta/core';
import { Icon } from './Icon';
import { TypePicker } from './TypePicker';

interface Props {
  /** null while every folder is shown. */
  folderName: string | null;
  kind: KindFilter;
  onSources: () => void;
  onKind: (kind: KindFilter) => void;
  onFilters: () => void;
}

/** The design's row above the screen on a phone, in place of the sidebar. */
export function MobileFilters(props: Props) {
  return (
    <div className="mobilefilter">
      <button className="pill" onClick={props.onSources}>
        <Icon name="photo" />
        <span>{props.folderName ?? 'Library'}</span>
        <Icon name="chev" />
      </button>
      <TypePicker value={props.kind} onChange={props.onKind} />
      <button
        className="iconbtn"
        title="Sort and filters"
        aria-label="Sort and filters"
        onClick={props.onFilters}
      >
        <Icon name="sliders" />
      </button>
    </div>
  );
}
