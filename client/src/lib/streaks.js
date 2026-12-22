export const MILESTONES = [1, 3, 7, 10, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365, 450, 500];
export const MAJOR_MILESTONES = [50, 100, 200, 365, 500];

export const MILESTONE_INFO = {
  1: { name: 'First Spark', emoji: '✨', blurb: 'Every legend starts with one day.' },
  3: { name: 'Warming Up', emoji: '🔥', blurb: 'Three days in a row — nice.' },
  7: { name: 'One Week', emoji: '🔥', blurb: 'A full week of flames.' },
  10: { name: 'Golden Ten', emoji: '🌼', blurb: 'Double digits, golden edition.' },
  14: { name: 'Two Weeks', emoji: '⚡', blurb: 'Two solid weeks.' },
  21: { name: 'Habit Formed', emoji: '⚡', blurb: '21 days makes a habit.' },
  30: { name: 'Full Month', emoji: '🌟', blurb: 'A whole month together.' },
  50: { name: 'Blaze', emoji: '🔥', blurb: 'Fifty days of fire.' },
  75: { name: 'Inferno', emoji: '🌋', blurb: 'The flame is out of control.' },
  100: { name: 'Century Flame', emoji: '💜', blurb: 'One hundred days — violet royalty.' },
  150: { name: 'Violet Storm', emoji: '💜', blurb: 'The purple storm deepens.' },
  200: { name: 'Cobalt Century', emoji: '💙', blurb: 'Two hundred days in electric blue.' },
  250: { name: 'Azure Legend', emoji: '💎', blurb: 'Half a thousand days is getting close.' },
  300: { name: 'Titan Flame', emoji: '💎', blurb: 'Three hundred days of pure focus.' },
  365: { name: 'Solar Year', emoji: '🌞', blurb: 'A full year — the flame is glowing gold.' },
  450: { name: 'Starlight', emoji: '🌟', blurb: 'The streak has gone stellar.' },
  500: { name: 'Obsidian Eternal', emoji: '🖤', blurb: 'Five hundred days. Rarer than rare.' },
};

/**
 * Colour progression: each tier is a gradient plus a glow and an animation
 * effect. Higher tiers get richer effects, ending in obsidian black.
 */
export const TIERS = [
  { min: 0, name: 'Unlit', colors: ['#4b5563', '#334155'], glow: 'rgba(100,116,139,0.35)', text: '#e2e8f0', effect: 'none' },
  { min: 1, name: 'Bright Orange', colors: ['#ffb347', '#ff6a00'], glow: 'rgba(255,106,0,0.65)', text: '#1a0d02', effect: 'spark' },
  { min: 3, name: 'Tangerine', colors: ['#ffc24b', '#ff8500'], glow: 'rgba(255,133,0,0.65)', text: '#1a0d02', effect: 'spark' },
  { min: 7, name: 'Flare', colors: ['#ffe066', '#ffa100'], glow: 'rgba(255,176,0,0.7)', text: '#1a1102', effect: 'blaze' },
  { min: 10, name: 'Golden Yellow', colors: ['#ffe94d', '#ffbe0b'], glow: 'rgba(255,214,10,0.75)', text: '#1a1402', effect: 'gold' },
  { min: 14, name: 'Amber Flare', colors: ['#ffcf57', '#ff7b00'], glow: 'rgba(255,140,0,0.7)', text: '#1a0f02', effect: 'blaze' },
  { min: 21, name: 'Sunset', colors: ['#ffa94d', '#ff5e3a'], glow: 'rgba(255,94,58,0.7)', text: '#1a0802', effect: 'blaze' },
  { min: 30, name: 'Ember Crown', colors: ['#ff8f3f', '#f03e18'], glow: 'rgba(240,62,24,0.72)', text: '#fff7ed', effect: 'blaze' },
  { min: 50, name: 'Reddish Orange', colors: ['#ff6b35', '#e02424'], glow: 'rgba(224,36,36,0.75)', text: '#fff5f0', effect: 'blaze' },
  { min: 75, name: 'Crimson', colors: ['#ff4d4d', '#a30f24'], glow: 'rgba(200,20,50,0.75)', text: '#fff1f2', effect: 'blaze' },
  { min: 100, name: 'Purple', colors: ['#c084fc', '#7c3aed'], glow: 'rgba(160,80,255,0.8)', text: '#f8f5ff', effect: 'violet' },
  { min: 150, name: 'Violet Storm', colors: ['#a855f7', '#5b21b6'], glow: 'rgba(140,70,235,0.85)', text: '#f5f0ff', effect: 'violet' },
  { min: 200, name: 'Blue', colors: ['#60a5fa', '#1d4ed8'], glow: 'rgba(45,120,255,0.85)', text: '#f2f8ff', effect: 'cobalt' },
  { min: 250, name: 'Azure', colors: ['#38bdf8', '#0369a1'], glow: 'rgba(20,150,220,0.85)', text: '#eefaff', effect: 'cobalt' },
  { min: 300, name: 'Titan', colors: ['#818cf8', '#3730a3'], glow: 'rgba(90,90,240,0.9)', text: '#f2f2ff', effect: 'cobalt' },
  { min: 365, name: 'Glowing Gold', colors: ['#fff4a3', '#ffc400'], glow: 'rgba(255,205,0,0.95)', text: '#251a00', effect: 'radiant', special: true },
  { min: 450, name: 'Starlight', colors: ['#fde68a', '#c084fc'], glow: 'rgba(230,180,255,0.95)', text: '#221033', effect: 'radiant', special: true },
  { min: 500, name: 'Obsidian Eternal', colors: ['#0a0a0f', '#23232f'], glow: 'rgba(226,232,240,0.85)', text: '#f8fafc', effect: 'obsidian', special: true },
];

export function tierFor(streak) {
  const value = Number(streak) || 0;
  let tier = TIERS[0];
  for (const t of TIERS) {
    if (value >= t.min) tier = t;
  }
  return tier;
}

export function streakCss(streak) {
  const tier = tierFor(streak);
  return {
    tier,
    style: {
      '--tier-a': tier.colors[0],
      '--tier-b': tier.colors[1],
      '--tier-glow': tier.glow,
      '--tier-text': tier.text,
    },
  };
}

export function milestoneInfo(value) {
  return MILESTONE_INFO[value] || { name: `${value} days`, emoji: '🔥', blurb: 'Another milestone reached.' };
}

/**
 * Normalize a milestone reference into `{ value: number, info }`.
 * Live realtime events send the whole milestone record ({ id, value, info, ... })
 * while other call sites pass the day number directly; both shapes are accepted.
 */
export function milestonePayload(milestone) {
  const raw = milestone && typeof milestone === 'object' ? milestone : { value: milestone };
  const value = Number(raw.value) || 0;
  const base = milestoneInfo(value);
  return { value, info: raw.info ? { ...base, ...raw.info } : base };
}

export function milestoneClass(value) {
  if (value >= 500) return 'milestone-500';
  if (value >= 365) return 'milestone-365';
  if (value >= 200) return 'milestone-200';
  if (value >= 100) return 'milestone-100';
  if (value >= 50) return 'milestone-50';
  return 'milestone-minor';
}

export function progressToNext(streak) {
  const value = Number(streak) || 0;
  const next = MILESTONES.find((m) => m > value) || null;
  if (!next) return { next: null, ratio: 1 };
  const prev = [...MILESTONES].reverse().find((m) => m <= value) || 0;
  const span = next - prev;
  return { next, ratio: span > 0 ? Math.min(1, Math.max(0, (value - prev) / span)) : 1 };
}
