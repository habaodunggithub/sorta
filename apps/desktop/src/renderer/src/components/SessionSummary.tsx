import { formatSize, type SessionStats } from '@sorta/core';
import { Icon } from './Icon';

export function SessionSummary({ stats, onReview }: { stats: SessionStats; onReview: () => void }) {
  const [amount, unit] = stats.removeBytes ? formatSize(stats.removeBytes).split(' ') : ['0', 'MB'];
  return (
    <aside className="aside">
      <div className="summary">
        <h3>This session</h3>
        <div className="bigstat">
          {`${amount} `}
          <small>{unit}</small>
        </div>
        <div className="statcaption">Potential space to free</div>
        <div className="statrow">
          <span>Kept</span>
          <b>{stats.keep}</b>
        </div>
        <div className="statrow">
          <span>To remove</span>
          <b>{stats.remove}</b>
        </div>
        <div className="statrow">
          <span>Skipped</span>
          <b>{stats.skip}</b>
        </div>
        <button className="primary" onClick={onReview}>
          Review queue <Icon name="chev" />
        </button>
      </div>
      <div className="safe">
        <Icon name="shield" />
        <span>
          Decide now, delete later.
          <br />
          Every removal needs confirmation.
        </span>
      </div>
    </aside>
  );
}
