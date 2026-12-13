import { formatSize, type SessionStats } from '@sorta/core';

export function SummaryGrid({ stats }: { stats: SessionStats }) {
  const cells = [
    [stats.keep, 'Kept'],
    [stats.remove, 'To remove'],
    [stats.skip, 'Skipped'],
    [formatSize(stats.removeBytes), 'Potential space'],
  ];
  return (
    <div className="summary-grid">
      {cells.map(([value, label]) => (
        <div key={label}>
          <b>{value}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
