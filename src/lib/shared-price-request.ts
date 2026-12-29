// A separate pending request per provider, with at least 4s of the 4.5s
// deadline left for anyone who joins. Only public response data is shared.
const JOIN_WINDOW_MS = 500;

export function sharePendingPriceRequest(load: () => Promise<unknown>) {
  let pending: { startedAt: number; payload: Promise<unknown> } | undefined;

  return () => {
    const now = performance.now();
    if (!pending || now - pending.startedAt >= JOIN_WINDOW_MS) {
      const payload = load().finally(() => {
        // An older request can settle after a newer one has started.
        if (pending?.payload === payload) pending = undefined;
      });
      pending = { startedAt: now, payload };
    }
    return pending.payload;
  };
}
