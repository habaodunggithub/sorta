import type { ItemRecord } from './db';

/** What a system's Trash needs beyond the move itself. One is made per batch. */
export interface TrashBatch {
  /** Why the item would not be kept in the Trash, or null. Asked before every move. */
  refusal(item: ItemRecord): Promise<string | null>;
  /** Looks for an item that was just moved. */
  arrived(path: string): Promise<boolean>;
  /** What to say when the system refuses the move. */
  unavailable: string;
}

export type TrashRules = () => TrashBatch;

/** A Trash that either keeps an item or reports an error, as on Linux. */
export const plainTrash: TrashRules = () => ({
  refusal: () => Promise.resolve(null),
  arrived: () => Promise.resolve(true),
  unavailable: 'The system Trash is not available here. Not deleted.',
});
