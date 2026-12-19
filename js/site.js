'use strict';
/* ============================================================
   SITE: fills the home page from the SITE config (js/config.js). textContent only → no HTML injection.
   Nothing here needs three.js, so the page text shows up even while the 3D library is still downloading.
   ============================================================ */
const PLACEHOLDER_PHOTO = 'assets/placeholder-photo.svg';
{
  applyMeta(SITE.title, SITE.description);
  fillNav();

  $('srName').textContent = SITE.name;
  $('heroHint').textContent = SITE.hint;

  $('aboutPhoto').src = SITE.about.photo || PLACEHOLDER_PHOTO; $('aboutPhoto').alt = SITE.about.photoAlt;
  $('aboutLabel').textContent = SITE.about.label;
  $('aboutText').replaceChildren(...SITE.about.paragraphs.map(t => make('p', { textContent: t })));
  $('aboutStatus').textContent = SITE.about.status;

  $('skullLink').href = SITE.skull.href; $('skullLink').setAttribute('aria-label', SITE.skull.label);
  $('ctaLabel').textContent = SITE.cta.label; $('ctaHint').textContent = SITE.cta.hint; $('ctaLink').href = SITE.skull.href;

  tearInto($('tearPaper'),  $('tearRim'),  { bottomTorn: true });    // the About board
  tearInto($('stripPaper'), $('stripRim'), { bottomTorn: false });   // the bottom strip (runs straight to the page end)
  tearPhoto($('photoFrame'));                                         // the About photo: all four sides torn
}
