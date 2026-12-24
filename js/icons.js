// Line icons for items that have no photo, by category.
const P = {
  'إلكترونيات': '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.6"/><rect x="17" y="14" width="4" height="6" rx="1.6"/>',
  'بطاقات ومفاتيح': '<circle cx="8" cy="15" r="4.2"/><path d="M11 12l9-9M16.5 6.5l3 3M13.8 9.2l1.8 1.8"/>',
  'ملابس وشنط': '<path d="M5 8h14l1.2 12.2H3.8z"/><path d="M8.5 11V7a3.5 3.5 0 0 1 7 0v4"/>',
  'كتب وأدوات': '<path d="M12 6.5C10 5 7 4.6 3.5 4.8v13.4c3.5-.2 6.5.2 8.5 1.8 2-1.6 5-2 8.5-1.8V4.8C17 4.6 14 5 12 6.5zM12 6.5V20"/>',
  'أخرى': '<path d="M12 3l8 4.4v9.2L12 21l-8-4.4V7.4z"/><path d="M4.2 7.5L12 12l7.8-4.5M12 12v9"/>'
};
export const CATS = Object.keys(P);
export const catIcon = (c) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${P[c] || P['أخرى']}</svg>`;
