import { formatSize } from '@sorta/core';
import type { Blocker, RemovalResult } from '../api';
import { Primary, Secondary } from '../components/Buttons';
import { Modal } from '../components/Modal';
import { percent, ProgressBar } from '../components/ProgressBar';
import { phoneWords, plural } from '../lib/labels';

interface ConfirmProps {
  count: number;
  /** How many of them are whole folders. */
  folders: number;
  bytes: number;
  blocked: Blocker[];
  /** Offered on a phone when some files need access to all files. */
  onAllow?: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ count, folders, bytes, ...props }: ConfirmProps) {
  const { blocked, onAllow, onConfirm, onClose } = props;
  const noun = folders > 0 ? 'item' : 'file';
  const locked = blocked.filter((blocker) => blocker.needsAccess).length;
  return (
    <Modal heading="Move to Trash?" onClose={onClose}>
      <p>
        <b>
          {plural(count, noun)} ({formatSize(bytes)})
        </b>{' '}
        will be moved to your system Trash. You can restore successful items from there.
        {window.sorta.device && phoneWords(window.sorta.device).trashNote}
      </p>
      {folders > 0 && (
        <div className="warn">
          {plural(folders, 'folder')} will be moved with everything inside.
        </div>
      )}
      {blocked.length > 0 && (
        <div className="warn">
          {plural(blocked.length, noun)} cannot be moved to Trash and will remain untouched;
          permanent deletion is not offered. {blocked[0]!.reason}
        </div>
      )}
      {locked > 0 && onAllow && (
        <Secondary onClick={onAllow}>Allow access to move {plural(locked, noun)}</Secondary>
      )}
      <div className="modal-actions">
        <Secondary onClick={onClose}>Cancel</Secondary>
        <Primary onClick={onConfirm}>Move to Trash</Primary>
      </div>
    </Modal>
  );
}

export function RemovingDialog({ done, total }: { done: number; total: number }) {
  return (
    <Modal heading="Moving to Trash…">
      <p>Processing the removal plan.</p>
      <ProgressBar value={percent(done, total)} />
      <p>Checking file availability and moving items.</p>
    </Modal>
  );
}

const LABELS = { success: 'Moved', failed: 'Failed', changed: 'Changed' } as const;

interface ResultsProps {
  results: RemovalResult[];
  onRetry: (result: RemovalResult) => void;
  onOpenTrash: () => void;
  onClose: () => void;
}

export function ResultsDialog({ results, onRetry, onOpenTrash, onClose }: ResultsProps) {
  const count = (status: RemovalResult['status']) =>
    results.filter((result) => result.status === status).length;
  return (
    <Modal heading="Removal results" className="wide-modal" onClose={onClose}>
      <p>
        {count('success')} moved to Trash · {count('failed')} failed · {count('changed')} changed
      </p>
      {results.map((result) => (
        <div key={result.itemId} className="result-row">
          <div>
            <b>{result.name}</b>
            <small>{result.message}</small>
          </div>
          <b className={result.status}>{LABELS[result.status]}</b>
          {result.status !== 'success' && (
            <Secondary onClick={() => onRetry(result)}>Retry</Secondary>
          )}
        </div>
      ))}
      <div className="modal-actions">
        <Secondary onClick={onOpenTrash}>Open Trash</Secondary>
        <Primary onClick={onClose}>Done</Primary>
      </div>
    </Modal>
  );
}

interface CancelPlanProps {
  count: number;
  onConfirm: () => void;
  onClose: () => void;
}

export function CancelPlanDialog({ count, onConfirm, onClose }: CancelPlanProps) {
  return (
    <Modal heading="Cancel removal plan?" onClose={onClose}>
      <p>All {count} marked files will be returned to the undecided queue. No files are deleted.</p>
      <div className="modal-actions">
        <Secondary onClick={onClose}>Go back</Secondary>
        <Primary onClick={onConfirm}>Cancel plan</Primary>
      </div>
    </Modal>
  );
}
