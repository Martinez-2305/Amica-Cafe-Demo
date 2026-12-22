// Static site generator: reads src/data/*.json and writes plain HTML/CSS/JS to dist/.
// Zero runtime dependencies. Usage: node scripts/build.mjs [--mode=demo|live]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent, resolveConfig, validateContent } from '../src/lib/content.mjs';
import { esc, renderField, renderFacility, price } from '../src/lib/render.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const content = loadContent();
const config = resolveConfig({ mode: arg('mode'), formDelivery: arg('form'), endpoint: content.site.enquiries?.formspreeEndpoint });
const { business: biz, hire, menu, assets, reviews, site } = content;

const check = validateContent(content, config);
if (check.errors.length) {
  console.error(`\nBuild stopped (${config.mode} mode):\n` + check.errors.map((e) => `  ✗ ${e}`).join('\n'));
  process.exit(1);
}

const demo = config.mode === 'demo';
const F = (field) => renderField(field, config.mode);
const name = biz.identity.name.value;
const hireField = Object.fromEntries(hire.sections.flatMap((s) => s.fields.map((f) => [f.key, f])));
const img = Object.fromEntries(assets.images.map((i) => [i.id, i]));
const directionsOk = biz.location.directionsUrl.status === 'confirmed';

// Line icons used across pages (stroke-drawn, coloured by the surrounding text).
const ICONS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
  <symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 21.5s-7-6-7-11.5a7 7 0 0 1 14 0c0 5.5-7 11.5-7 11.5z"/><circle cx="12" cy="10" r="2.6"/></symbol>
  <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.75"/><path d="M12 7.25V12l3.25 2"/></symbol>
  <symbol id="i-table" viewBox="0 0 24 24"><path d="M4 10.5h16M8.5 10.5V19M15.5 10.5V19M2.5 7v12M2.5 14.5h3.5v4.5M21.5 7v12M21.5 14.5H18v4.5"/></symbol>
  <symbol id="i-car" viewBox="0 0 24 24"><path d="M3.5 16.5v-4l2-5.5h13l2 5.5v4z"/><path d="M3.5 12.5h17"/><circle cx="7.5" cy="16.5" r="1.75"/><circle cx="16.5" cy="16.5" r="1.75"/><path d="M5.5 18.25V20M18.5 18.25V20"/></symbol>
  <symbol id="i-cake" viewBox="0 0 24 24"><path d="M3.5 20.5h17"/><path d="M5 20.5v-7a1.5 1.5 0 0 1 1.5-1.5h11a1.5 1.5 0 0 1 1.5 1.5v7"/><path d="M5 15.5c1.4 1 2.8 1 4.2 0s2.8-1 4.2 0 2.8 1 4.2 0"/><path d="M12 12V8.5"/><path d="M12 4.5c1 1.2 1 2.3 0 3-1-.7-1-1.8 0-3z"/></symbol>
  <symbol id="d-cup" viewBox="0 0 64 64"><path d="M12 26h32v12a14 14 0 0 1-14 14h-4a14 14 0 0 1-14-14z"/><path d="M44 30h4a6 6 0 0 1 0 12h-4"/><path d="M8 58h44"/><path d="M22 18c-3-3 3-6 0-9M30 18c-3-3 3-6 0-9M38 18c-3-3 3-6 0-9"/></symbol>
  <symbol id="d-crepe" viewBox="0 0 64 64"><path d="M8 46 32 12l24 34z"/><path d="M8 46c8 6 40 6 48 0"/><path d="M22 34c4 2 16 2 20 0M18 40c6 3 22 3 28 0"/><circle cx="32" cy="24" r="2"/></symbol>
</svg>`;

function picture(id, { sizes, eager = false, alt } = {}) {
  const a = img[id];
  const set = (ext) => a.widths.map((w) => `/img/${id}-${w}.${ext} ${w}w`).join(', ');
  const largest = a.widths[a.widths.length - 1];
  return `<picture>
    <source type="image/webp" srcset="${set('webp')}" sizes="${sizes}">
    <img src="/img/${id}-${largest}.jpg" srcset="${set('jpg')}" sizes="${sizes}" width="${a.width}" height="${a.height}" alt="${esc(alt ?? a.alt)}" ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}>
  </picture>`;
}

// Muted, looping video that plays only while on screen (site.js) and never for reduced-motion visitors.
function inlineVideo(id, { caption = true } = {}) {
  const v = assets.videos.find((x) => x.id === id);
  const p = img[v.poster];
  return `<figure class="inline-video">
      <div class="inline-video__frame">
        <video data-inview-video${v.start ? ` data-start="${v.start}"` : ""} muted playsinline preload="none" poster="/img/${p.id}-${p.widths[p.widths.length - 1]}.jpg" width="${v.width}" height="${v.height}" aria-label="${esc(v.label)}">
          <source src="/media/${esc(v.file)}" type="video/mp4">
        </video>
        <button class="inline-video__toggle" type="button" data-video-toggle hidden>Play video</button>
      </div>
      ${caption ? `<figcaption>Inside the café · ${esc(v.duration)}</figcaption>` : ''}
    </figure>`;
}

const NAV = [
  { href: '/menu/', label: 'Menu', short: 'Menu' },
  { href: '/private-hire/', label: 'Private Hire & Groups', short: 'Hire' },
  { href: '/visit/', label: 'Visit Us', short: 'Visit' },
];
const current = (href, here) => (href === here ? ' aria-current="page"' : '');

function layout({ here, title, description, body, scripts = '' }) {
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}${demo ? ' (website preview)' : ''}</title>
<meta name="description" content="${esc(description)}">
${demo ? '<meta name="robots" content="noindex, nofollow">' : (here.endsWith('/') ? `<link rel="canonical" href="${esc(site.url + here)}">` : '')}
<meta name="theme-color" content="#f6efe6">
<link rel="preload" href="/fonts/source-sans-3-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/bree-serif-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>/*INLINE_CSS*/</style>
<link rel="icon" href="/img/favicon.png" type="image/png">
<script>document.documentElement.classList.add('js')</script>
</head>
<body>
${ICONS}
<a class="skip-link" href="#main">Skip to main content</a>
${demo ? '<div class="demo-notice" role="note"><p>Website preview. Some details are awaiting confirmation.</p></div>' : ''}
<header class="site-header">
  <div class="container site-header__inner">
    <a class="site-logo" href="/"${current('/', here)}><img src="/img/logo-light-160.png" srcset="/img/logo-light-160.png 160w, /img/logo-light-320.png 320w" sizes="(min-width: 56em) 120px, 90px" width="320" height="258" alt="${esc(name)} – home" fetchpriority="high"></a>
    ${directionsOk ? `<a class="site-header__cta" href="${esc(biz.location.directionsUrl.value)}" rel="noopener"><svg class="icon" aria-hidden="true"><use href="#i-pin"/></svg>Get Directions</a>` : ''}
    <button class="nav-toggle" type="button" data-nav-toggle aria-expanded="false" aria-controls="site-nav"><span class="nav-toggle__bars" aria-hidden="true"></span><span class="nav-toggle__label">Menu</span></button>
    <nav class="site-nav" id="site-nav" aria-label="Main">
      <ul>
        <li><a href="/"${current('/', here)}>Home</a></li>
        ${NAV.map((n) => `<li><a href="${n.href}"${current(n.href, here)}>${esc(n.label)}</a></li>`).join('\n        ')}
        ${directionsOk ? `<li class="site-nav__panel-only"><a href="${esc(biz.location.directionsUrl.value)}" rel="noopener">Get directions</a></li>` : ''}
      </ul>
    </nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer">
  <div class="container">
    <div class="site-footer__grid">
      <div>
        <img class="site-footer__logo" src="/img/logo-light-160.png" srcset="/img/logo-light-160.png 160w, /img/logo-light-320.png 320w" sizes="144px" width="320" height="258" alt="${esc(name)}" loading="lazy" decoding="async">
        <p>${F(biz.policies.walkIns)}</p>
      </div>
      <div>
        <h2>Explore</h2>
        <ul>
          <li><a href="/">Home</a></li>
          ${NAV.map((n) => `<li><a href="${n.href}">${esc(n.label)}</a></li>`).join('\n          ')}
        </ul>
      </div>
      <div>
        <h2>Find us</h2>
        <p>${F(biz.location.address)}</p>
        <p><a href="/visit/">Opening hours and visiting details</a></p>
        ${biz.google ? `<p><a href="${esc(biz.google.profileUrl)}" rel="noopener">Find us on Google</a></p>` : ''}
      </div>
      <div>
        <h2>Gatherings</h2>
        <p>Celebrations, community groups and meetups.</p>
        <p><a href="/private-hire/">Private hire and group enquiries</a></p>
      </div>
    </div>
    <div class="site-footer__base">
      <p>${demo ? 'This is a website preview, not a live site.' : `© ${new Date().getFullYear()} ${esc(name)}`}</p>
      <ul class="site-footer__legal">
        <li><a href="/privacy/">Privacy policy${demo ? ' (draft)' : ''}</a></li>
        <li><a href="/cookies/">Cookies policy${demo ? ' (draft)' : ''}</a></li>
      </ul>
      <p class="site-footer__credit">Created by <a href="https://www.martkamdigital.com/" rel="noopener">MartKam Digital</a></p>
    </div>
  </div>
</footer>
<nav class="mobile-actions" aria-label="Quick links">
  ${[NAV[0], NAV[2], NAV[1]].map((n) => `<a href="${n.href}"${current(n.href, here)}>${n.short}</a>`).join('\n  ')}
</nav>
<script src="/js/navigation.js" defer></script>
<script src="/js/site.js" defer></script>
${scripts}
</body>
</html>
`;
}

