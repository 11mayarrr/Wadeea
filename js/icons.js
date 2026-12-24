// Stock photos (Unsplash License) shown for items that have no real photo yet, by category.
const PHOTO = {
  'إلكترونيات': 'assets/img/photos/electronics.jpg',
  'ملابس وشنط': 'assets/img/photos/bags.jpg',
  'كتب وأدوات': 'assets/img/photos/books.jpg',
  'بطاقات ومفاتيح': 'assets/img/photos/locker.jpg',
  'أخرى': 'assets/img/photos/other.jpg'
};
export const categoryPhoto = (c) => PHOTO[c] || PHOTO['أخرى'];
