/**
 * TikTok product titles are SEO strings ("Glo Melanin Brightening Body Oil with Turmeric Grapeseed Oil & Vitamin E for…").
 * Show the product's real name: the part before the first " - ", " | ", " with ", " for " or comma, kept under ~48 chars.
 */
export function shortProduct(name: string | null | undefined): string {
  const s = String(name || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  let cut = s.split(/\s[-–|]\s|\s\|\s|,|\s\(|\s+with\s+|\s+for\s+/i)[0].trim();
  if (cut.length < 12) cut = s; // too short to be the name; fall back
  if (cut.length > 52) cut = cut.slice(0, 50).replace(/\s+\S*$/, '') + '…';
  return cut;
}