/* ---------- Shared fragments ---------- */
const hoursPending = biz.hours.opening.every((d) => d.status === 'pending');
// Consecutive days with the same hours are grouped: "Mon – Tue: Closed".
const hourGroups = [];
for (const d of biz.hours.opening) {
  const last = hourGroups[hourGroups.length - 1];
  if (last && last.html === F(d)) last.to = d.day;
  else hourGroups.push({ from: d.day, to: d.day, html: F(d) });
}
const hoursSummary = hoursPending
  ? `<p><span class="pending">[Opening hours to be confirmed]</span></p>`
  : `<ul class="hours-summary">${hourGroups.map((g) => `<li><span>${g.from === g.to ? g.from.slice(0, 3) : `${g.from.slice(0, 3)} – ${g.to.slice(0, 3)}`}</span> <span>${g.html}</span></li>`).join('')}</ul>`;

// The Google "G" marks where each review was posted (attribution only).
const GOOGLE_G = '<svg class="rcard__g" viewBox="0 0 48 48" width="18" height="18" role="img" aria-label="Posted on Google"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

/* Google reviews: real, quoted excerpts. Hidden on a live build until the client approves them. */
const showReviews = biz.google && (demo || reviews.clientApproved);
const asOf = biz.google ? new Date(biz.google.retrieved).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const ratingLine = biz.google ? `Rated ${biz.google.rating} out of 5 from ${biz.google.reviewCount} Google reviews (as of ${asOf}).` : '';
const stars = (n) => `<span class="stars" role="img" aria-label="${n} out of 5 stars">${'★'.repeat(n)}<span class="stars__off">${'★'.repeat(5 - n)}</span></span>`;
const reviewsSection = (placement, heading) => !showReviews ? '' : `
<section class="reviews-band" aria-labelledby="reviews-h">
  <div class="container">
    <p class="eyebrow">Google reviews</p>
    <h2 id="reviews-h">${heading}</h2>
    <p class="reviews-band__score"><b>${biz.google.rating}</b><span class="stars" aria-hidden="true">★★★★★</span><span>${biz.google.reviewCount} Google reviews · as of ${asOf}</span></p>
    <ul class="rcards">
      ${reviews.reviews.filter((r) => r.placement === placement).map((r) => `<li><article class="rcard" data-review>
        <span class="rcard__avatar" aria-hidden="true">${esc(r.name.charAt(0))}</span>
        ${stars(r.rating)}
        <p class="rcard__text">${esc(r.text)}</p>
        <button class="rcard__more" type="button" aria-expanded="false" hidden>Read more</button>
        <p class="rcard__who"><strong>${esc(r.name)}</strong> · Google review ${GOOGLE_G}</p>
      </article></li>`).join('')}
    </ul>
    <a class="reviews-band__link" href="${esc(biz.google.profileUrl)}" rel="noopener">Read all ${biz.google.reviewCount} reviews on Google →</a>
  </div>
</section>`;

const visitCard = (icon, title, body, link) => `<article class="visit-card">
    <span class="visit-card__icon"><svg class="icon" aria-hidden="true"><use href="#i-${icon}"/></svg></span>
    <h3>${title}</h3>
    ${body}
    ${link}
  </article>`;
const essentials = () => `<div class="visit-cards">
  ${visitCard('pin', 'Where', `<p>${F(biz.location.address)}</p>`, directionsOk ? `<a href="${esc(biz.location.directionsUrl.value)}" rel="noopener">Get directions</a>` : '<a href="/visit/">Plan your visit</a>')}
  ${visitCard('clock', 'Opening hours', hoursSummary, '<a href="/visit/#hours">Full hours</a>')}
  ${visitCard('table', 'Tables', `<p>${F(biz.policies.walkIns)}</p>`, '<a href="/private-hire/">Planning a gathering?</a>')}
</div>`;

const factList = (all) => { const fields = all.filter((f) => !f.onEnquiry); const rest = all.length - fields.length; return `<dl class="facts">
  ${fields.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${F(f)}</dd></div>`).join('\n  ')}
