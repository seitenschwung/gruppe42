'use strict';
// Page addresses of the former website www.gruppe42.at (PHP), still found in Google and in shared links.
const seiten = (ziel) => Object.fromEntries(Object.entries(ziel).flatMap(([z, ids]) => ids.map((id) => [id, z])));
const SID = seiten({
  '/': [35], '/#kontakt': [41], '/impressum.html': [13, 52], '/workshops.html': [39, 45], '/fuehrungskraefte.html': [36],
  '/mitarbeitende.html': [42], '/lehrlinge.html': [43], '/teams.html': [44], '/unternehmenskultur.html': [37],
  '/employer-branding.html': [38], '/ueber-uns.html': [40, 53], '/blog.html': [57],
});
const HID = seiten({
  '/': [17], '/#kontakt': [23], '/impressum.html': [25], '/workshops.html': [18, 21], '/unternehmenskultur.html': [19],
  '/employer-branding.html': [20], '/ueber-uns.html': [22], '/blog.html': [27],
});
const S2ID = seiten({
  '/lehrlinge.html': [66, 67, 68, 69],
  // Former blog posts, shared on LinkedIn and Facebook. Posts not taken over: 73, 74 -> overview, 83, 84 (English) -> German version.
  '/blog.html': [73, 74],
  '/blog-staerken-staerken.html': [89],
  '/blog-fuehrung-gleichgueltigkeit.html': [88],
  '/blog-feedback-balanceakt.html': [87],
  '/blog-gleichstellungsindex.html': [86],
  '/blog-4-tage-woche.html': [85],
  '/blog-diese-jungen-von-heute.html': [82],
  '/blog-mitarbeitende-verlassen-fuehrungskraefte.html': [81],
  '/blog-narzissten-im-vorstellungsgespraech.html': [79, 84],
  '/blog-narzissten-im-chefsessel.html': [78, 83],
  '/blog-unternehmens-tinder.html': [77],
  '/blog-fuehrung-kraftakt.html': [72],
});

// New address for an old one, or null. Unknown .php pages lead to the homepage.
function altesZiel(pathname, params) {
  if (!/\.php$/i.test(pathname)) return null;
  if (/\/dsgvo\.php$/i.test(pathname)) return '/datenschutz.html';
  const von = (karte, name) => (Object.hasOwn(karte, params.get(name)) ? karte[params.get(name)] : null);
  if (/^\/show_content2?\.php$/i.test(pathname)) return von(S2ID, 's2id') || von(SID, 'sid') || von(HID, 'hid') || '/';
  return '/';
}

module.exports = { altesZiel };
