export function timeAgo(ts: number | null | undefined): string {
  if (!ts) return '';
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 14) return `${Math.floor(sec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function formatTok(n: number | null | undefined): string {
  const v = Number(n) || 0;
  if (v >= 1000) return `~${(v / 1000).toFixed(1)}K`;
  return v.toLocaleString();
}