${rest ? `<div><dt>Everything else</dt><dd>Discussed with the team when you enquire.</dd></div>` : ''}
</dl>`; };

const section = (id) => hire.sections.find((s) => s.id === id);

/* ---------- Hero (full-width image or video) ---------- */
const heroCfg = assets.hero;
const heroImg = img[heroCfg.type === 'video' && heroCfg.videoPoster ? heroCfg.videoPoster : heroCfg.image];
const heroVideoFile = heroCfg.type === 'video' && heroCfg.video ? path.join(root, 'src/media', heroCfg.video) : null;
const useVideo = heroVideoFile && fs.existsSync(heroVideoFile);
if (heroCfg.type === 'video' && !useVideo) console.log('  ! hero video not found in src/media/ – using the image instead');
const heroSet = (ext) => heroImg.widths.map((w) => `/img/${heroImg.id}-${w}.${ext} ${w}w`).join(', ');
const heroLargest = heroImg.widths[heroImg.widths.length - 1];
// The hero photo (or video) sits behind the headline panel only; the row below shows a round
// food photo with the walk-in note and, when reviews may be shown, the rating and one quote.
const heroQuote = reviews.reviews.find((r) => r.heroQuote);
const plate = img['crepe-berries'];
const heroSection = `<section class="hero-b">
  <div class="container">
    <div class="hero-b__panel">
      ${useVideo
        ? `<video class="hero-b__bg" data-hero-video muted loop playsinline preload="metadata" poster="/img/${heroImg.id}-${heroLargest}.jpg" style="object-position:${esc(heroCfg.position)}" aria-hidden="true" tabindex="-1"><source src="/media/${esc(heroCfg.video)}" type="video/mp4"></video>`
        : `<picture>
        <source type="image/webp" srcset="${heroSet('webp')}" sizes="(min-width: 75rem) 75rem, 100vw">
        <img class="hero-b__bg" src="/img/${heroImg.id}-${heroLargest}.jpg" srcset="${heroSet('jpg')}" sizes="(min-width: 75rem) 75rem, 100vw" width="${heroImg.width}" height="${heroImg.height}" alt="" fetchpriority="high" style="object-position:${esc(heroCfg.position)}">
      </picture>`}
      <svg class="hero-b__doodle hero-b__doodle--l" aria-hidden="true"><use href="#d-cup"/></svg>
      <svg class="hero-b__doodle hero-b__doodle--r" aria-hidden="true"><use href="#d-crepe"/></svg>
      <h1>Breakfast, Lunch &amp; Fresh Crepes Made With Love at ${esc(name)}</h1>
      <p class="hero-b__lead">Two friends, one dream café. Anna and Anita serve breakfast, lunch, crepes and desserts${biz.location.area.status === 'confirmed' ? ` in ${esc(biz.location.area.value)}` : ''}, made the way they would want it themselves.</p>
      <div class="hero-b__actions">
        <a class="hero-b__cta" href="/menu/">See our menu</a>
        <a class="hero-b__cta hero-b__cta--ghost" href="/private-hire/">Explore Private Hire</a>
      </div>
      ${useVideo ? '<button class="hero-b__toggle" type="button" data-hero-video-toggle hidden>Pause background video</button>' : ''}
    </div>
    <div class="hero-b__row">
      <p class="hero-b__left">Breakfast, lunch &amp; <em>fresh crepes</em> all day<small>${F(biz.policies.walkIns)}</small></p>
      <div class="hero-b__plate"><picture>
        <source type="image/webp" srcset="${plate.widths.map((w) => `/img/crepe-berries-${w}.webp ${w}w`).join(', ')}" sizes="(min-width: 86.75rem) 26rem, (min-width: 53.375rem) 30vw, 16rem">
        <img src="/img/crepe-berries-800.jpg" srcset="${plate.widths.map((w) => `/img/crepe-berries-${w}.jpg ${w}w`).join(', ')}" sizes="(min-width: 86.75rem) 26rem, (min-width: 53.375rem) 30vw, 16rem" width="${plate.width}" height="${plate.height}" alt="${esc(plate.alt)}">
      </picture></div>
      <div class="hero-b__right">${showReviews && heroQuote ? `
        <p class="hero-b__rating"><strong>${biz.google.rating}</strong>${stars(5)}<small>(${biz.google.reviewCount} Google reviews)</small></p>
        <blockquote>“${esc(heroQuote.short)}”</blockquote>
        <p class="hero-b__cite">${esc(heroQuote.name)} · Google review</p>` : ''}
      </div>
    </div>
  </div>
</section>`;

/* ---------- Home ---------- */
const FOOD = [
  { id: 'avocado-toast-tea', label: 'Breakfast', href: '/menu/#breakfast', sizes: '(min-width: 56em) 55vw, (min-width: 30em) 50vw, 100vw' },
  { id: 'toasted-sandwich', label: 'Lunch', href: '/menu/#lunch', sizes: '(min-width: 56em) 40vw, (min-width: 30em) 50vw, 100vw' },
  { id: 'bagel-salmon', label: 'Bagels', href: '/menu/#bagels', sizes: '(min-width: 56em) 40vw, (min-width: 30em) 50vw, 100vw' },
  { id: 'crepe-cookies-white-chocolate', label: 'Crepes', href: '/menu/#crepes', sizes: '(min-width: 56em) 55vw, (min-width: 30em) 50vw, 100vw' },
];

const home = layout({
  here: '/',
  title: `${name} – breakfast, lunch and fresh crepes`,
  description: `${name} serves cooked breakfasts, toasties, bagels and sweet and savoury crepes. Walk-ins welcome.`,
  body: `
${heroSection}

<section class="visit-band" aria-labelledby="essentials-h">
  <div class="container">
    <h2 class="visually-hidden" id="essentials-h">Visiting essentials</h2>
    ${essentials()}
  </div>
</section>

<section class="section" aria-labelledby="food-h">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">Food and drink</p>
      <h2 id="food-h">From the first plate of the morning to something sweet</h2>
      <p class="lead">A few photographs from the café. Follow any of them to that part of the menu.</p>
    </div>
    <ul class="food-grid">
      ${FOOD.map((f) => `<li><a href="${f.href}">${picture(f.id, { sizes: f.sizes })}<span>${f.label}</span></a></li>`).join('\n      ')}
    </ul>
    <div class="btn-row"><a class="btn btn--ghost" href="/menu/">See the full menu</a></div>
  </div>
</section>

${reviewsSection('home', 'What visitors say')}

<section class="section section--surface section-rule" aria-labelledby="owner-h">
  <div class="container split split--center split--narrow-first">
    <div class="owner__media">
      ${biz.identity.ownerPhoto.status === 'confirmed'
        ? picture(biz.identity.ownerPhoto.value, { sizes: '(min-width: 56em) 26rem, 90vw' })
        : demo ? `<div class="placeholder-block placeholder-block--portrait" role="img" aria-label="${esc(biz.identity.ownerPhoto.placeholder)}"><p>${esc(biz.identity.ownerPhoto.placeholder)}</p></div>` : ''}
    </div>
    <div>
      <p class="eyebrow">Meet the owners</p>
      <h2 id="owner-h">The people behind ${esc(name)}</h2>
      <div class="note">
        <p class="note__label">Our story</p>
        <p>${F(biz.identity.ownerBio)}</p>
        ${biz.identity.ownerQuote?.status === 'confirmed' ? `<figure class="note__quote"><blockquote><p>“${esc(biz.identity.ownerQuote.value)}”</p></blockquote><figcaption>${esc(biz.identity.ownerQuote.attribution)}</figcaption></figure>` : `<p class="note__sign">${F(biz.identity.ownerName)}</p>`}
      </div>
    </div>
  </div>
</section>

<section class="section section--blush" aria-labelledby="hire-h">
  <div class="container split split--center">
    <div>
      <p class="eyebrow">Private hire &amp; groups</p>
      <h2 id="hire-h">Bringing people together?</h2>
      <p class="lead">Everyday visits need no booking. For a celebration or a group meetup, tell us what you are planning and we will take it from there.</p>
      <div class="options options--stacked">
        <div class="option">
          <h3>Celebrations</h3>
          <p>Birthdays, children’s birthday parties, christenings, First Holy Communions and family gatherings.</p>
        </div>
        <div class="option">
          <h3>Groups and meetups</h3>
          <p>Business meetings, community groups, networking and one-off or regular get-togethers.</p>
        </div>
      </div>
      <div class="btn-row"><a class="btn" href="/private-hire/">Private hire and groups</a></div>
    </div>
    <figure class="feature-photo feature-photo--video">
      ${inlineVideo('inside')}
    </figure>
  </div>
</section>

