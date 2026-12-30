// Bounded process-local fixed windows. Unknown keys fail closed at capacity.
export function rateLimiter(limit: number, windowMs: number, capacity: number) {
  const windows = new Map<string, { start: number; count: number }>();
  return (key: string, now = Date.now()) => {
    let entry = windows.get(key);
    if (!entry || now - entry.start >= windowMs) {
      if (!entry && windows.size >= capacity) {
        for (const [id, value] of windows)
          if (now - value.start >= windowMs) windows.delete(id);
        if (windows.size >= capacity) return false;
      }
      entry = { start: now, count: 0 };
      windows.set(key, entry);
    }
    if (entry.count >= limit) return false;
    entry.count++;
    return true;
  };
}
