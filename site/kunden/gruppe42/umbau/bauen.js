#!/usr/bin/env node
'use strict';
/* Umbau-Seite: schreibt index.html daneben. Eine einzige Datei (Schrift, Logo, Zeichnung eingebettet), läuft auf jedem Server.
 * Aufruf: node site/kunden/gruppe42/umbau/bauen.js   (Kontakt und Impressum kommen aus gruppe42.json) */
const fs = require('fs');
const path = require('path');
const h = require('../../../lib/helfer');
const s = JSON.parse(fs.readFileSync(path.join(__dirname, '../gruppe42.json'), 'utf8'));
const b64 = (p) => fs.readFileSync(path.join(__dirname, p)).toString('base64');
const schrift = (n) => `url(data:font/woff2;base64,${b64(`../../../vorlagen/beratung/fonts/raleway-latin-wght-${n}.woff2`)}) format("woff2")`;

// Faden als "42" in einem Zug: gerade Strecken und Bögen. Querstrich und Stamm der 4 laufen exakt auf sich zurück, damit nichts übersteht.
const N = 340;
const ZUG = [
  [[198, 263], [250, 288], [306, 298], [366, 298]],
  [[366, 298], [452, 165]],
  [[452, 165], [452, 354]],
  [[452, 354], [452, 298]],
  [[452, 298], [366, 298]],
  [[366, 298], [488, 298]],
  [[488, 298], [528, 298], [530, 252], [538, 222]],
  [[538, 222], [552, 166], [638, 162], [638, 222]],
  [[638, 222], [638, 268], [584, 308], [546, 354]],
  [[546, 354], [636, 354]],
  [[636, 354], [704, 354], [756, 308], [802, 263]],
];
function punktAuf(s, t) {
  const u = 1 - t;
  const g = s.length === 2 ? [u, t] : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1].map((x) => s.reduce((summe, p, i) => summe + p[x] * g[i], 0));
}
// N + 1 Punkte: jede Teilstrecke bekommt Punkte nach ihrer Länge, die Ecken werden genau getroffen
function kurve(zug) {
  const laenge = zug.map((s) => {
    let l = 0;
    for (let k = 1; k <= 100; k++) l += Math.hypot(...punktAuf(s, k / 100).map((v, x) => v - punktAuf(s, (k - 1) / 100)[x]));
    return l;
  });
  const gesamt = laenge.reduce((a, l) => a + l, 0);
  const punkte = [zug[0][0]];
  let bisher = 0;
  zug.forEach((s, i) => {
    bisher += laenge[i];
    const anzahl = Math.round((N * bisher) / gesamt) - (punkte.length - 1);
    for (let k = 1; k <= anzahl; k++) punkte.push(punktAuf(s, k / anzahl).map((v) => Math.round(v * 10) / 10));
  });
  return punkte;
}
// Knäuel: fertige Punkte, gleich viele wie bei der 42, damit jeder Punkt sein Ziel hat
const knaeuel = [[198, 263], [206, 263], [214, 264], [221, 264], [229, 264], [236, 265], [244, 265], [251, 266], [258, 266], [265, 266], [271, 267], [278, 267], [284, 267], [290, 267], [296, 267], [301, 266], [306, 266], [310, 265], [314, 265], [318, 264], [321, 263], [324, 262], [326, 262], [328, 261], [330, 260], [331, 259], [332, 259], [333, 258], [334, 258], [335, 258], [337, 258], [338, 259], [339, 260], [341, 261], [343, 262], [346, 263], [349, 265], [353, 267], [357, 270], [362, 272], [368, 274], [374, 277], [380, 280], [388, 282], [395, 285], [404, 287], [412, 290], [421, 292], [430, 293], [439, 295], [448, 295], [456, 296], [465, 295], [473, 295], [480, 293], [487, 291], [493, 289], [498, 285], [502, 281], [505, 277], [507, 272], [509, 267], [509, 261], [508, 254], [506, 248], [503, 241], [500, 235], [496, 228], [491, 221], [485, 215], [479, 209], [474, 203], [467, 198], [462, 194], [456, 190], [450, 188], [445, 186], [441, 185], [438, 185], [435, 186], [433, 188], [432, 191], [432, 195], [433, 200], [435, 207], [438, 214], [441, 221], [446, 230], [451, 239], [457, 249], [463, 259], [469, 269], [476, 279], [482, 290], [489, 300], [495, 310], [501, 320], [506, 330], [511, 339], [515, 347], [518, 355], [521, 362], [522, 368], [522, 373], [522, 378], [520, 381], [517, 383], [514, 385], [509, 385], [504, 384], [498, 382], [491, 380], [483, 376], [475, 372], [467, 366], [459, 361], [450, 354], [442, 347], [434, 339], [427, 332], [420, 324], [413, 315], [408, 307], [404, 299], [400, 291], [398, 283], [397, 276], [398, 269], [399, 263], [402, 257], [407, 252], [412, 248], [419, 245], [427, 242], [436, 240], [446, 239], [457, 239], [469, 239], [481, 240], [493, 243], [506, 245], [518, 249], [531, 253], [543, 257], [555, 262], [566, 267], [576, 272], [585, 278], [593, 284], [600, 289], [605, 295], [609, 300], [612, 304], [613, 309], [613, 313], [611, 316], [608, 319], [603, 321], [597, 322], [590, 323], [582, 322], [572, 321], [562, 320], [551, 317], [539, 313], [527, 309], [515, 304], [503, 299], [490, 293], [479, 286], [467, 279], [457, 272], [447, 264], [438, 257], [430, 249], [423, 241], [417, 234], [413, 226], [410, 220], [408, 213], [408, 207], [409, 202], [411, 197], [415, 194], [420, 191], [425, 189], [432, 188], [439, 188], [447, 189], [456, 191], [465, 193], [474, 197], [483, 202], [493, 208], [502, 214], [510, 222], [518, 230], [526, 238], [532, 247], [538, 257], [543, 267], [547, 277], [550, 287], [552, 298], [553, 308], [553, 318], [552, 327], [550, 336], [547, 345], [543, 353], [539, 360], [534, 367], [529, 372], [523, 377], [517, 381], [512, 384], [506, 385], [501, 386], [496, 386], [491, 385], [487, 383], [484, 379], [482, 375], [480, 370], [479, 365], [480, 358], [481, 352], [483, 344], [487, 336], [491, 328], [496, 320], [502, 312], [508, 303], [515, 295], [523, 287], [531, 279], [540, 272], [548, 265], [556, 259], [565, 253], [572, 248], [580, 244], [586, 240], [592, 238], [597, 236], [602, 235], [605, 235], [606, 235], [607, 237], [607, 239], [605, 241], [602, 245], [598, 249], [592, 253], [586, 258], [578, 263], [569, 268], [560, 274], [550, 279], [540, 284], [529, 289], [519, 294], [508, 298], [498, 302], [489, 305], [480, 307], [472, 309], [465, 310], [459, 311], [454, 310], [450, 309], [448, 308], [448, 305], [448, 302], [450, 298], [454, 294], [459, 290], [464, 285], [471, 280], [479, 274], [488, 269], [498, 263], [508, 258], [518, 252], [529, 247], [540, 242], [551, 238], [561, 234], [572, 231], [582, 228], [591, 225], [599, 224], [607, 222], [615, 222], [621, 222], [627, 222], [632, 223], [636, 225], [639, 227], [642, 230], [644, 232], [645, 235], [646, 239], [647, 242], [647, 246], [647, 249], [647, 253], [647, 256], [647, 259], [647, 262], [648, 265], [648, 268], [649, 270], [651, 272], [652, 274], [655, 275], [657, 276], [660, 277], [664, 277], [668, 278], [672, 277], [676, 277], [681, 276], [687, 276], [692, 275], [698, 274], [704, 273], [711, 272], [717, 271], [723, 270], [730, 269], [737, 268], [744, 267], [751, 266], [758, 265], [765, 265], [772, 264], [779, 264], [787, 264], [794, 263], [802, 263]];
const ziel = kurve(ZUG);
if (knaeuel.length !== ziel.length) throw new Error(`Punktzahl passt nicht: ${knaeuel.length} / ${ziel.length}`);

