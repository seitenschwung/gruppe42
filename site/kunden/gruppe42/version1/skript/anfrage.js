(()=>{const mail=document.querySelector('.kontaktband a[href^="mailto:"]');if(!mail)return;
const band=mail.closest('.kontaktband'),basis=mail.getAttribute('href').split('?')[0];let hinweis;
document.addEventListener('click',e=>{const a=e.target.closest('main a[href="#kontakt"]');if(!a)return;
const n=a.querySelector('.sr-only'),b=a.closest('.b-an'),h=b&&b.querySelector('h3');
const thema=((n&&n.textContent.replace(/^[\s:]+/,''))||(h&&h.textContent)||'').replace(/\s+/g,' ').trim();if(!thema)return;
mail.href=basis+'?subject='+encodeURIComponent('Anfrage: '+thema);
if(!hinweis){hinweis=document.createElement('p');hinweis.className='anfrage-thema';hinweis.setAttribute('role','status');band.querySelector('h2').parentElement.append(hinweis)}
hinweis.textContent='Ihr Thema: '+thema})})();