<section class="section visit-hello" aria-labelledby="visit-h">
  <div class="container">
    <div class="visit-hello__head">
      <div>
        <p class="eyebrow">Visit us</p>
        <h2 id="visit-h">Come and say hello</h2>
        <p class="visit-hello__note">${F(biz.policies.walkIns)}</p>
      </div>
      <div class="btn-row">
        ${directionsOk ? `<a class="btn" href="${esc(biz.location.directionsUrl.value)}" rel="noopener">Get directions</a>` : ''}
        <a class="btn btn--ghost" href="/visit/">Plan your visit</a>
      </div>
    </div>
    <div class="visit-cards visit-cards--four">
      ${visitCard('pin', 'Address', `<p>${F(biz.location.address)}</p>`, '<a href="/visit/">How to find us</a>')}
      ${visitCard('clock', 'Opening hours', hoursSummary, '<a href="/visit/#hours">Full hours</a>')}
      ${visitCard('car', 'Parking', `<p>${F(biz.practical.parking)}</p>`, '<a href="/visit/">Getting here</a>')}
      ${visitCard('cake', 'Gatherings', '<p>Celebrations, children’s parties, business meetings and group meetups.</p>', '<a href="/private-hire/">Private hire and groups</a>')}
    </div>
  </div>
</section>
${biz.google && biz.contact.facebook.status === 'confirmed' ? `
<section class="cta-band" aria-labelledby="follow-h">
  <div class="container">
    <h2 id="follow-h">Keep up with ${esc(name)}</h2>
    <p>See what is new at the café on Facebook, or read what visitors say on Google.</p>
    <div class="btn-row">
      <a class="btn btn--light" href="${esc(biz.contact.facebook.value)}" rel="noopener">${esc(name)} on Facebook</a>
      <a class="btn btn--outline-light" href="${esc(biz.google.profileUrl)}" rel="noopener">Find us on Google</a>
    </div>
  </div>
</section>` : ''}`,
});

/* ---------- Menu ---------- */
const PANELS = new Set(['breakfast-extras', 'milkshakes', 'desserts', 'belgian-hot-chocolate']);

function menuItem(item) {
  const priceHtml = item.variants
    ? ''
    : `<span class="menu-item__dots" aria-hidden="true"></span><span class="menu-item__price">${price(item.price)}</span>`;
  const variants = item.variants
    ? `<ul class="menu-item__variants">${item.variants.map((v) => `<li><span>${esc(v.label)}</span><span class="menu-item__dots" aria-hidden="true"></span><span class="menu-item__price">${price(v.price)}</span></li>`).join('')}</ul>`
    : '';
  const options = item.options ? `<p class="menu-item__desc">${esc(item.options.label)}: ${esc(item.options.values.join(', '))}</p>` : '';
  const confirm = item.needsConfirmation && demo ? `<p class="menu-item__desc"><span class="pending">Prices per option to be confirmed</span></p>` : '';
  return `<li class="menu-item" id="${item.id}">
          <div class="menu-item__row"><p class="menu-item__name">${esc(item.name)}</p>${priceHtml}</div>
          ${item.description ? `<p class="menu-item__desc">${esc(item.description)}</p>` : ''}${options}${variants}${confirm}
        </li>`;
}

function menuGroup(group, headingLevel) {
  const cls = ['menu-group', PANELS.has(group.id) ? 'menu-group--panel' : '', group.title ? '' : 'menu-group--wide'].filter(Boolean).join(' ');
  return `<div class="${cls}" id="${group.id}">
      ${group.title ? `<${headingLevel}>${esc(group.title)}</${headingLevel}>` : ''}
      <ul class="menu-list${!group.title && group.items.length >= 4 ? ' menu-list--cols' : ''}">
        ${group.items.map(menuItem).join('\n        ')}
      </ul>
    </div>`;
}

const menuCategory = (cat) => `<section class="menu-cat" id="${cat.id}" aria-labelledby="${cat.id}-h">
    <div class="menu-cat__head">
      <h2 id="${cat.id}-h">${esc(cat.title)}</h2>
      ${cat.intro ? `<p>${esc(cat.intro)}</p>` : ''}
    </div>
    <div class="menu-groups menu-groups--cols">
    ${cat.groups.map((g) => menuGroup(g, 'h3')).join('\n    ')}
    </div>
  </section>`;

const pdfSrc = path.join(root, menu.source.file);
const pdfMb = (fs.statSync(pdfSrc).size / 1048576).toFixed(1);
const cats = menu.categories;
const crepesIndex = cats.findIndex((c) => c.id === 'crepes');

const menuPage = layout({
  here: '/menu/',
  title: `Menu – ${name}`,
  description: `The ${name} menu: breakfast, lunch, bagels, salads, crepes, milkshakes and desserts, with prices.`,
  body: `
<div class="container">
  <div class="page-intro">
    <p class="eyebrow">Menu</p>
    <h1>What we are serving</h1>
    <p class="lead">Breakfast, lunch, crepes and something sweet. ${F(biz.policies.walkIns)}</p>
  </div>
  <nav class="menu-nav" aria-label="Menu sections">
    <ul>
      ${cats.map((c) => `<li><a href="#${c.id}">${esc(c.title)}</a></li>`).join('\n      ')}
      <li><a href="#menu-notes">Allergens &amp; notes</a></li>
    </ul>
  </nav>
  ${cats.slice(0, crepesIndex).map(menuCategory).join('\n  ')}
  <figure class="menu-figure">${picture('crepe-savoury', { sizes: '(min-width: 75rem) 75rem, 95vw' })}</figure>
  ${cats.slice(crepesIndex).map(menuCategory).join('\n  ')}
</div>

<section class="section" id="menu-notes" aria-labelledby="menu-notes-h">
  <div class="container">
    <h2 id="menu-notes-h">Good to know</h2>
    <div class="menu-notes">
      <div>
        <h3>Allergens and dietary needs</h3>
        <p>${F(menu.pending.allergens)}</p>
        <p>Please do not rely on dish names or photographs to judge whether something is suitable for you.</p>
      </div>
      <div>
        <h3>Serving times</h3>
        <p>${F(menu.pending.servingTimes)}</p>
      </div>
      <div>
        <h3>Original menu</h3>
        <p><a href="/downloads/amica-cafe-menu.pdf">Open original menu PDF</a> (PDF, ${pdfMb} MB)</p>
        ${menu.source.clientApprovedCurrent ? '' : '<p><span class="pending">Prices and dishes are taken from the supplied menu and await confirmation that it is current</span></p>'}
      </div>
    </div>
    <div class="btn-row"><a class="btn" href="/visit/">Plan your visit</a></div>
  </div>