const figur = (x, spiegeln, brille) => `<g transform="translate(${x} 402)${spiegeln ? ' scale(-1 1)' : ''}"><g class="wippt">
<path d="M-2-190c4 32 3 64-2 98M-4-92c-10 20-20 32-22 48-2 16-8 30-18 42l22 3M-4-92c14 14 24 30 24 48 0 16 4 30 8 42l22 2M-1-168c22 20 46 26 78 26M-1-160c18 26 48 32 84 20"/><circle cx="84" cy="-139" r="9" fill="#FFFBF5"/>
<circle cx="0" cy="-222" r="34" fill="#FFFBF5"/>${brille ? '<path d="M-12-206Q1-190 14-206" stroke-width="4"/>' : '<path d="M-12-206Q1-190 14-206" stroke-width="4"/>'}
${brille ? '<g stroke-width="3"><circle cx="-12" cy="-223" r="10.5"/><circle cx="15" cy="-223" r="10.5"/><path d="M-1.5-224.5q3-2.5 6 0M-22.5-225l-9-2"/></g><circle cx="-10.5" cy="-222.5" r="3.2" fill="currentColor" stroke="none"/><circle cx="16.5" cy="-222.5" r="3.2" fill="currentColor" stroke="none"/>' : '<circle cx="-10" cy="-223" r="4.2" fill="currentColor" stroke="none"/><circle cx="15" cy="-223" r="4.2" fill="currentColor" stroke="none"/>'}
<path d="M-33-240c-1-24 13-39 34-39s35 14 34 38Z" fill="#FFCB04"/><path d="M-38-240c26-4 58-4 86 1M-5-278c-3 11-3 22-2 35M11-277c4 10 4 21 3 34"/></g></g>`;

