/** A readable message from a DRF error response. */
export function apiError(err: any): string {
  const body = err?.error;
  if (!body) return err?.message || 'Request failed.';
  if (typeof body === 'string') return body;
  if (body.error) return body.error;
  if (body.detail) return body.detail;
  if (Array.isArray(body.errors)) return body.errors.map((e: any) => e?.message ?? String(e)).join(' ');
  const parts = Object.entries(body).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
  return parts.join(' | ') || 'Request failed.';
}
