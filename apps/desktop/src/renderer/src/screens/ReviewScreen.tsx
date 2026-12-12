import { formatSize, type DataItem } from '@sorta/core';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';

interface Props {
  pending: DataItem[];
  trashedCount: number;
  busy: boolean;
  sourceName: (item: DataItem) => string;
  onRestore: (item: DataItem) => void;
  onBack: () => void;
  onConfirm: () => void;
  onOpenTrash: () => void;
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
      <Icon name="file" />
    </span>
  );
}

export function ReviewScreen({ pending, trashedCount, busy, sourceName, ...actions }: Props) {
  const bytes = pending.reduce((sum, item) => sum + item.size, 0);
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
          <div className={pending.length > 100 ? 'reviewlist long' : 'reviewlist'}>
            {pending.map((item) => (
              <div key={item.id} className="reviewrow" title={item.relativePath}>
                <Thumbnail item={item} />
                <div>
                  <strong>{item.name}</strong>
                  <small>
                    {formatSize(item.size)} · {sourceName(item)}
                  </small>
                </div>
                <button
                  className="iconbtn"
                  title="Restore to queue"
                  aria-label={`Restore ${item.name} to queue`}
                  onClick={() => actions.onRestore(item)}
                >
                  <Icon name="undo" />
                </button>
              </div>
            ))}
          </div>
          <div className="actions">
            <button className="act" onClick={actions.onBack}>
              Back to Swipe
            </button>
            <button className="act keep" onClick={actions.onConfirm} disabled={busy}>
              <Icon name="review" /> Confirm ({pending.length})
            </button>
          </div>
          <div className="hint">{formatSize(bytes)} marked for removal · Estimated</div>
        </>
      ) : (
        <Empty
          icon="shield"
          title="Nothing to remove."
          text={
            trashedCount
              ? `${trashedCount} files moved to Trash.`
              : 'Mark files for removal in Swipe or Similar.'
          }
        >
          <button className="primary" onClick={actions.onBack}>
            Continue sweeping
          </button>
          {trashedCount > 0 && (
            <button className="linkbtn" onClick={actions.onOpenTrash}>
              Open Trash
            </button>
          )}
        </Empty>
      )}
    </>
  );
}