</section>`,
});

/* ---------- Private hire ---------- */
// Enquiry form. "preview" validates and shows a local summary; "formspree" posts to Formspree
// (a normal form submission, so Formspree's hosted CAPTCHA works with no extra code here).
const live = config.formDelivery === 'formspree';
const typeChips = Object.entries({ birthday: 'Birthday', 'childrens-party': 'Children’s birthday party', christening: 'Christening', communion: 'First Holy Communion', family: 'Family gathering', business: 'Business meeting', networking: 'Networking meeting', community: 'Community meetup', other: 'Something else' })
  .map(([key, label]) => '<label class="chip"><input type="radio" id="type-' + key + '" name="Gathering type" value="' + esc(key === 'other' ? 'Other' : label) + '" data-field="type" required><span>' + esc(label) + '</span></label>').join('\n              ');
const contactLine = [biz.contact.phone, biz.contact.email].every((f) => f.status === 'confirmed')
  ? 'Prefer to talk? Call <a href="tel:' + esc(biz.contact.phone.value.replace(/\s+/g, '')) + '">' + esc(biz.contact.phone.value) + '</a> or email <a href="mailto:' + esc(biz.contact.email.value) + '">' + esc(biz.contact.email.value) + '</a>.'
  : '';
const formHtml = config.formDelivery === 'disabled' ? `
    <div class="enquiry-card"><p class="enquiry-card__note">Online enquiries are not available yet. ${F(hireField['enquiries.contact'])}</p></div>` : `
    <div class="enquiry-card">
      ${live ? '' : '<p class="form-notice" role="note">Demo form. Use sample details only. Nothing will be sent to the café.</p>'}
      <noscript><p class="form-notice">${live ? 'Please fill in the fields marked as required, then press Send enquiry.' : 'This demo form needs JavaScript to show its preview. Nothing can be sent from this page.'}</p></noscript>
      <div class="error-summary" id="enquiry-errors" role="alert" tabindex="-1" hidden>
        <h3>Please check these details</h3>
        <ul></ul>
      </div>
      <form class="enquiry" id="enquiry-form" data-delivery="${live ? 'formspree' : 'preview'}" ${live ? `action="${esc(config.endpoint)}" method="POST" accept-charset="UTF-8"` : 'method="post"'} autocomplete="on">
        ${live ? '<input type="hidden" name="_subject" id="subject" value="New enquiry from the Amica Café website">' : '<input type="hidden" id="subject">'}
        <p class="enquiry__honey" aria-hidden="true"><label>Leave this empty <input type="text" name="_gotcha" tabindex="-1" autocomplete="off"></label></p>

        <fieldset class="enquiry__step">
          <legend><span class="enquiry__num" aria-hidden="true">1</span> What are you planning?</legend>
          <div class="field" role="radiogroup" aria-labelledby="type-label" aria-describedby="type-error">
            <span class="label visually-hidden" id="type-label">Type of gathering</span>
            <div class="chips">
              ${typeChips}
            </div>
            <span class="field-error" id="type-error"></span>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="guests">Number of guests</label>
              <input type="text" inputmode="numeric" pattern="[0-9]*" id="guests" name="Number of guests" placeholder="e.g. 20" required aria-describedby="guests-error">
              <span class="field-error" id="guests-error"></span>
            </div>
            <div class="field" role="radiogroup" aria-labelledby="frequency-label" aria-describedby="frequency-error">
              <span class="label" id="frequency-label">How often?</span>
              <div class="chips chips--two">
                <label class="chip"><input type="radio" id="frequency-one-off" name="How often" value="one-off" data-field="frequency" checked><span>One-off</span></label>
                <label class="chip"><input type="radio" id="frequency-recurring" name="How often" value="recurring" data-field="frequency"><span>Regular</span></label>
              </div>
              <span class="field-error" id="frequency-error"></span>
            </div>
          </div>
          <div class="field" id="recurrence-field">
            <label for="recurrence">How often would you like to meet? <span class="optional">(optional)</span></label>
            <input type="text" id="recurrence" name="Recurrence details" placeholder="e.g. first Monday of each month">
          </div>
        </fieldset>

        <fieldset class="enquiry__step">
          <legend><span class="enquiry__num" aria-hidden="true">2</span> When?</legend>
          <div class="field-row">
            <div class="field">
              <label for="date">Preferred date</label>
              <input type="date" id="date" name="Preferred date" min="${new Date().toISOString().slice(0, 10)}" aria-describedby="date-error">
              <span class="field-error" id="date-error"></span>
            </div>
            <div class="field">
              <label for="time">Preferred time <span class="optional">(optional)</span></label>
              <input type="time" id="time" name="Preferred time">
            </div>
          </div>
          <div class="check"><input type="checkbox" id="dateUndecided" name="Date not decided" value="Yes"><label for="dateUndecided">I haven’t decided on a date yet</label></div>
        </fieldset>

        <fieldset class="enquiry__step">
          <legend><span class="enquiry__num" aria-hidden="true">3</span> Your details</legend>
          <div class="field">
            <label for="name">Name</label>
            <input type="text" id="name" name="Name" autocomplete="name" required aria-describedby="name-error">
            <span class="field-error" id="name-error"></span>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="email">Email</label>
              <input type="email" id="email" name="email" autocomplete="email" inputmode="email" required aria-describedby="email-error">
              <span class="field-error" id="email-error"></span>
            </div>
            <div class="field">
              <label for="phone">Phone <span class="optional">(optional)</span></label>
              <input type="tel" id="phone" name="Phone" autocomplete="tel" inputmode="tel">
            </div>
          </div>
          <div class="field">
            <label for="notes">Anything else? <span class="optional">(optional)</span></label>
            <span class="hint" id="notes-hint">Food ideas, timings or questions. Please don’t include health or medical details.</span>
            <textarea id="notes" name="Message" rows="4" aria-describedby="notes-hint"></textarea>
          </div>
        </fieldset>

        <div class="enquiry__submit">
          <button class="btn enquiry__button" type="submit" data-submit-button data-label="${live ? 'Send enquiry' : 'Preview enquiry'}" disabled>${live ? 'Send enquiry' : 'Preview enquiry'}</button>
          <p class="enquiry__after">${live ? 'You may be asked to tick a quick “I’m not a robot” check before your enquiry is sent. The team will be in touch to talk through the details.' : 'Nothing is sent in this demo.'}</p>
          ${contactLine ? `<p class="enquiry__after">${contactLine}</p>` : ''}
        </div>
      </form>
      ${live ? '' : `<section class="review" id="enquiry-review" tabindex="-1" aria-labelledby="review-h" hidden>
        <p class="review__banner">Preview only. Your enquiry has not been sent.</p>
        <h3 id="review-h">Your enquiry details</h3>
        <dl></dl>
        <div class="btn-row"><button class="btn btn--ghost" type="button" data-edit>Edit details</button></div>
      </section>`}
    </div>`;

const hirePage = layout({
  here: '/private-hire/',
  title: `Private hire and groups – ${name}`,
  description: `Celebrations, community groups and meetups at ${name}.`,
  scripts: config.formDelivery !== 'disabled' ? '<script type="module" src="/js/enquiry.js"></script>' : '',
  body: `
<section class="hero-split">
  <div class="container hero-split__grid">
    <div class="hero-split__text">
      <p class="eyebrow">Private hire &amp; groups</p>
      <h1>Gatherings at ${esc(name)}</h1>
      <p class="lead">From family celebrations to regular community meetups. Tell us what you have in mind and the café will come back to you about what is possible.</p>
      <div class="btn-row"><a class="btn" href="#enquiry">${demo ? 'Preview enquiry' : 'Make an enquiry'}</a></div>
    </div>
    <div class="hero-split__media">
      ${picture('celebration-table', { sizes: '(min-width: 75rem) 40rem, (min-width: 56em) 52vw, 92vw', eager: true })}
    </div>
  </div>
</section>

<section class="section section--blush" aria-labelledby="options-h">
  <div class="container">
    <h2 id="options-h">Two kinds of gathering</h2>
    <div class="options">
      <div class="option">
        <h3>Celebrations</h3>
        <p>For the occasions families mark together.</p>
        <ul><li>Birthdays</li><li>Children’s birthday parties</li><li>Christenings</li><li>First Holy Communions</li><li>Family gatherings</li></ul>
      </div>
      <div class="option">
        <h3>Groups and meetups</h3>
        <p>For people who want a welcoming place to meet.</p>
        <ul><li>Business meetings</li><li>Community groups</li><li>Networking meetings</li><li>One-off get-togethers</li><li>Regular meetups</li></ul>
      </div>
    </div>
  </div>
</section>

${reviewsSection('hire', 'Celebrations held here')}

