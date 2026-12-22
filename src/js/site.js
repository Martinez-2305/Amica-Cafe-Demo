// Progressive enhancements. Everything here is optional: with JavaScript off, all content is
// visible, reviews show in full and a hero video simply shows its poster image.
(function () {
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* --- Reviews: clamp long text behind a "Read more" toggle.
         Clamp every card first, then measure them all, so the page is laid out once. --- */
  var reviews = [];
  document.querySelectorAll('[data-review]').forEach(function (card) {
    var text = card.querySelector('.rcard__text');
    var button = card.querySelector('.rcard__more');
    if (!text || !button) return;
    text.classList.add('is-clamped');
    reviews.push({ text: text, button: button });
  });
  reviews.forEach(function (r) { r.fits = r.text.scrollHeight <= r.text.clientHeight + 2; });
  reviews.forEach(function (r) {
    var text = r.text, button = r.button;
    if (r.fits) { text.classList.remove('is-clamped'); return; }
    button.hidden = false;
    button.addEventListener('click', function () {
      var open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!open));
      text.classList.toggle('is-clamped', open);
      button.textContent = open ? 'Read more' : 'Show less';
    });
  });

  /* --- Hero background video: plays only when motion is welcome, and can be paused --- */
  var video = document.querySelector('[data-hero-video]');
  var toggle = document.querySelector('[data-hero-video-toggle]');
  if (video && toggle) {
    var setLabel = function () { toggle.textContent = video.paused ? 'Play background video' : 'Pause background video'; };
    toggle.hidden = false;
    toggle.addEventListener('click', function () {
      if (video.paused) video.play(); else video.pause();
    });
    video.addEventListener('play', setLabel);
    video.addEventListener('pause', setLabel);
    if (!reduceMotion) { var p = video.play(); if (p && p.catch) p.catch(function () {}); }
    setLabel();
  }

  /* --- Inline videos: play muted while at least half on screen, pause otherwise.
         Reduced-motion visitors get the cover image and a Play button instead. --- */
  document.querySelectorAll('[data-inview-video]').forEach(function (video) {
    var button = video.parentElement.querySelector('[data-video-toggle]');
    var userPaused = reduceMotion;
    var label = function () { if (button) button.textContent = video.paused ? 'Play video' : 'Pause video'; };
    // Start (and loop back) at data-start, so the clip opens inside the café.
    var start = Number(video.getAttribute('data-start')) || 0;
    video.addEventListener('loadedmetadata', function () { if (start && video.currentTime < start) video.currentTime = start; });
    video.addEventListener('ended', function () { video.currentTime = start; var p = video.play(); if (p && p.catch) p.catch(function () {}); });
    video.addEventListener('play', label);
    video.addEventListener('pause', label);
    if (button) {
      button.hidden = false;
      button.addEventListener('click', function () {
        if (video.paused) { userPaused = false; var p = video.play(); if (p && p.catch) p.catch(function () {}); }
        else { userPaused = true; video.pause(); }
      });
    }
    label();
    if (!('IntersectionObserver' in window)) return;
    new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting && !userPaused) { video.preload = 'auto'; var p = video.play(); if (p && p.catch) p.catch(function () {}); }
        else if (!entry.isIntersecting && !video.paused) video.pause();
      });
    }, { threshold: 0.5 }).observe(video);
  });

  /* --- Light reveal on scroll. Only elements below the first screen are ever hidden,
         and only once this script is running. --- */
  if (reduceMotion) return;
  // [selector, animation, stagger siblings?]
  var groups = [
    ['.section-head, .page-intro, .menu-cat__head, .menu-nav, .faq, .enquiry, .form-notice, .placeholder-block:not(.placeholder-block--portrait)', 'up', false],
    ['.visit-card, .food-grid li, .rcards li, .option, .steps li, .menu-group, .menu-notes > div, .fact-group, .site-footer__grid > div', 'up', true],
    ['.owner__media, .split > div:first-child:not(.owner__media)', 'left', false],
    ['.note, .facts--visit, .split > div:last-child:not(:first-child), .split > dl', 'right', false],
    ['.menu-figure, .cta-band .container, .hero__media', 'zoom', false],
    ['.reviews-band__score', 'pop', false]
  ];
  // Anything at or above the reveal line is shown, so content you jump past (End key,
  // anchor links, fast scrolling) is never left hidden.
  var pending = [];
  var queued = false;
  function check() {
    queued = false;
    var line = window.innerHeight * 0.9;
    // Measure everything first, then change classes, so each check costs one layout.
    var tops = pending.map(function (el) { return el.getBoundingClientRect().top; });
    pending = pending.filter(function (el, i) {
      if (tops[i] > line) return true;
      el.classList.add('is-visible');
      return false;
    });
    if (!pending.length) {
      window.removeEventListener('scroll', request);
      window.removeEventListener('resize', request);
    }
  }
  function request() { if (!queued) { queued = true; window.requestAnimationFrame(check); } }

  // Pick the elements and read their positions first; only then mark them, so setting up
  // the reveals costs a single layout however many elements there are.
  var picked = [];
  var seen = [];
  var fold = window.innerHeight * 0.92;
  groups.forEach(function (group) {
    document.querySelectorAll(group[0]).forEach(function (el) {
      if (seen.indexOf(el) !== -1 || el.closest('.hero-b')) return;
      seen.push(el);
      picked.push({ el: el, group: group, top: el.getBoundingClientRect().top });
    });
  });
  picked.forEach(function (p) {
    var el = p.el;
    if (p.top < fold) return; // already on screen: leave alone
    if (p.group[2] && el.parentElement) {
      var index = Array.prototype.indexOf.call(el.parentElement.children, el);
      el.style.transitionDelay = Math.min(index, 5) * 110 + 'ms';
    }
    el.setAttribute('data-anim', p.group[1]);
    el.classList.add('reveal');
    pending.push(el);
  });
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request);
  window.addEventListener('load', request);
  request();
  // If the page is opened at an anchor or focus moves into hidden content, show it at once.
  document.addEventListener('focusin', function (e) {
    var hidden = e.target.closest && e.target.closest('.reveal:not(.is-visible)');
    if (hidden) hidden.classList.add('is-visible');
  });
})();