const k = s.kontakt;
const tel = `tel:${k.telefon.replace(/[^\d+]/g, '')}`;
const impressum = s.impressum.split('## Haftungsausschluss')[0];
const datenschutz = `**Verantwortliche:** ${s.firma}, ${s.person.name}, ${k.adresse.strasse}, ${k.adresse.plz} ${k.adresse.ort}, [${k.email}](mailto:${k.email})

Diese Seite verwendet **keine Cookies** und **kein Tracking**. Schrift und Zeichnung sind in der Seite enthalten, es wird nichts von anderen Servern geladen.

Beim Aufruf speichert der Hosting-Anbieter technisch notwendige Daten (z. B. IP-Adresse, Datum und Uhrzeit, Browsertyp) in Server-Logfiles. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einem sicheren und stabilen Betrieb).

Wenn Sie uns schreiben oder anrufen, verarbeiten wir Ihre Angaben zur Bearbeitung der Anfrage (Art. 6 Abs. 1 lit. b DSGVO). Wir löschen sie, sobald die Anfrage erledigt ist und keine gesetzlichen Aufbewahrungspflichten entgegenstehen.

Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch (Art. 15 bis 21 DSGVO). Beschwerden sind bei der Österreichischen Datenschutzbehörde möglich (Barichgasse 40–42, 1030 Wien, [dsb.gv.at](https://www.dsb.gv.at)).`;
const punkte = (p) => JSON.stringify(p.map((q) => q.map((v) => Math.round(v * 10) / 10)).flat());
const pfad = (p) => `M${p.map((q) => q.join(' ')).join('L')}`;