<section class="section" aria-labelledby="space-h">
  <div class="container split split--narrow-first">
    <div>
      <p class="eyebrow">Space and arrangements</p>
      <h2 id="space-h">How it works in the café</h2>
      <p>A gathering might use the whole café, part of it or a group of tables. The details below will be confirmed by the café.</p>
    </div>
    <div>
      <div class="fact-group"><h3>Celebrations</h3>${factList(section('celebrations').fields)}</div>
      <div class="fact-group"><h3>Groups and meetups</h3>${factList(section('groups').fields)}</div>
      <div class="fact-group"><h3>The space</h3>${factList(section('venue').fields)}</div>
    </div>
  </div>
</section>

<section class="section section--surface section-rule" aria-labelledby="catering-h">
  <div class="container split split--narrow-first">
    <div>
      <p class="eyebrow">Food and drink</p>
      <h2 id="catering-h">Feeding your guests</h2>
      <p>You can see what the café serves day to day on the <a href="/menu/">menu</a>. Arrangements for gatherings are listed here.</p>
    </div>
    <div>${factList(section('catering').fields)}</div>
  </div>
</section>

${demo || hireField['photos.eventAssets'].status === 'confirmed' ? `<section class="section" aria-labelledby="gallery-h">
  <div class="container">
    <div class="section-head">
      <p class="eyebrow">The space</p>
      <h2 id="gallery-h">Take a look inside</h2>
      <p class="lead">A walk through the café, and two gatherings we have hosted.</p>
    </div>
    ${hireField['photos.eventAssets'].status === 'confirmed' ? `<div class="space-gallery">
      ${inlineVideo('inside')}
      <div class="space-gallery__photos">
        <figure>${picture('party-setup', { sizes: '(min-width: 56em) 34rem, 92vw' })}<figcaption>Set up for an 18th birthday</figcaption></figure>
        <figure>${picture('celebration-table', { sizes: '(min-width: 56em) 34rem, 92vw' })}<figcaption>Set up for a celebration</figcaption></figure>
      </div>
    </div>` : `<div class="placeholder-block"><p>${esc(hireField['photos.eventAssets'].placeholder)}</p></div>`}
  </div>
</section>` : ''}

<section class="section section--blush" aria-labelledby="steps-h">
  <div class="container">
    <h2 id="steps-h">What happens next</h2>
    <ol class="steps">
      <li><h3>Share your plans</h3><p>Tell the café the occasion, a rough date and how many people you expect.</p></li>
      <li><h3>The café reviews availability</h3><p>Your request is checked against what the café can accommodate.</p></li>
      <li><h3>Arrangements are confirmed directly</h3><p>The café agrees the details with you in person, by phone or by email.</p></li>
    </ol>
  </div>
</section>

<section class="section" aria-labelledby="faq-h">
  <div class="container split split--narrow-first">
    <div>
      <p class="eyebrow">Questions</p>
      <h2 id="faq-h">Practical details</h2>
    </div>
    <div class="faq">
      ${hire.faq.filter((q) => q.fields.some((k) => !hireField[k].onEnquiry)).map((q) => `<details>
        <summary>${esc(q.question)}</summary>
        <dl>${q.fields.filter((k) => !hireField[k].onEnquiry).map((k) => `<div><dt>${esc(hireField[k].label)}</dt><dd>${F(hireField[k])}</dd></div>`).join('')}</dl>
      </details>`).join('\n      ')}
      ${Object.values(hireField).some((f) => f.onEnquiry) ? `<details>
        <summary>What about prices, deposits, food and decorations?</summary>
        <dl><div><dd>Every gathering is arranged individually, so prices, deposits, catering, decorations and timings are discussed with the team when you enquire.</dd></div></dl>
      </details>` : ''}
    </div>
  </div>
</section>

<section class="section section--surface section-rule" id="enquiry" aria-labelledby="enquiry-h">
  <div class="container split split--narrow-first">
    <div>
      <p class="eyebrow">Enquiry</p>
      <h2 id="enquiry-h">Tell us about your gathering</h2>
      <p class="lead">It only takes a minute. Share a few details and the team will get back to you to talk through what is possible.</p>
      <ul class="enquiry-promises">
        <li>No commitment: this is just an enquiry</li>
        <li>Parties and groups of up to 45 guests</li>
        <li>Any day by arrangement, finishing by 10pm</li>
      </ul>
    </div>
    <div>${formHtml}
    </div>
  </div>
</section>

<section class="section" aria-labelledby="everyday-h">
  <div class="container">
    <h2 id="everyday-h">Just popping in?</h2>
    <p class="lead">${F(biz.policies.walkIns)}</p>
    <div class="btn-row"><a class="btn btn--ghost" href="/visit/">Opening hours and how to find us</a></div>
  </div>
</section>`,
});

/* ---------- Visit ---------- */
const addressOk = biz.location.address.status === 'confirmed';
const directions = addressOk && biz.location.directionsUrl.status === 'confirmed'
  ? `<p><a class="btn" href="${esc(biz.location.directionsUrl.value)}" rel="noopener">Get directions</a></p>`
  : demo ? `<p><span class="pending">${esc(biz.location.directionsUrl.placeholder)}</span></p>` : '';

const contactRow = (label, f, hrefFor, text) => {
  if (f.status === 'confirmed') return `<div><dt>${label}</dt><dd><a href="${esc(hrefFor(f.value))}">${esc(text || f.value)}</a></dd></div>`;
  return demo ? `<div><dt>${label}</dt><dd>${F(f)}</dd></div>` : '';
};

const visitPage = layout({
  here: '/visit/',
  title: `Visit us – ${name}`,
  description: `Opening hours, location and practical information for visiting ${name}. Walk-ins welcome.`,
  body: `
<div class="container">
  <div class="hero__grid" style="padding-block: clamp(2.5rem, 1.5rem + 4vw, 5rem)">
    <div>
      <p class="eyebrow">Visit us</p>
      <h1>Find a table and stay a while</h1>
      <p class="lead">${F(biz.policies.walkIns)}</p>
      <address class="address" style="margin-top:var(--s5)">${F(biz.location.address)}</address>
      <div style="margin-top:var(--s4)">${directions}</div>
      ${biz.google ? `<p style="margin-top:var(--s4)">${ratingLine}<br><a class="arrow-link" href="${esc(biz.google.profileUrl)}" rel="noopener">View ${esc(name)} on Google</a></p>` : ''}
    </div>
    <div class="hero__media">${picture('latte', { sizes: '(min-width: 56em) 30rem, 90vw', eager: true })}</div>
  </div>
</div>

<section class="section section--surface section-rule" id="hours" aria-labelledby="hours-h">
  <div class="container split">
    <div>
      <h2 id="hours-h">Opening hours</h2>
      <table class="hours">
        <caption class="visually-hidden">Opening hours by day</caption>
        <tbody>
          ${biz.hours.opening.map((d) => `<tr><th scope="row">${d.day}</th><td>${F(d)}</td></tr>`).join('\n          ')}
        </tbody>
      </table>
    </div>
    <div>
      <h3>Kitchen and food service</h3>
      <p>${F(biz.hours.kitchen)}</p>
      <h3 style="margin-top:var(--s6)">Bank holidays</h3>
      <p>${F(biz.hours.bankHolidays)}</p>
      <h3 style="margin-top:var(--s6)">Tables</h3>
      <p>${F(biz.policies.walkIns)}</p>
    </div>
  </div>
</section>

