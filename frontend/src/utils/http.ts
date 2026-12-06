/** True for a ky HTTPError whose response was a 404. */
export const isNotFound = (e: unknown): boolean =>
  (e as { response?: { status?: number } } | null)?.response?.status === 404;
