export interface ParseResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export function parseJsonSafe<T>(raw: string): ParseResult<T> {
  try {
    return { ok: true, value: JSON.parse(raw) as T };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}
