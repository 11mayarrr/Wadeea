// Category illustrations used when an item has no real photo.
const P = {
  'إلكترونيات': '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1z"/>',
  'بطاقات ومفاتيح': '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  'ملابس وشنط': '<path d="M6 8h12l1 12H5zM9 8V6a3 3 0 0 1 6 0v2"/>',
  'كتب وأدوات': '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10"/>',
  'أخرى': '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>'
};
const BG = {
  'إلكترونيات': 'linear-gradient(145deg,#42237B,#20115E)',
  'بطاقات ومفاتيح': 'linear-gradient(145deg,#B03A3A,#920202)',
  'ملابس وشنط': 'linear-gradient(145deg,#3A3846,#07060C)',
  'كتب وأدوات': 'linear-gradient(145deg,#B8A9E6,#9483CD)',
  'أخرى': 'linear-gradient(145deg,#6B6780,#47425C)'
};
export const categoryBg = (c) => BG[c] || BG['أخرى'];
export const categoryIcon = (c, size = 40) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[c] || P['أخرى']}</svg>`;
