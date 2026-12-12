import { formatSize, type DataItem, type KindFilter } from '@sorta/core';
import { Primary, Secondary } from '../components/Buttons';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';
import { TypePicker } from '../components/TypePicker';

interface Props {
  /** Everything marked Remove. */
  pending: DataItem[];
  /** The part of `pending` that passes the filters of this screen. */
  shown: DataItem[];
  bytes: number;
  selected: ReadonlySet<string>;
  kind: KindFilter;
  folderName: string;
  trashedCount: number;
  hasResults: boolean;
  busy: boolean;
  sourceName: (item: DataItem) => string;
  warning: (item: DataItem) => string | null;
  onKind: (kind: KindFilter) => void;
  onFolders: () => void;
  onSelect: (id: string, on: boolean) => void;
  onSelectAll: () => void;
  onUnmarkSelected: () => void;
  onUnmark: (item: DataItem) => void;
  onCancelPlan: () => void;
  onOpen: (item: DataItem) => void;
  onBack: () => void;
  onConfirm: () => void;
  onOpenTrash: () => void;
  onResults: () => void;
}

function Thumbnail({ item }: { item: DataItem }) {
  if (item.kind === 'image') {
    return <img src={window.sorta.fileUrl(item.id)} alt="" loading="lazy" decoding="async" />;
  }
  if (item.kind === 'video') {
    return <video src={`${window.sorta.fileUrl(item.id)}#t=0.1`} preload="metadata" muted />;
  }
  return (
    <span className="filemini">
      <Icon name={item.kind === 'folder' ? 'folder' : 'file'} />
    </span>
  );
}

export function ReviewScreen(props: Props) {
  const { pending, shown, selected } = props;
  return (
    <>
      <Hero
        label="03 / Review"
        heading="A final look."
        sub="Nothing is removed until you confirm."
        progress={`${pending.length} files`}
      />
      {pending.length ? (
        <>
          <div className="review-tools">
            <TypePicker value={props.kind} onChange={props.onKind} />
            <Secondary onClick={props.onFolders}>
              {props.folderName} <Icon name="chev" />
            </Secondary>
            <Secondary onClick={props.onSelectAll}>Select all</Secondary>
            <Secondary onClick={props.onUnmarkSelected}>Unmark ({selected.size})</Secondary>
            <Secondary onClick={props.onCancelPlan}>Cancel plan</Secondary>
          </div>
          <div className={shown.length > 100 ? 'reviewlist long' : 'reviewlist'}>
            {shown.map((item) => {
              const warning = props.warning(item);
              return (
                <div key={item.id} className="reviewrow" title={item.relativePath}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${item.name}`}
                    checked={selected.has(item.id)}
                    onChange={(e) => props.onSelect(item.id, e.target.checked)}
                  />
                  <button className="review-open" onClick={() => props.onOpen(item)}>
                    <Thumbnail item={item} />
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        {[formatSize(item.size), props.sourceName(item), warning]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                  </button>
                  <button
                    className="iconbtn"
                    title="Unmark"
                    aria-label={`Unmark ${item.name}`}
                    onClick={() => props.onUnmark(item)}
                  >
                    <Icon name="undo" />
                  </button>
                </div>
              );
            })}
            {!shown.length && <p style={{ padding: 20 }}>No matching files in this filter.</p>}
          </div>
          <div className="actions">
            <Secondary onClick={props.onBack}>Back to Swipe</Secondary>
            <button className="act keep" onClick={props.onConfirm} disabled={props.busy}>
              <Icon name="review" /> Confirm ({pending.length})
            </button>
          </div>
          <div className="hint">{formatSize(props.bytes)} marked for removal · estimated</div>
        </>
      ) : (
        <Empty
          icon="shield"
          title="Nothing to remove."
          text="Mark files for removal in Swipe or Similar."
        >
          <Primary onClick={props.onBack}>Continue sweeping</Primary>
          {props.trashedCount > 0 && <Secondary onClick={props.onOpenTrash}>Open Trash</Secondary>}
          {props.hasResults && <Secondary onClick={props.onResults}>View last result</Secondary>}
        </Empty>
      )}
    </>
  );
}
