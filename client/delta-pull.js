import { getCursor, isWholeTable, setCursor } from "./sync-cursors.js";
import { BACKGROUND_FETCH_TIMEOUT_MS, isUnload } from "./sync-status-icon.js";
import { forgetSync } from "./sync-status.js";

// No response at all is reported, since onLine can read true on a dead link.
export async function pullDelta({ store, url, table, onFailure }, retried = false) {
  const version = store.confirmedVersion(table);
  const since = getCursor(table);
  let res;
  try {
    res = await fetch(`${url}?since=${since}`, {
      signal: AbortSignal.timeout(BACKGROUND_FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (!isUnload(err)) onFailure();
    return false;
  }
  try {
    // Offline past the tombstone horizon: the page's boot gate sends it through /sync again.
    if (res.status === 410) {
      forgetSync();
      location.reload();
      return false;
    }
    if (!res.ok) return false;
    const { [table]: rows, cursor } = await res.json();
    // Data confirmed while this was in flight is newer than its rows, and its cursor would wind the table back.
    if (store.confirmedVersion(table) !== version) return retried || pullDelta({ store, url, table, onFailure }, true);
    if (await store.mergeConfirmed(table, rows, { whole: isWholeTable(since, cursor) })) setCursor(table, cursor);
    return true;
  } catch {
    return false;
  }
}

export function readPendingQueue(queueKey) {
  try {
    return JSON.parse(localStorage.getItem(queueKey)) ?? [];
  } catch {
    return [];
  }
}