<section class="section" aria-labelledby="practical-h">
  <div class="container split">
    <div>
      <h2 id="practical-h">Getting here</h2>
      <dl class="facts">
        <div><dt>Parking</dt><dd>${F(biz.practical.parking)}</dd></div>
      </dl>
      <h2 style="margin-top:var(--s7)">Get in touch</h2>
      <dl class="facts">
        ${contactRow('Telephone', biz.contact.phone, (v) => `tel:${v.replace(/\s+/g, '')}`)}
        ${contactRow('Email', biz.contact.email, (v) => `mailto:${v}`)}
        ${contactRow('Facebook', biz.contact.facebook, (v) => v, `${name} on Facebook`)}
      </dl>
    </div>
    <div>
      <h2>Facilities</h2>
      <ul class="facilities">
        ${biz.facilities.filter((f) => demo || f.available !== null).map((f) => `<li><span>${esc(f.label)}</span><span>${renderFacility(f, config.mode)}</span></li>`).join('\n        ')}
      </ul>
    </div>
  </div>
</section>

<section class="section section--blush" aria-labelledby="visit-hire-h">
  <div class="container">
    <h2 id="visit-hire-h">Coming as a group?</h2>
    <p class="lead">Everyday visits need no booking. For celebrations and group meetups, please use the hire enquiry so the café can plan for you.</p>
    <div class="btn-row"><a class="btn" href="/private-hire/">Private hire and groups</a></div>
  </div>
</section>`,
});

/* ---------- Privacy ---------- */
const privacyPage = layout({
  here: '/privacy/',
  title: `Privacy policy – ${name}`,
  description: `How the ${name} website${demo ? ' preview' : ''} handles information.`,
  body: `
<div class="container prose">
  <div class="page-intro">
    ${demo ? '<p class="draft-flag">Draft – describes this website preview only</p>' : ''}
    <h1>Privacy policy</h1>
    <p class="lead">${demo ? 'This page explains what this website preview does and does not do with information. It is not yet the café’s final privacy notice.' : `This page explains what the ${esc(name)} website does and does not do with your information.`}</p>
  </div>
  ${live ? `<h2>The enquiry form</h2>
  <ul>
    <li>When you send an enquiry, the details you enter (your name, email, phone if given, and your gathering details) are sent to the café using <a href="https://formspree.io/legal/privacy-policy" rel="noopener">Formspree</a>, a form service that emails them to the café and keeps a copy in the café's Formspree account.</li>
    <li>To block spam, Formspree may ask you to complete a quick check (Google reCAPTCHA) on its own page before your enquiry is sent. That check happens on Formspree's site, not on this one.</li>
    <li>The café uses your details only to reply to your enquiry and arrange your gathering.</li>
    <li>How long enquiries are kept: ${demo ? '<span class="pending">[Retention period to be agreed]</span>' : 'only for as long as the café needs them to reply to you and arrange your gathering. After that they are deleted from the café’s email and Formspree account.'}</li>
  </ul>` : `<h2>The demo enquiry form</h2>
  <ul>
    <li>Anything you type into the enquiry form stays in your browser's memory while the page is open.</li>
    <li>The form has no submission endpoint. Nothing is sent to the café or to anyone else.</li>
    <li>Nothing you type is saved to your device, and it is gone when you leave or reload the page.</li>
  </ul>`}
  <h2>Tracking and cookies</h2>
  <ul>
    <li>No analytics, advertising or marketing tracking is installed on this ${demo ? 'preview' : 'website'}.</li>
    <li>The site itself sets no cookies, which is why there is no cookie banner. See the <a href="/cookies/">cookies policy</a>.</li>
    <li>Fonts and images are served from this site rather than from third parties.</li>
  </ul>
  <h2>Hosting</h2>
  <p>${demo ? 'Whichever service hosts this preview' : 'This website is hosted by Hostinger, which'} may keep standard technical logs, such as IP addresses and the pages requested, as most web hosts do. Those logs are controlled by the hosting provider.</p>
  <h2>${demo ? 'Still to be confirmed' : 'Who is responsible for your information'}</h2>
  <ul>
    <li>Business responsible for this website: ${F(biz.identity.legalName)}, ${F(biz.location.address)}. Contact: ${F(biz.contact.email)}</li>
    ${live ? '' : '<li>How real enquiries will be handled once the form is live: <span class="pending">[Enquiry processing, retention and contact details to be agreed]</span></li>'}
    ${demo ? '' : '<li>You can ask to see, correct or delete the details you sent in an enquiry by emailing the café. You can also complain to the Information Commissioner’s Office (ico.org.uk).</li>'}
  </ul>
  <div class="btn-row" style="margin-bottom:var(--section)"><a class="btn btn--ghost" href="/">Return to the home page</a></div>
</div>`,
});

/* ---------- Cookies ---------- */
const cookiesPage = layout({
  here: '/cookies/',
  title: `Cookies policy – ${name}`,
  description: `How this ${name} website uses cookies and similar technologies.`,
  body: `
<div class="container prose">
  <div class="page-intro">
    ${demo ? '<p class="draft-flag">Draft – describes this website preview only</p>' : ''}
    <h1>Cookies policy</h1>
    <p class="lead">This page explains what this website stores on your device. The short answer is: nothing.</p>
  </div>
  <h2>Cookies this site sets</h2>
  <ul>
    <li>This website does not set any cookies.</li>
    <li>It does not use local storage or any other way of saving information on your device.</li>
    <li>Because nothing is stored, there is no cookie banner and nothing for you to accept or decline.</li>
  </ul>
  <h2>Analytics and advertising</h2>
  <ul>
    <li>No analytics, advertising or social-media tracking is installed.</li>
    <li>Fonts, images and scripts are served from this website, not from third parties.</li>
  </ul>
  <h2>Links to other websites</h2>
  <p>Some links take you to other services, such as Google Maps, Google reviews and Facebook${live ? ", and sending an enquiry takes you to Formspree, which may show a Google reCAPTCHA check" : ""}. Those websites set their own cookies under their own policies once you are on them. This site has no control over that.</p>
  <h2>If this changes</h2>
  <p>If analytics, an embedded map, a booking tool or anything else that uses cookies is added later, this page will be updated first and, where the law requires it, you will be asked for consent before any non-essential cookie is set.</p>
  ${demo ? `<h2>Still to be confirmed</h2>
  <ul>
    <li>Who to contact with questions about this policy: ${F(biz.contact.email)}</li>
    <li>Cookies set by the hosting provider, if any: <span class="pending">[To be checked once the live host is chosen]</span></li>
  </ul>` : `<h2>Questions</h2>
  <p>If you have any questions about this policy, email ${F(biz.contact.email)}.</p>`}
  <p>See also the <a href="/privacy/">privacy policy</a>.</p>
  <div class="btn-row" style="margin-bottom:var(--section)"><a class="btn btn--ghost" href="/">Return to the home page</a></div>
</div>`,
});

/* ---------- 404 ---------- */
const notFound = layout({
  here: '/404.html',
  title: `Page not found – ${name}`,
  description: 'The page you were looking for could not be found.',
  body: `
<div class="container">
  <div class="page-intro" style="padding-bottom:var(--section)">
    <p class="eyebrow">Page not found</p>
    <h1>That page is not on the menu</h1>
    <p class="lead">The address may have changed, or the link may be out of date. These should help:</p>
    <div class="btn-row">
      <a class="btn" href="/">Home</a>
      <a class="btn btn--ghost" href="/menu/">Menu</a>
      <a class="btn btn--ghost" href="/visit/">Visit Us</a>
    </div>
  </div>
