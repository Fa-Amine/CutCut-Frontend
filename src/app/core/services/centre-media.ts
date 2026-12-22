/** Resolve stored centre photos against the configured API, including native Capacitor origins. */
export function centreMediaUrl(path: string | null | undefined, apiUrl: string): string {
  if (!path) return '';
  return path.startsWith('/api/team/public/photos/') ? apiUrl.replace(/\/api\/?$/, '') + path : path;
}
