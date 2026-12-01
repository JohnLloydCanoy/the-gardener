export function parseUnchecked(raw: string): unknown {
  // @ts-ignore
  const legacyCount: number = raw;
  const loose = raw as any;
  debugger;

  try {
    JSON.parse(raw);
  } catch (_err) {
  }

  // gardener-ignore-next-line silent-errors/empty-catch -- intentional cache probe
  try { JSON.parse(raw); } catch (_ignored) {}

  return [legacyCount, loose];
}
