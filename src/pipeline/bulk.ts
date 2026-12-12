/**
 * Runs one piece of work for many items in a row, such as "generate concept art" for every
 * selected entity. This is what makes the pipelines work in bulk.
 *
 * - Items run one after another, so one model stays loaded for the whole step.
 * - A failing item does not stop the run: its error is collected and the next item starts.
 *   Results of the items that did succeed are kept (each item saves its own result).
 * - Before each item it asks isCancelled(), so the user can stop a long run; finished work stays.
 * - onProgress is called after each item, for the progress notification.
 *
 * This file does not import VS Code, so it can be unit tested.
 */

/** What happened during a bulk run. */
export interface BulkResult<T> {
  done: T[];
  failed: { item: T; error: unknown }[];
  cancelled: boolean;
}

export interface BulkOptions<T> {
  isCancelled: () => boolean;
  onProgress: (finished: number, total: number, item: T) => void;
}

export async function runBulk<T>(items: T[], work: (item: T) => Promise<void>, options: BulkOptions<T>): Promise<BulkResult<T>> {
  const result: BulkResult<T> = { done: [], failed: [], cancelled: false };
  for (let i = 0; i < items.length; i++) {
    if (options.isCancelled()) {
      result.cancelled = true;
      break;
    }
    try {
      await work(items[i]);
      result.done.push(items[i]);
    } catch (error) {
      result.failed.push({ item: items[i], error });
    }
    options.onProgress(i + 1, items.length, items[i]);
  }
  return result;
}