</div>`,
});

/* ---------- Write output ---------- */
fs.rmSync(dist, { recursive: true, force: true });
// Base path: '' when the site sits at the root of a domain, or e.g. '/Amica-Cafe-Demo' when it
// is served from a sub-folder (GitHub Pages project sites). Set with --base= or BASE_PATH.
const base = (arg('base') ?? process.env.BASE_PATH ?? '').replace(/\/+$/, '');
if (base && !base.startsWith('/')) { console.error('Base path must start with "/"'); process.exit(1); }
const withBase = (html) => !base ? html : html
  .replace(/((?:href|src|poster)=")\/(?!\/)/g, `$1${base}/`)
  .replace(/srcset="([^"]+)"/g, (m, list) => `srcset="${list.split(', ').map((p) => (p.startsWith('/') ? base + p : p)).join(', ')}"`);
// The stylesheets are small (about 10 KB compressed), so every page carries them inline:
// the first paint never waits for a separate CSS download. Comments and spacing are trimmed.
const inlineCss = ['tokens.css', 'global.css']
  .map((f) => fs.readFileSync(path.join(root, 'src/styles', f), 'utf8'))
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\s*([{};,])\s*/g, '$1')
  .replace(/;}/g, '}')
  .replace(/url\((["']?)\/(?!\/)/g, `url($1${base}/`)
  .trim();
// Scripts get a content fingerprint (?v=…), so browsers can keep them for a year and still
// fetch a new copy the moment a file changes.
const jsVersion = Object.fromEntries(fs.readdirSync(path.join(root, 'src/js')).map((f) => [f,
  crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'src/js', f))).digest('hex').slice(0, 10)]));
const versioned = (html) => html.replace(/src="\/js\/([\w.-]+\.js)"/g, (m, f) => (jsVersion[f] ? `src="/js/${f}?v=${jsVersion[f]}"` : m));
const write = (rel, html) => {
  const file = path.join(dist, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (rel.endsWith('.html')) html = withBase(versioned(html)).replace('/*INLINE_CSS*/', () => inlineCss);
  fs.writeFileSync(file, html);
};
write('index.html', home);
write('menu/index.html', menuPage);
write('private-hire/index.html', hirePage);
write('visit/index.html', visitPage);
write('privacy/index.html', privacyPage);
write('cookies/index.html', cookiesPage);
write('404.html', notFound);

const copyDir = (from, to, filter = () => true) => {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) if (filter(f)) fs.copyFileSync(path.join(from, f), path.join(to, f));
};
copyDir(path.join(root, 'src/styles'), path.join(dist, 'css'));
if (base) for (const f of fs.readdirSync(path.join(dist, 'css'))) {
  const file = path.join(dist, 'css', f);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/url\((["']?)\/(?!\/)/g, `url($1${base}/`));
}
copyDir(path.join(root, 'src/js'), path.join(dist, 'js'));
// Module imports carry the same fingerprint as script tags.
for (const f of fs.readdirSync(path.join(dist, 'js'))) {
  const file = path.join(dist, 'js', f);
  const code = fs.readFileSync(file, 'utf8');
  const out = code.replace(/from '\.\/([\w.-]+\.js)'/g, (m, dep) => (jsVersion[dep] ? `from './${dep}?v=${jsVersion[dep]}'` : m));
  if (out !== code) fs.writeFileSync(file, out);
}
copyDir(path.join(root, 'src/fonts'), path.join(dist, 'fonts'));
// Only image derivatives that pages actually reference are published (never the raw /images folder).
const allHtml = [home, menuPage, hirePage, visitPage, privacyPage, cookiesPage, notFound].join('');
copyDir(path.join(root, 'src/img'), path.join(dist, 'img'), (f) => allHtml.includes(`/img/${f}`));
fs.mkdirSync(path.join(dist, 'media'), { recursive: true });
if (useVideo) fs.copyFileSync(heroVideoFile, path.join(dist, 'media', heroCfg.video));
// Videos are published straight from the supplied originals (no second copy in the repo).
for (const v of assets.videos || []) if (allHtml.includes(`/media/${v.file}`)) fs.copyFileSync(path.join(root, v.original), path.join(dist, 'media', v.file));
// Design prototypes (layout options for review) are copied as-is when the folder exists.
if (demo && fs.existsSync(path.join(root, 'prototypes'))) copyDir(path.join(root, 'prototypes'), path.join(dist, 'prototypes'));
fs.mkdirSync(path.join(dist, 'downloads'), { recursive: true });
fs.copyFileSync(pdfSrc, path.join(dist, 'downloads/amica-cafe-menu.pdf'));

/* ---------- robots.txt and sitemap.xml ----------
   Demo: crawlers are NOT blocked (a blocked crawler could never read the noindex tag on each
   page), and the sitemap is not advertised. Live: crawling allowed and the sitemap is listed. */
const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
${demo ? `<!-- PREVIEW BUILD. Do not submit this file to search engines.
     The addresses below use the placeholder in src/data/site.json; a live build
     (npm run build:live) writes the real address. -->
` : ''}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${site.sitemap.map((p) => `  <url>
    <loc>${esc(site.url + p.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`).join('\n')}
</urlset>
`;
const robots = demo
  ? `# ${name} - website PREVIEW (not the live site).
# Every page carries <meta name="robots" content="noindex, nofollow">.
# Crawling is deliberately not blocked here: a crawler that is blocked cannot
# read that tag, and blocked pages can still end up listed in search results.
# For real privacy, put the preview behind a password at the host.
User-agent: *
Disallow:

# No Sitemap line on purpose. A live build adds it automatically.
`
  : `# ${name}
User-agent: *
Disallow:

Sitemap: ${site.url}/sitemap.xml
`;
write('sitemap.xml', sitemap);
write('robots.txt', robots);

/* ---------- .htaccess (live build only) ----------
   For Apache/LiteSpeed hosts such as Hostinger: one canonical https address taken from
   site.url, the custom 404 page, no folder listings, the deploy's .git folder hidden,
   sensible caching and a few safe security headers. */
if (!demo) {
  if (base) { console.error('A live build is served from the domain root: do not pass --base.'); process.exit(1); }
  const host = new URL(site.url).host;
  const hostRe = host.replace(/\./g, '\\.');
  const htaccess = `# Generated by scripts/build.mjs for the live site. Edit it there, not here.
Options -Indexes
DirectoryIndex index.html
ErrorDocument 404 /404.html

# Hostinger's Git deployment keeps a .git folder in public_html: never serve it.
RedirectMatch 404 /\\.git

<IfModule mod_rewrite.c>
  RewriteEngine On
  # One address for everyone: https://${host}
  RewriteCond %{HTTPS} off [OR]
  RewriteCond %{HTTP_HOST} !^${hostRe}$ [NC]
  RewriteRule ^ https://${host}%{REQUEST_URI} [L,R=301]
</IfModule>

AddType video/mp4 .mp4
AddType font/woff2 .woff2
AddType image/webp .webp
AddType image/avif .avif

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
  # Pages load scripts with a content fingerprint (?v=…), so a changed file always has a new
  # address and the old copy can be kept for a year. Set directly: the host ignores Expires for JS.
  <FilesMatch "\\.js$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresDefault "access plus 1 hour"
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType text/javascript "access plus 1 year"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType image/webp "access plus 30 days"
  ExpiresByType image/avif "access plus 30 days"
  ExpiresByType image/jpeg "access plus 30 days"
  ExpiresByType image/png "access plus 30 days"
  ExpiresByType image/svg+xml "access plus 30 days"
  ExpiresByType video/mp4 "access plus 30 days"
  ExpiresByType font/woff2 "access plus 1 year"
  ExpiresByType application/pdf "access plus 1 day"
</IfModule>
`;
  write('.htaccess', htaccess);
}

console.log(`Built ${config.mode} site → dist/  (form: ${config.formDelivery})`);
console.log(`  ${check.total - check.pending.length} confirmed · ${check.pending.length} pending content fields`);
for (const w of check.warnings) console.log(`  ! ${w}`);
