/* Zwei-Minuten-Uhr der Übung. Nichts wird gespeichert oder gesendet. */
(function(){'use strict';
var u=document.querySelector('[data-uhr]');if(!u)return;
var zeit=u.querySelector('[data-zeit]'),faden=u.querySelector('[data-faden]'),knopf=u.querySelector('[data-start]'),sag=u.querySelector('[data-ansage]'),DAUER=120,ende=0,takt=0;
function zeig(r){var s=Math.ceil(r);zeit.textContent=Math.floor(s/60)+':'+('0'+s%60).slice(-2);faden.style.strokeDashoffset=100-100*r/DAUER}
function halt(text,k){clearInterval(takt);takt=0;knopf.textContent=k;sag.textContent=text}
function tick(){var r=Math.max(0,(ende-Date.now())/1000);zeig(r);if(!r)halt('Geschafft. Und jetzt in einem Satz: Was haben Sie gehört?','Noch einmal, mit getauschten Rollen')}
knopf.addEventListener('click',function(){if(takt){halt('','Zwei Minuten starten');zeig(DAUER);return}
ende=Date.now()+DAUER*1000;zeig(DAUER);takt=setInterval(tick,250);knopf.textContent='Abbrechen';sag.textContent='Die Uhr läuft. Sie sind ganz Ohr.'});
zeig(DAUER);u.hidden=false})();
