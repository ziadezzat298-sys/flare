export function formatClock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay) return formatClock(iso);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday ${formatClock(iso)}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${formatClock(iso)}`;
}

export function formatDayLabel(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

export function timeAgo(iso) {
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return '';
  const diff = Math.max(0, Date.now() - d);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export const AVATAR_COLORS = [
  '#ff8a3d', '#ff4d6d', '#c084fc', '#60a5fa',
  '#34d399', '#facc15', '#fb7185', '#38bdf8',
];

export const AVATAR_EMOJIS = [
  '🦊', '🐼', '🐸', '🐙', '🦄', '🐯', '🦁', '🐨', '🐧', '🦋',
  '🌙', '⭐', '🔥', '💜', '💙', '🌵', '🍀', '🎧', '🚀', '🍕',
];

export function avatarStyle(color) {
  const base = /^#[0-9a-fA-F]{6}$/.test(color || '') ? color : '#ff8a3d';
  return {
    background: `radial-gradient(circle at 30% 25%, ${base}, ${shade(base, -32)})`,
    boxShadow: `0 6px 18px ${hexToRgba(base, 0.35)}`,
  };
}

export function hexToRgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, v + amount));
  const toHex = (v) => clamp(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}
