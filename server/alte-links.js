'use strict';
// Page addresses of the former website www.gruppe42.at (PHP), still found in Google and in shared links.
const seiten = (ziel) => Object.fromEntries(Object.entries(ziel).flatMap(([z, ids]) => ids.map((id) => [id, z])));
const SID = seiten({
  '/': [35], '/#kontakt': [41], '/impressum.html': [13, 52], '/workshops.html': [39, 45], '/fuehrungskraefte.html': [36],
  '/mitarbeitende.html': [42], '/lehrlinge.html': [43], '/teams.html': [44], '/unternehmenskultur.html': [37],
  '/employer-branding.html': [38], '/ueber-uns.html': [40, 53], '/hirnfutter.html': [57],
});
const HID = seiten({
  '/': [17], '/#kontakt': [23], '/impressum.html': [25], '/workshops.html': [18, 21], '/unternehmenskultur.html': [19],
  '/employer-branding.html': [20], '/ueber-uns.html': [22], '/hirnfutter.html': [27],
});
const S2ID = seiten({
  '/lehrlinge.html': [66, 67, 68, 69],
  '/hirnfutter.html': [72, 73, 74, 77, 78, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89],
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
