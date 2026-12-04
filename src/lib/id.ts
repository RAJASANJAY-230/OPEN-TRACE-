/**
 * Collision-resistant ids for locally created records.
 * crypto.randomUUID is available in all current browsers; the fallback keeps
 * tests and older embedded webviews working.
 */
export function makeId(prefix: string): string {
  const globalCrypto = typeof crypto !== 'undefined' ? crypto : undefined;
  if (globalCrypto && typeof globalCrypto.randomUUID === 'function') {
    return `${prefix}-${globalCrypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
