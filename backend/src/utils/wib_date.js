/**
 * Returns the current date string ('YYYY-MM-DD') in Western Indonesian Time (WIB / UTC+7).
 */
export function getWibDateString(date = new Date()) {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().split('T')[0];
}

/**
 * Returns an ISO-like timestamp string in WIB (+07:00), e.g. '2026-12-03T20:30:00+07:00'.
 */
export function getWibTimestampString(date = new Date()) {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().replace('Z', '+07:00');
}
