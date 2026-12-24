export const items = [
  { name: 'Web サイト設計', unit: 80000, qty: 1 },
  { name: 'UI デザイン', unit: 45000, qty: 3 },
  { name: 'フロントエンド実装', unit: 60000, qty: 2 },
];
export const valid = (q) =>
  Array.isArray(q) &&
  q.length === items.length &&
  q.every((n) => Number.isInteger(n) && n >= 1 && n <= 99);
export const yen = (n) => '¥' + n.toLocaleString('ja-JP');
