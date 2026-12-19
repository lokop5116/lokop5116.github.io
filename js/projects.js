'use strict';
/* ============================================================
   PROJECTS (temporary page): fills the texts (SITE.projects), the top bar, the tab title and the GitHub link from the configs.
   The GitHub link is the platform with icon 'github' in js/config.js; without one the button simply stays hidden.
   Needs js/config.js, js/config.js, js/utils.js, js/chrome.js and js/nav-sand.js.
   ============================================================ */
{
  const P = SITE.projects;
  applyMeta(`${P.title} · ${SITE.title}`, fmt(P.description, { name: SITE.name }));   // keep in line with tools/sync-meta.js
  $('projectsLabel').textContent = P.title;
  $('projectsHeading').textContent = P.heading;
  $('projectsNote').textContent = P.note;
  fillNav({ home: 'index.html' });

  const github = SITE.contact.platforms.find(p => p.icon === 'github');
  if (github) {
    setLink($('projectsLink'), github.href, github.cta || fmt(SITE.contact.labels.open, { name: github.name })); $('projectsLink').hidden = false;
    if (github.handle) { $('projectsHandle').textContent = github.handle; $('projectsHandle').hidden = false; }
  }

  tearInto($('boardPaper'), $('boardRim'), { bottomTorn: true });
  startLoop(now => Nav.tick(now), .3, LITE ? 28 : 15);                                 // drives the top bar's hover effect
}