fs.writeFileSync(path.join(__dirname, 'index.html'), `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gruppe 42 – Hier wird gerade ent-wickelt</title>
<meta name="description" content="Unternehmensberatung in Wien. Diesmal sind wir selbst dran: Unsere Website wird umgebaut. Wir sind telefonisch und per E-Mail für Sie da.">
<link rel="canonical" href="${s.website_url}/">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta name="theme-color" content="#FFFBF5">
<meta property="og:type" content="website">
<meta property="og:locale" content="de_AT">
<meta property="og:url" content="https://gruppe42.seitenschwung.com/">
<meta property="og:title" content="Gruppe 42 – Hier wird gerade ent-wickelt">
<meta property="og:description" content="Unternehmensberatung in Wien. Diesmal sind wir selbst dran: Unsere Website wird umgebaut. Wir sind telefonisch und per E-Mail für Sie da.">
<meta property="og:image" content="https://gruppe42.seitenschwung.com/teilen.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Zwei Strichmännchen mit Bauhelmen halten einen gelben Faden, der die Zahl 42 bildet">
<meta name="twitter:card" content="summary_large_image">
<style>
@font-face{font-family:Raleway;src:${schrift('normal')};font-weight:200 700}
@font-face{font-family:Raleway;src:${schrift('italic')};font-weight:200 700;font-style:italic}
@font-face{font-family:Handschrift;src:url(data:font/woff2;base64,${b64('handschrift.woff2')}) format("woff2")}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:#FFFBF5;color:#2E2520;font:300 18px/1.6 Raleway,"Helvetica Neue",Arial,sans-serif}
.innen{width:100%;max-width:1100px;margin:0 auto;padding-inline:clamp(20px,5vw,64px)}
main{flex:1;padding-block:clamp(24px,4vh,44px) 12px}
.strich{display:flex;height:44px;margin-top:-4px;fill:none;stroke:#FFCB04;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}
.strich svg{display:block;height:44px;overflow:visible}
.strich svg:first-child{flex:1;min-width:0}
.strich svg:last-child{flex:none;width:76px}
.logo{display:block;width:150px;height:auto}
h1{margin:clamp(24px,5vh,52px) 0 0;font-weight:700;font-size:clamp(34px,10.6vw,92px);line-height:1.08;letter-spacing:-.02em}
em{position:relative;z-index:0;display:inline-block;font:400 1.22em/1 Handschrift,cursive;letter-spacing:0;white-space:nowrap;transform:rotate(-2deg)}
em svg{position:absolute;z-index:-1;left:-4%;bottom:-2%;width:108%;height:46%;overflow:visible}
.kreis{position:relative;display:inline-block;margin-inline:.2em}
.kreis svg{position:absolute;left:-14%;top:-22%;width:128%;height:150%;overflow:visible}
.kontakt .ruf{display:flex;align-items:flex-end;gap:2px;width:100%;margin:0 0 -4px 4px;font:400 25px/1 Handschrift,cursive;transform:rotate(-2deg)}
.ruf svg{width:44px;height:36px;margin-bottom:-12px}
.zeile{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:24px 40px;margin-top:clamp(20px,3vh,32px)}
.zeile>div:first-child{flex:1 1 380px}
.zeile p{margin:0;font-size:clamp(18px,1.6vw,21px);line-height:1.45}
.zeile p{text-wrap:balance}
.zeile .angebot{margin-bottom:8px;font-size:clamp(23px,2.2vw,30px);line-height:1.2;font-weight:600}
.zeile .text{margin-top:8px;max-width:30em}
.bild{display:block;width:100%;height:auto;margin:clamp(20px,3.5vh,40px) 0 0;color:#2E2520;overflow:visible}
.faden{fill:none;stroke:#FFCB04;stroke-width:8}
.kontakt{display:flex;flex-wrap:wrap;gap:12px;flex:0 1 470px}
.kontakt a{display:inline-flex;align-items:center;min-height:56px;padding:0 28px;border:1.5px solid #2E2520;border-radius:99px;color:#2E2520;font-size:19px;font-weight:600;text-decoration:none;font-feature-settings:"lnum"}
.kontakt a:first-of-type,.kontakt a:hover{background:#FFCB04;border-color:#FFCB04}
.band{height:22px;background:repeating-linear-gradient(-45deg,#FFCB04 0 26px,#2E2520 26px 52px)}
footer{padding-block:18px 28px;font-size:16px}
details{border-bottom:1px solid #D9D2CA}
summary{padding-block:12px;font-weight:600;cursor:pointer}
details div{max-width:720px;padding-bottom:16px}
a{color:inherit}
:focus-visible{outline:3px solid #2E2520;outline-offset:3px;border-radius:4px}
.spielt .wippt{animation:wippen 2.4s ease-in-out 2}
.nochmal{visibility:hidden;display:block;min-height:44px;margin:4px auto 0;padding:0 16px;border:0;background:none;color:inherit;font:inherit;font-size:16px;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
@keyframes wippen{50%{transform:rotate(-4deg)}}
@media(max-width:640px){.kontakt{width:100%}.faden{stroke-width:11}.bild{stroke-width:7}.kontakt a{width:100%;justify-content:center}}
</style>
</head>
<body>
<main><div class="innen">
<img class="logo" src="data:image/png;base64,${b64('logo-schwarz.png')}" alt="Gruppe 42" width="150" height="55">
<div class="strich" aria-hidden="true"><svg viewBox="0 0 1000 44" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" d="M1 27C160 20 300 33 480 29S840 32 1000 32"/></svg><svg viewBox="0 0 76 44"><path d="M0 32c18 0 38 8 53 4 18-5 23-24 8-31-14-6-32 5-29 19 3 13 25 16 34 5 8-11-4-24-17-21-13 2-17 17-8 25 9 7 23 0 23-11 0-9-13-13-21-7-9 6-4 20 7 20 9 0 14-8 12-15"/></svg></div>
<h1>Hier wird gerade <em>ent-wickelt.<svg viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true"><path d="M6 22C90 8 300 6 396 14c-40 6-250 10-372 22 90-4 250-6 350-2" fill="none" stroke="#FFCB04" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/></svg></em></h1>
<div class="zeile"><div>
<p class="angebot">Diesmal sind wir <span class="kreis">selbst<svg viewBox="0 0 120 60" preserveAspectRatio="none" aria-hidden="true"><path d="M70 5C30 1 4 14 4 31c0 18 28 25 60 24 30-1 53-10 52-28C115 10 82 3 44 9" fill="none" stroke="#FFCB04" stroke-width="4" stroke-linecap="round"/></svg></span> dran.</p>
<p class="text">Wir sind weiterhin gerne für Sie da.</p>
</div>
<div class="kontakt" id="kontakt"><p class="ruf">Einfach anrufen!<svg viewBox="0 0 44 36" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12c12-7 22-2 23 18M17 23l9 8 6-11"/></svg></p><a href="${tel}">${h.esc(k.telefon)}</a><a href="mailto:${h.esc(k.email)}">${h.esc(k.email)}</a></div>
</div>
<svg class="bild" id="bild" viewBox="66 112 868 296" role="img" aria-label="Zeichnung: Zwei lachende Strichmännchen mit gelben Bauhelmen formen aus einem Faden die Zahl 42" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path class="faden" id="faden" d="${pfad(ziel)}"/>${figur(114, false, false)}${figur(886, true, true)}</svg>
<button class="nochmal" id="nochmal" type="button">Faden ent-wickeln</button>
</div></main>
<div class="band"></div>
<footer><div class="innen">
<details><summary>Impressum</summary><div>${h.markdown(impressum)}</div></details>
<details><summary>Datenschutz</summary><div>${h.markdown(datenschutz)}</div></details>
</div></footer>
<script>
(function(){
var A=${punkte(knaeuel)},B=${punkte(ziel)},f=document.getElementById('faden'),bild=document.getElementById('bild'),knopf=document.getElementById('nochmal');
var ruhig=matchMedia('(prefers-reduced-motion: reduce)').matches,laeuft=false;
// Knäuel zeigen (KNAEUEL), dann in DAUER zur 42 ent-wickeln und stehen lassen
var KNAEUEL=1500,DAUER=3300;
function weich(x){return x*x*(3-2*x)}
function zeichne(w){var d='';for(var i=0;i<A.length;i+=2)d+=(i?'L':'M')+(A[i]+(B[i]-A[i])*w).toFixed(1)+' '+(A[i+1]+(B[i+1]-A[i+1])*w).toFixed(1);f.setAttribute('d',d)}
function spiele(warten){
if(laeuft)return;
laeuft=true;knopf.style.visibility='hidden';bild.classList.add('spielt');zeichne(0);
var start=null;
requestAnimationFrame(function schritt(t){
if(start===null)start=t;
var z=t-start-warten,w=z<=0?0:Math.min(1,z/DAUER);
zeichne(weich(w));
if(w<1)return requestAnimationFrame(schritt);
laeuft=false;bild.classList.remove('spielt');knopf.textContent='Noch einmal ent-wickeln';knopf.style.visibility='visible'})}
zeichne(0);
bild.style.cursor='pointer';
bild.addEventListener('click',function(){spiele(ruhig?0:500)});
knopf.addEventListener('click',function(){spiele(ruhig?0:500)});
// Bewegung reduziert: das Knäuel wartet, bis jemand den Knopf drückt
if(ruhig){knopf.style.visibility='visible';return}
// sonst von selbst, sobald die Zeichnung wirklich zu sehen ist
var w=new IntersectionObserver(function(e){if(e.some(function(x){return x.isIntersecting})){w.disconnect();spiele(KNAEUEL)}},{threshold:.6});
w.observe(bild)})();
</script>
</body>
</html>
`);
console.log('✔ Umbau-Seite geschrieben:', path.join(__dirname, 'index.html'));
