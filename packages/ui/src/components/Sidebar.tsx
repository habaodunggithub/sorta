import type { KindFilter } from '@sorta/core';
import { Icon } from './Icon';
import { NavButtons, type Mode } from './NavButtons';
import { TypePicker } from './TypePicker';

interface Props {
  mode: Mode;
  pendingCount: number;
  folderName: string;
  kind: KindFilter;
  onMode: (mode: Mode) => void;
  onSources: () => void;
  onKind: (kind: KindFilter) => void;
  onFilters: () => void;
}

export function Sidebar(props: Props) {
  return (
    <aside className="side">
      <div className="eyebrow">Workspace</div>
      <nav className="nav">
        <NavButtons mode={props.mode} pendingCount={props.pendingCount} onMode={props.onMode} />
      </nav>
      <div className="eyebrow">Data source</div>
      <div className="sourcebox">
        <button className="sourcebtn" onClick={props.onSources}>
          <Icon name="folder" />
          <span>{props.folderName}</span>
          <Icon name="chev" />
        </button>
        <label className="filterlabel">File type</label>
        <TypePicker value={props.kind} onChange={props.onKind} />
        <button className="sourcebtn filtersbtn" onClick={props.onFilters}>
          <Icon name="sliders" /> Sort &amp; filters <Icon name="chev" />
        </button>
      </div>
      <div className="sidefoot">
        <b>Private by design.</b>
        <br />
        Your files stay yours.
      </div>
    </aside>
  );
}
