// Two pinned stretches (hero + about, carriage + formats) with the photo and video feeds scrolling normally between them.
// Both share one timeline; `enter` is where the second one already is while it is still rising from below.
const parts = [['.story-open', 0, 0, .17], ['.story-close', .545, .59, .85]].map(([selector, enter, from, to]) => {
  const element = document.querySelector(selector);
  return {element, stage: element.querySelector('.stage'), enter, from, to, range: 1};
});
const story = document.getElementById('story');
const scenes = [...story.querySelectorAll('.scene')];
const starts = scenes.map(scene => Number(scene.dataset.at));
const carriage = story.querySelector('.carriage');
const carriageCaption = story.querySelector('.carriage-caption');
const captionText = carriageCaption.querySelector('p');
const carriageMessage = 'Ваша история заслуживает красивого начала.';
let typedCharacters = -1;
const waveSprite = carriage.querySelector('[data-sprite="wave"]');
const wingSprite = carriage.querySelector('[data-sprite="wings"]');
const waveSequence = [0, 1, 2, 3, 4, 5, 2, 1, 0, 1, 2, 3, 4, 5, 2, 1, 0];
let spritesReady = false;
let spritesAsked = false;
const phone = matchMedia('(max-width: 760px)');

// The carriage sheets are heavy, so they wait until the photos are on their way.
function loadSprites() {
spritesAsked = true;
Promise.all(['img/carriage-aligned-microphone-v2.webp', 'img/dove-flap-sheet-v1.webp'].map(src => {
  const image = new Image();
  image.src = src;
  return image.decode();
})).then(() => {
  spritesReady = true;
  carriage.classList.add('sprites-ready');
  scheduleRender();
}).catch(() => {
  // The static carriage and pigeons step in if a sheet cannot load.
  carriage.classList.add('sprites-failed');
});
}

function showSpriteFrame(element, frame, rows = 2) {
  if (element.dataset.frame === String(frame)) return;
  element.dataset.frame = String(frame);
  element.style.backgroundPosition = (frame % 2) * 100 + '% ' + Math.floor(frame / 2) * 100 / (rows - 1) + '%';
}
const scrollHint = story.querySelector('.scroll-hint');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const config = window.SITE_CONFIG || {};
const duoPanel = story.querySelector('.duo-panel');
const herSteps = [...story.querySelectorAll('.side-her .chain li')];
// His note stays one text; its words are wrapped so that phones can bring them in one after another.
const himNote = document.getElementById('gift-text');
const himWords = himNote.textContent.trim().split(/\s+/).map(word => {
  const span = document.createElement('span');
  span.className = 'him-word';
  span.textContent = word;
  return span;
});
himNote.replaceChildren(...himWords.flatMap((span, n) => n ? [' ', span] : [span]));
let pinned = false;
let activeIndex = -1;
let scheduled = false;
let lastProgress = 0;

// Colors follow the same scroll timeline as the six scenes.
const colorStops = [
  {at: 0, bg: '#231c26', surface: '#302633', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .12, bg: '#29232b', surface: '#382f37', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .165, bg: '#2b2329', surface: '#3b2f36', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .56, bg: '#2b2329', surface: '#3b2f36', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .78, bg: '#203b34', surface: '#304c42', ink: '#f5eee7', muted: '#d1cec3', accent: '#d6a18b', accentSoft: '#f1cbb7'}
];
const colorProperties = {
  bg: '--bg',
  surface: '--surface',
  ink: '--ink',
  muted: '--muted',
  accent: '--accent',
  accentSoft: '--accent-soft'
};
const themeRoot = document.documentElement;
const browserTheme = document.querySelector('meta[name="theme-color"]');
let appliedColors = '';

function blendColor(from, to, amount) {
  const channels = [];
  for (let offset = 1; offset < 7; offset += 2) {
    const start = parseInt(from.slice(offset, offset + 2), 16);
    const end = parseInt(to.slice(offset, offset + 2), 16);
    channels.push(Math.round(start + (end - start) * amount));
  }
  return channels;
}

function updateScrollColors(progress) {
  let index = 0;
  if (!reducedMotion.matches) {
    while (index < colorStops.length - 1 && progress >= colorStops[index + 1].at) index++;
  }
  const from = colorStops[index];
  const to = colorStops[Math.min(index + 1, colorStops.length - 1)];
  // 16 steps per hand-over: each step is under 1.5 colour units (invisible), but the whole page restyles 3x less often.
  const amount = reducedMotion.matches || from === to ? 0 : Math.round(ease(range(progress, from.at, to.at)) * 16) / 16;
  const colors = {};
  for (const key of Object.keys(colorProperties)) colors[key] = blendColor(from[key], to[key], amount);
  const signature = Object.values(colors).flat().join(',');
  if (signature === appliedColors) return;
  appliedColors = signature;
  themeRoot.style.colorScheme = 'dark';

  for (const [key, property] of Object.entries(colorProperties)) {
    themeRoot.style.setProperty(property, 'rgb(' + colors[key].join(',') + ')');
  }
  const background = colors.bg.join(',');
  const accent = colors.accent.join(',');
  themeRoot.style.setProperty('--header-tint', 'rgba(' + background + ',.93)');
  themeRoot.style.setProperty('--control-bg', 'rgba(' + background + ',.91)');
  themeRoot.style.setProperty('--line', 'rgba(' + accent + ',.28)');
  themeRoot.style.setProperty('--accent-hover', 'rgba(' + accent + ',.08)');
  themeRoot.style.setProperty('--glow', 'rgba(' + accent + ',.075)');
  themeRoot.style.setProperty('--backdrop', 'rgba(' + background + ',.88)');
}


function clamp(value) {
  return Math.max(0, Math.min(1, value));
}

function range(value, start, end) {
  return clamp((value - start) / (end - start));
}

function ease(value) {
  return value * value * (3 - 2 * value);
}

// Scroll frames only touch styles that actually changed: no needless style recalcs or repaints.
let styleCache = new WeakMap();
function put(element, property, value) {
  value = String(value);
  let cache = styleCache.get(element);
  if (!cache) styleCache.set(element, cache = {});
  if (cache[property] === value) return;
  cache[property] = value;
  element.style.setProperty(property, value);
}
function setInert(element, value) {
  if (element.inert !== value) element.inert = value;
}

function setLayer(element, opacity, transform) {
  put(element, 'opacity', +opacity.toFixed(4));
  put(element, 'visibility', opacity > .005 ? 'visible' : 'hidden');
  if (transform) put(element, 'transform', transform);
}

// The part on screen (or the last one passed) sets the point on the timeline.
function currentPart() {
  return parts[1].element.getBoundingClientRect().top < innerHeight ? parts[1] : parts[0];
}
// On phones the first screen and «Обо мне» are ordinary sections, one under the other.
function openFlows() {
  return pinned && phone.matches;
}
function readProgress() {
  const part = currentPart();
  const top = part.element.getBoundingClientRect().top;
  if (top > 0) return part.enter + (part.from - part.enter) * clamp((1 - top / innerHeight) * 1.45); // the carriage is in place before the stage stops
  if (openFlows() && part === parts[0]) return Math.min(part.to, clamp(-top / aboutTop) * starts[1]);
  return part.from + (part.to - part.from) * clamp(-top / part.range);
}
function scrollFor(progress) {
  const part = progress >= parts[1].enter ? parts[1] : parts[0];
  return scrollY + part.element.getBoundingClientRect().top + clamp((progress - part.from) / (part.to - part.from)) * part.range;
}

// Photos of later scenes start loading only as the story approaches them.
const deferredImages = [...document.querySelectorAll('img[data-src]')].map(img => ({img, at: Number(img.closest('[data-at]').dataset.at)}));
function wakeImages(progress) {
  // In page order, so the first photo a guest sees is also the first one requested.
  for (let i = 0; i < deferredImages.length; i++) {
    const {img, at} = deferredImages[i];
    if (progress < at - .14) continue;
    img.src = img.dataset.src;
    deferredImages.splice(i--, 1);
  }
}

// Phones: the story glides after the finger instead of jumping with every scroll event.
let shown = -1;
let shownAt = 0;
function followScroll(target) {
  const now = performance.now();
  // First paint, menu links and restored positions land at once.
  if (!pinned || !phone.matches || shown < 0 || Math.abs(target - shown) > .077) { shown = target; shownAt = 0; return target; }
  if (shown === target) { shownAt = 0; return target; }
  const time = shownAt ? Math.min(50, now - shownAt) : 16;
  shownAt = now;
  shown += (target - shown) * (1 - Math.exp(-time / 70));
  if (Math.abs(target - shown) < .0003) shown = target;
  else scheduleRender();
  return shown;
}

// For her / for him: the steps open one after another by the clock, so a fast swipe cannot open them all at once.
const STEP_TIME = 480;
let duoPlaying = false;
let duoTimers = [];
function playDuo(on) {
  if (on === duoPlaying) return;
  duoPlaying = on;
  duoTimers.forEach(clearTimeout);
  duoTimers = reveal(herSteps.map((step, n) => [step, 'is-in', n * STEP_TIME]), on);
}
function reveal(items, on) {
  const timers = [];
  items.forEach(([element, name, wait]) => {
    if (!on) element.classList.remove(name);
    else if (reducedMotion.matches) element.classList.add(name);
    else timers.push(setTimeout(() => element.classList.add(name), wait));
  });
  return timers;
}
// Phones: his note writes itself out word by word once the gift has been opened.
let himTimers = [];
function playHim(on) {
  himTimers.forEach(clearTimeout);
  himTimers = reveal([[himNote, 'is-on', 0], ...himWords.map((word, n) => [word, 'is-on', 150 + n * 110])], on);
}

// Where the story is not pinned (phones on their side, very low screens) the carriage scene plays by the clock:
// it rides in, the phrase writes itself, he waves. It plays again on every visit.
let rideClock = 0;
let rideArmed = false;
let rideWatchers = null;
function showPhrase(count) {
  const rest = document.createElement('span');
  rest.style.opacity = 0;
  rest.textContent = carriageMessage.slice(count);
  captionText.replaceChildren(carriageMessage.slice(0, count), rest);
}
function stopRide() {
  cancelAnimationFrame(rideClock);
  rideClock = 0;
  rideArmed = false;
  carriage.classList.remove('is-waiting', 'is-riding');
}
function armRide() {
  stopRide();
  if (pinned || reducedMotion.matches || !('IntersectionObserver' in window)) return;
  rideArmed = true;
  carriage.classList.add('is-waiting');
  showPhrase(0);
  if (rideWatchers) return;
  rideWatchers = [
    new IntersectionObserver(([entry]) => { if (entry.isIntersecting && rideArmed) playRide(); }, {rootMargin: '0px 0px -25% 0px'}),
    new IntersectionObserver(([entry]) => { if (!entry.isIntersecting && !pinned && !rideArmed && carriage.getBoundingClientRect().top > innerHeight) armRide(); })
  ];
  rideWatchers.forEach(watcher => watcher.observe(carriageCaption));
}
function playRide() {
  rideArmed = false;
  if (!spritesAsked) loadSprites();
  carriage.classList.remove('is-waiting');
  carriage.classList.add('is-riding');
  const began = performance.now();
  const tick = now => {
    const time = (now - began) / 1000;
    showPhrase(Math.floor(range(time, .7, 2.3) * carriageMessage.length));
    const bounce = Math.sin(range(time, 0, 1.7) * Math.PI * 4);
    carriage.style.setProperty('--ride-lift', (-Math.abs(bounce) * 7).toFixed(2) + 'px');
    carriage.style.setProperty('--ride-tilt', (bounce * .6).toFixed(3) + 'deg');
    if (spritesReady) {
      showSpriteFrame(wingSprite, Math.floor(time * 9) % 4);
      showSpriteFrame(waveSprite, waveSequence[Math.min(waveSequence.length - 1, Math.floor(range(time, 1.9, 4.3) * waveSequence.length))], 3);
    }
    if (time < 4.4) rideClock = requestAnimationFrame(tick);
    else { rideClock = 0; carriage.classList.remove('is-riding'); }
  };
  rideClock = requestAnimationFrame(tick);
}

let heroTurn = '';
const heroMoving = scenes[0].querySelectorAll('.velvet, .poster-title, .art img, .hero-paper, .copy, .hero-video');
const header = document.querySelector('.header');
function renderStory() {
  scheduled = false;
  const progress = followScroll(readProgress());
  if (deferredImages.length) wakeImages(pinned ? progress : 1);
  updateScrollColors(progress);
  const turn = String(pinned ? +ease(phone.matches ? range(progress, .002, .105) : range(progress, .025, .12)).toFixed(4) : 0);
  if (turn !== heroTurn) { heroTurn = turn; heroMoving.forEach(element => element.style.setProperty('--hero-turn', turn)); }
  header.classList.toggle('on-velvet', pinned ? turn < .7 : scenes[1].getBoundingClientRect().top > innerHeight * .3);
  notePlace(progress);
  if (!pinned) {
    // Without the pinned stage the menu follows the ordinary scroll.
    let here = 0;
    scenes.forEach((scene, index) => { if (scene.getBoundingClientRect().top < innerHeight / 2) here = index; });
    if (carriageCaption.getBoundingClientRect().top < innerHeight / 2) here = Math.max(here, 2);
    if (activeIndex !== here) { activeIndex = here; markNav(); }
    return;
  }
  if (!spritesAsked && progress >= .5) loadSprites();
  lastProgress = progress;
  let current = 0;

  scenes.forEach((scene, index) => {
    const start = starts[index];
    if (index < 2 && phone.matches) {
      if (progress >= start * .6) current = index;
      return;
    }
    const end = scene.id === 'duo' ? .79 : (starts[index + 1] ?? 1.1);
    const arriving = index === 0 ? 1 : ease(range(progress, start - .022, start + .022));
    const leaving = ease(range(progress, end - .022, end + .022));
    const opacity = arriving * (1 - leaving);
    const wasHidden = (styleCache.get(scene) || {}).visibility === 'hidden';
    setLayer(scene, opacity);
    if (opacity <= .005 && wasHidden) {
      if (progress >= start) current = index;
      return;
    }
    setInert(scene, opacity < .5);
    if (progress >= start) current = index;
    if (scene.id === 'duo') return;

    const formats = scene.id === 'formats';
    const textStart = formats ? .80 : start;
    const textIn = index === 0 ? 1 : ease(range(progress, textStart + .003, textStart + .023));
    const textOut = ease(range(progress, end - .023, end - .003));
    const copy = scene.querySelector('.copy');
    const textOpacity = textIn * (1 - textOut);
    put(copy, 'opacity', +textOpacity.toFixed(4));
    setInert(copy, textOpacity < .5);
    put(copy, 'translate', '0 ' + ((1 - textIn) * 14 - textOut * 14).toFixed(2) + 'px');

    const art = scene.querySelector('.art');
    const artIn = formats ? ease(range(progress, .78, .82)) : arriving;
    put(art, 'translate', ((1 - artIn) * 5 - leaving * 5).toFixed(3) + 'vw ' + ((1 - artIn) * 15).toFixed(2) + 'px');
    put(art, 'scale', +(1 + leaving * .025).toFixed(5));
    put(art, 'opacity', +artIn.toFixed(4));
    setInert(art, artIn < .5);
    if (formats) {
      put(art, 'clip-path', 'inset(0 ' + ((1 - artIn) * 100).toFixed(2) + '% 0 0)');
    }
  });

  // Arrival, a fixed stop for the message, then the carriage lifts and the two columns unfold under it.
  const rideIn = ease(range(progress, .545, .59));
  const rideOut = ease(range(progress, .765, .80));
  const doveIn = ease(range(progress, .538, .585));
  const doveOut = ease(range(progress, .76, .795));
  const ridePhase = range(progress, .545, .80);
  const characters = Math.floor(range(progress, .595, .635) * carriageMessage.length);
  if (characters !== typedCharacters) {
    typedCharacters = characters;
    captionText.textContent = carriageMessage.slice(0, characters);
  }
  const captionOpacity = ease(range(progress, .589, .595)) * (1 - ease(range(progress, .64, .655)));
  setLayer(carriageCaption, captionOpacity);
  const duoLift = ease(range(progress, .64, .665));
  const duoOpacity = duoLift * (1 - ease(range(progress, .752, .768)));
  setLayer(duoPanel, duoOpacity);
  setInert(duoPanel, duoOpacity < .5);
  if (progress >= .655 && duoOpacity > 0) playDuo(true);
  else if (duoOpacity === 0) playDuo(false);
  const phase = progress < .59 ? 'arrival' : progress < .72 ? 'message' : progress < .755 ? 'wave' : 'departure';
  if (carriage.dataset.phase !== phase) carriage.dataset.phase = phase;
  if (spritesReady) {
    const greeting = range(progress, .72, .755);
    const waveIndex = Math.min(waveSequence.length - 1, Math.floor(greeting * waveSequence.length));
    showSpriteFrame(waveSprite, waveSequence[waveIndex], 3);
    showSpriteFrame(wingSprite, Math.floor(ridePhase * 60) % 4);
  }
  const bounce = Math.sin((rideIn < 1 ? rideIn : rideOut) * Math.PI * 4);
  put(carriage, '--ride-lift', (-Math.abs(bounce) * 9).toFixed(2) + 'px');
  put(carriage, '--ride-tilt', (bounce * .6).toFixed(3) + 'deg');
  put(carriage, '--dove-lead', ((1 - doveIn) * -22 - doveOut * 20).toFixed(2) + 'px');
  put(carriage, '--dove-lift', (-Math.abs(Math.sin(ridePhase * Math.PI * 6 + .6)) * 14).toFixed(2) + 'px');
  put(carriage, '--shadow-scale', +(1 - Math.abs(bounce) * .15).toFixed(4));
  const riding = rideIn > .05 && rideOut < .98;
  carriage.classList.toggle('is-riding', riding);
  setLayer(carriage, rideIn * (1 - rideOut),
    'translateX(calc(-50% + var(--carriage-stop-x) * ' + (1 - duoLift).toFixed(3) + ' + ' + ((1 - rideIn) * 70 - rideOut * 115).toFixed(3) + 'vw)) translateY(calc(var(--duo-y) * ' + duoLift.toFixed(3) + ')) scale(calc(1 - var(--duo-s) * ' + duoLift.toFixed(3) + '))');

  const hintOpacity = 1 - (phone.matches ? range(progress, .001, .012) : range(progress, .01, .06));
  put(scrollHint, 'opacity', +hintOpacity.toFixed(3));
  // A hidden hint must not keep repainting its pulse animation.
  scrollHint.classList.toggle('is-gone', hintOpacity < .01);

  if (activeIndex !== current) {
    activeIndex = current;
    markNav();
  }
}

// The menu marks the chapter on screen; the ordinary sections report themselves.
let sectionHash = '';
function markNav() {
  const hash = sectionHash || (scenes[activeIndex] ? '#' + scenes[activeIndex].id : '');
  document.querySelectorAll('.desktop-nav a').forEach(link => {
    if (link.hash === hash) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
if ('IntersectionObserver' in window) {
  const watcher = new IntersectionObserver(entries => {
    entries.forEach(({target, isIntersecting}) => {
      if (isIntersecting) sectionHash = '#' + target.id;
      else if (sectionHash === '#' + target.id) sectionHash = '';
    });
    markNav();
  }, {rootMargin: '-50% 0px -50% 0px'});
  ['gallery', 'live', 'reviews', 'contacts'].forEach(id => watcher.observe(document.getElementById(id)));
  const early = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting) && !spritesAsked) { early.disconnect(); loadSprites(); }
  }, {rootMargin: '50% 0px'});
  early.observe(document.getElementById('live'));
}

// Turning a phone or a tablet changes every height on the page, so the guest's place is remembered by section, not by pixels.
let place = null;
let turnFrom = null;
let turnedAt = -1e4;
const landmarks = {top: scenes[0], about: scenes[1], gallery: document.getElementById('gallery'), live: document.getElementById('live'), ride: carriageCaption, duo: duoPanel, formats: document.getElementById('formats'), reviews: document.getElementById('reviews'), contacts: document.getElementById('contacts')};
const pinnedStops = {top: 0, about: .145, ride: .637, duo: .73, formats: .835};
function heldByStage(name) {
  if (!pinned || !(name in pinnedStops)) return false;
  return !(phone.matches && (name === 'top' || name === 'about'));
}
function notePlace(progress) {
  if (innerWidth !== lastWidth) return;
  const line = innerHeight * .4;
  if (pinned) {
    const part = parts.find(({element}) => { const box = element.getBoundingClientRect(); return box.top <= line && box.bottom > line; });
    if (part && !(part === parts[0] && phone.matches)) {
      place = {name: part === parts[0] ? (progress < .1 ? 'top' : 'about') : progress < .65 ? 'ride' : progress < .78 ? 'duo' : 'formats', share: 0};
      return;
    }
  }
  let found = null;
  for (const name in landmarks) {
    if (heldByStage(name)) continue;
    const box = landmarks[name].getBoundingClientRect();
    if (box.top <= line) found = {name, share: (line - box.top) / Math.max(1, box.height)};
  }
  place = found;
}
function returnToPlace(saved) {
  if (!saved || (saved.name === 'top' && scrollY < 5)) return;
  if (heldByStage(saved.name)) { scrollTo({top: scrollFor(pinnedStops[saved.name]), behavior: 'instant'}); return; }
  const box = landmarks[saved.name].getBoundingClientRect();
  const lead = saved.share ? innerHeight * .4 - saved.share * box.height : 60;
  scrollTo({top: scrollY + box.top - lead, behavior: 'instant'});
}

function scheduleRender() {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(renderStory);
  }
}

let lastWidth = innerWidth;
let lastHeight = innerHeight;

let aboutTop = innerHeight;
function measureParts() {
  aboutTop = Math.max(1, scenes[1].offsetTop);
  parts.forEach(part => { part.range = Math.max(1, part.element.offsetHeight - (pinned ? part.stage.offsetHeight : innerHeight)); });
}
function resizeStory(event) {
  const isResizeEvent = event && event.type === 'resize';
  const widthChanged = innerWidth !== lastWidth;
  const heightDelta = Math.abs(innerHeight - lastHeight);
  lastWidth = innerWidth;
  lastHeight = innerHeight;

  if (isResizeEvent && !widthChanged && heightDelta < 160) {
    measureParts();
    renderStory();
    return;
  }

  shown = -1;
  const wasPinned = pinned;
  const inStory = storyOnScreen();
  const savedProgress = lastProgress;
  // One turn of the device can arrive as two events (the new width, then the new breakpoint): both return to the same place.
  if (widthChanged) { turnFrom = place; turnedAt = performance.now(); }
  const turning = performance.now() - turnedAt < 700;
  const savedPlace = turning ? turnFrom : place;
  pinned = !reducedMotion.matches && (innerHeight >= 620 || (innerWidth > 1000 && innerHeight >= 520));
  if (pinned) stopRide();
  parts.forEach(({element}) => {
    element.classList.toggle('is-pinned', pinned);
    element.style.removeProperty('height');
    if (pinned && !(element === parts[0].element && phone.matches)) element.style.height = element.offsetHeight + 'px';
  });
  measureParts();
  if (!pinned || phone.matches) {
    scenes.forEach((scene, index) => {
      if (pinned && index > 1) return;
      styleCache.delete(scene);
      scene.style.removeProperty('opacity');
      scene.style.removeProperty('visibility');
      scene.inert = false;
      if (scene.id === 'duo') return;
      const copy = scene.querySelector('.copy');
      styleCache.delete(copy);
      copy.inert = false;
      copy.style.removeProperty('opacity');
      copy.style.removeProperty('translate');
      const art = scene.querySelector('.art');
      styleCache.delete(art);
      art.style.removeProperty('translate');
      art.style.removeProperty('scale');
      art.style.removeProperty('opacity');
      art.style.removeProperty('clip-path');
      art.inert = false;
    });
  }
  if (!pinned) {
    carriage.classList.remove('is-riding');
    [carriage, carriageCaption].forEach(element => ['opacity', 'visibility', 'transform'].forEach(name => element.style.removeProperty(name)));
    captionText.textContent = carriageMessage;
    typedCharacters = -1;
    duoPanel.style.removeProperty('opacity');
    duoPanel.style.removeProperty('visibility');
    duoPanel.inert = false;
    styleCache = new WeakMap();
    armRide();
    if (wasPinned) playDuo(true);
    returnToPlace(savedPlace);
    renderStory();
    return;
  }
  if (wasPinned && inStory && (widthChanged || !turning)) scrollTo({top: scrollFor(savedProgress), behavior: 'instant'});
  else returnToPlace(savedPlace);
  renderStory();
}

let scrollAnimation = 0;
let stepLockUntil = 0;
function animateScroll(target, duration = 1800) {
  cancelAnimationFrame(scrollAnimation);
  const from = scrollY;
  const began = performance.now();
  const tick = now => {
    const t = Math.min(1, (now - began) / duration);
    scrollTo({top: from + (target - from) * ease(t), behavior: 'instant'});
    if (t < 1) scrollAnimation = requestAnimationFrame(tick);
  };
  scrollAnimation = requestAnimationFrame(tick);
  stepLockUntil = performance.now() + duration + 150;
}

// One flick of the wheel or a swipe moves the story to the next scene.
function storyOnScreen() {
  const box = currentPart().element.getBoundingClientRect();
  if (openFlows() && currentPart() === parts[0]) return false;
  return pinned && box.top <= 2 && box.bottom >= innerHeight - 2;
}
function stepScene(dir) {
  if (!storyOnScreen() || !document.body || document.querySelector('dialog[open]') || document.getElementById('opening')) return false;
  const progress = readProgress();
  const stops = currentPart() === parts[0] ? [0, .145] : [.59, .637, .73, .835];
  let at = 0;
  stops.forEach((stop, i) => { if (progress >= stop - .004) at = i; });
  const target = dir > 0 ? at + 1 : (progress > stops[at] + .01 ? at : at - 1);
  if (target < 0 || target >= stops.length) return false;
  if (performance.now() >= stepLockUntil) animateScroll(scrollFor(stops[target]), 1300);
  return true;
}
addEventListener('wheel', event => {
  if (event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
  if (stepScene(Math.sign(event.deltaY))) event.preventDefault();
}, {passive: false});
function goToScene(index, behavior = 'smooth') {
  if (index < 0 || index >= scenes.length) return;
  if (!pinned) {
    scenes[index].scrollIntoView({behavior: 'auto', block: 'start'});
    return;
  }
  if (index === 1 && phone.matches) {
    const top = scrollY + scenes[1].getBoundingClientRect().top;
    if (behavior === 'smooth') animateScroll(top, 900);
    else scrollTo({top, behavior});
    return;
  }
  const position = index === 0 ? 0 : Math.min(.995, starts[index] + (scenes[index].id === 'formats' ? .035 : .025));
  const top = scrollFor(position);
  if (behavior === 'smooth') animateScroll(top);
  else scrollTo({top, behavior});
}

function closeMenu() {}

function hashTarget(hash) {
  return scenes.findIndex(scene => '#' + scene.id === hash);
}

// The velvet hangs closed with a tarot card on it. The card turns over, and while the curtain parts
// the man drawn on it grows into his own portrait.
const opening = document.getElementById('opening');
if (opening) {
  const card = document.getElementById('opening-card');
  const portrait = document.querySelector('#top .art');
  const behind = [...document.body.children].filter(element => element !== opening && !/^(SCRIPT|DIALOG)$/.test(element.tagName));
  const pause = time => new Promise(done => setTimeout(done, time));
  const calm = reducedMotion.matches;
  const freePage = () => behind.forEach(element => { element.inert = false; });
  const skip = () => { freePage(); opening.remove(); };
  if (scrollY > 40 || location.hash.length > 1) opening.remove();
  else {
    let turned = false;
    opening.classList.add('is-waiting');
    behind.forEach(element => { element.inert = true; });
    // The page stays where it is until the card is opened.
    const hold = event => { if (event.cancelable && !event.ctrlKey) event.preventDefault(); };
    opening.addEventListener('wheel', hold, {passive: false});
    opening.addEventListener('touchmove', event => { if (event.touches.length === 1) hold(event); }, {passive: false});
    const keys = event => {
      if (!opening.isConnected) removeEventListener('keydown', keys, true);
      else if (event.key === 'Escape') openCard();
      else if (/^(Arrow|Page|Home$|End$)/.test(event.key) || (event.key === ' ' && event.target !== card)) event.preventDefault();
    };
    addEventListener('keydown', keys, true);
    // A browser that returns the guest to the middle of the page needs no card.
    addEventListener('load', () => setTimeout(() => { if (!turned && scrollY > 40) skip(); }, 60));
    const growIntoPortrait = () => {
      const from = card.getBoundingClientRect();
      const box = portrait.getBoundingClientRect();
      const width = Math.min(box.width, box.height / 1.5);
      const height = width * 1.5;
      const scale = 1.394 * width / from.width;
      // The eyes in both pictures, as shares of their width and height
      const x = box.left + (box.width - width) / 2 + width * .483 - (from.left + from.width * (.5 + .0017 * scale));
      const y = box.bottom - height + height * .1444 - (from.top + from.height * (.5 - .1652 * scale));
      card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
    };
    const openCard = async () => {
      if (turned) return;
      turned = true;
      const pictures = [portrait.querySelector('img'), card.querySelector('img:last-child')].map(image => image.decode ? image.decode().catch(() => {}) : 0);
      await Promise.race([Promise.all(pictures), pause(1500)]);
      opening.classList.add('is-turned');
      await pause(calm ? 700 : 1300);
      scrollTo({top: 0, behavior: 'instant'});
      if (!calm) growIntoPortrait();
      freePage();
      opening.classList.replace('is-waiting', 'is-open');
      setTimeout(() => opening.remove(), calm ? 600 : 2500);
    };
    card.addEventListener('click', openCard);
  }
}

document.querySelectorAll('.zodiac-card').forEach(card => {
  card.addEventListener('click', () => {
    const flipped = card.classList.toggle('is-flipped');
    card.setAttribute('aria-expanded', String(flipped));
  });
});

document.addEventListener('click', event => {
  const direction = event.target.closest('[data-direction]');
  if (direction) {
    goToScene(activeIndex + Number(direction.dataset.direction));
    return;
  }
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const index = hashTarget(link.hash);
  if (index < 0) return;
  event.preventDefault();
  closeMenu();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  goToScene(index, reducedMotion.matches ? 'auto' : 'smooth');
});

function restoreHash() {
  const index = hashTarget(location.hash);
  if (index >= 0) goToScene(index, 'instant');
}
addEventListener('scroll', scheduleRender, {passive: true});
addEventListener('resize', resizeStory);
addEventListener('hashchange', restoreHash);
// Safari can report the new width before the phone breakpoint has switched: lay the page out again once it has.
if (typeof phone.addEventListener === 'function') phone.addEventListener('change', resizeStory);
if (typeof reducedMotion.addEventListener === 'function') reducedMotion.addEventListener('change', resizeStory);
else if (typeof reducedMotion.addListener === 'function') reducedMotion.addListener(resizeStory);
resizeStory();
// Safari can run this script before story.css is applied; the story height would then be frozen from the unstyled page
// (over twice too long, with an empty tail). Measure again whenever the styles arrive.
function recheckStory() {
  if (!pinned) return;
  const wrong = parts.some(({element}) => {
    const frozen = element.style.height;
    if (!frozen) return false;
    element.style.removeProperty('height');
    const natural = element.offsetHeight;
    element.style.height = frozen;
    return Math.abs(natural - parseFloat(frozen)) > natural * .1;
  });
  if (wrong) resizeStory();
}
document.querySelectorAll('link[rel="stylesheet"]').forEach(link => link.addEventListener('load', recheckStory));
document.addEventListener('DOMContentLoaded', recheckStory);
['load', 'pageshow'].forEach(name => addEventListener(name, recheckStory));
requestAnimationFrame(recheckStory);
if (location.hash) requestAnimationFrame(restoreHash);

// Contact destinations are supplied by the site owner through public settings.
function telegramUrl(value) {
  const input = String(value || '').trim();
  if (!input) return '';
  if (/^@?[A-Za-z0-9_]+$/.test(input)) return 'https://t.me/' + input.replace(/^@/, '');
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && url.hostname === 't.me' && url.pathname.length > 1) return url.href;
  } catch {
    return '';
  }
  return '';
}

const telegram = telegramUrl(config.telegram);
document.querySelectorAll('[data-telegram]').forEach(link => {
  link.hidden = !telegram;
  if (telegram) {
    link.href = telegram;
    link.target = '_blank';
    link.rel = 'noopener';
  }
});
document.querySelectorAll('[data-phone]').forEach(link => {
  link.hidden = !config.phone;
  if (config.phone) link.href = 'tel:' + config.phone;
});
document.querySelectorAll('[data-showreel]').forEach(link => {
  link.hidden = !config.showreel;
  if (config.showreel) link.href = config.showreel;
});

const giftButton = document.getElementById('gift-button');
if (giftButton) {
  const giftBox = giftButton.querySelector('.gift-box');
  const giftCar = giftButton.querySelector('.gift-car');
  const giftText = document.getElementById('gift-text');
  const frame = (element, index) => { element.style.backgroundPosition = (index % 2) * 100 + '% ' + Math.floor(index / 2) * 50 + '%'; };
  let giftTimers = [];
  let giftAnimation = null;
  const later = (fn, ms) => giftTimers.push(setTimeout(fn, ms));
  const showNote = () => { giftText.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => giftText.classList.add('is-in'))); playHim(true); };
  const settle = () => { frame(giftBox, 5); frame(giftCar, 0); giftCar.style.opacity = 1; giftCar.style.transform = 'none'; showNote(); };
  const resetGift = () => {
    giftTimers.forEach(clearTimeout); giftTimers = [];
    if (giftAnimation) giftAnimation.cancel();
    giftButton.classList.remove('is-open', 'is-busy');
    giftButton.setAttribute('aria-expanded', 'false');
    frame(giftBox, 0); giftCar.style.opacity = 0; giftCar.style.transform = '';
    giftText.classList.remove('is-in'); giftText.hidden = true; playHim(false);
  };
  giftButton.addEventListener('click', () => {
    if (giftButton.classList.contains('is-busy')) return;
    if (giftButton.classList.contains('is-open')) { resetGift(); return; }
    giftButton.classList.add('is-open');
    giftButton.setAttribute('aria-expanded', 'true');
    if (reducedMotion.matches) { settle(); return; }
    giftButton.classList.add('is-busy');
    // Box: shake, lid lifts, burst of light, open.
    [[0, 1], [140, 2], [280, 1], [420, 2], [560, 1], [700, 3], [900, 4], [1350, 5]].forEach(([ms, index]) => later(() => frame(giftBox, index), ms));
    // Car: enters from beyond the left edge of the screen, dust frames while moving, brakes clean.
    later(() => {
      const startX = -(giftCar.getBoundingClientRect().right + 40);
      frame(giftCar, 3);
      giftCar.style.opacity = 1;
      giftAnimation = giftCar.animate([{ transform: 'translateX(' + startX + 'px)' }, { transform: 'translateX(0)' }], { duration: 2400, easing: 'cubic-bezier(.16,.7,.2,1)', fill: 'forwards' });
      let step = 0;
      const dust = setInterval(() => { frame(giftCar, 3 + (step++ % 3)); }, 90);
      giftTimers.push(dust);
      later(() => { clearInterval(dust); frame(giftCar, 2); }, 2000);
      later(() => frame(giftCar, 0), 2250);
    }, 1000);
    later(showNote, 3000);
    later(() => giftButton.classList.remove('is-busy'), 3500);
  });
  resetGift();
}
const photoDialog = document.getElementById('photo-dialog');
if (photoDialog) {
  const photoImg = photoDialog.querySelector('img');
  const items = [...document.querySelectorAll('.gal-item')];
  let shown = 0;
  const show = index => {
    shown = (index + items.length) % items.length;
    photoImg.src = items[shown].dataset.full;
    photoImg.alt = items[shown].querySelector('img').alt;
  };
  items.forEach((item, index) => item.addEventListener('click', () => { show(index); photoDialog.showModal(); }));
  photoDialog.querySelector('.prev').addEventListener('click', event => { event.stopPropagation(); show(shown - 1); });
  photoDialog.querySelector('.next').addEventListener('click', event => { event.stopPropagation(); show(shown + 1); });
  photoDialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(shown - 1);
    if (event.key === 'ArrowRight') show(shown + 1);
  });
  let swiped = false;
  let touchX = 0;
  photoDialog.addEventListener('touchstart', event => { swiped = false; touchX = event.touches[0].clientX; }, {passive: true});
  photoDialog.addEventListener('touchend', event => {
    const moved = event.changedTouches[0].clientX - touchX;
    if (Math.abs(moved) > 45) { swiped = true; show(shown + (moved < 0 ? 1 : -1)); }
  }, {passive: true});
  photoDialog.addEventListener('click', () => { if (swiped) swiped = false; else photoDialog.close(); });

}

// Feeds show the best few; the button opens the rest below and folds them back without losing the place.
document.querySelectorAll('.feed-more').forEach(button => button.addEventListener('click', () => {
  const feed = button.closest('.feed');
  const open = feed.classList.toggle('is-open');
  button.textContent = open ? 'Свернуть' : 'Раскрыть';
  button.setAttribute('aria-expanded', String(open));
  if (open) return;
  const last = feed.querySelector('.is-more').previousElementSibling.getBoundingClientRect();
  if (last.bottom < innerHeight * .75) scrollBy({top: last.bottom - innerHeight * .75, behavior: 'instant'});
}));

const videoDialog = document.getElementById('video-dialog');
if (videoDialog) {
  const frame = videoDialog.querySelector('iframe');
  const box = videoDialog.querySelector('.video-frame');
  const cover = videoDialog.querySelector('.video-cover');
  const coverImage = cover.querySelector('img');
  const [goOn, again, next] = ['resume', 'again', 'next'].map(name => cover.querySelector('[data-video-' + name + ']'));
  const tiles = [...document.querySelectorAll('[data-video]')];
  let current = 0;
  let pauseTimer = 0;
  let fromStart = false;
  // On a pause and at the end VK offers other people's videos. The page puts its own screen over them.
  const hideCover = () => { clearTimeout(pauseTimer); cover.hidden = true; };
  const showCover = ended => {
    clearTimeout(pauseTimer);
    if (!videoDialog.open) return;
    if (ended && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    goOn.hidden = ended;
    again.hidden = next.hidden = !ended;
    cover.hidden = false;
    (ended ? next : goOn).focus({preventScroll: true});
  };
  const play = index => {
    current = (index + tiles.length) % tiles.length;
    fromStart = true;
    const tile = tiles[current];
    hideCover();
    box.classList.toggle('is-tall', tile.dataset.ratio === 'tall');
    frame.title = tile.querySelector('img').alt;
    coverImage.src = tile.querySelector('img').currentSrc || tile.querySelector('img').src;
    // replace() keeps the browser's Back button for the page itself
    const url = 'https://vk.com/video_ext.php?oid=61488431&id=' + tile.dataset.video + '&hd=2&autoplay=1&js_api=1' + (tile.dataset.extra || '');
    frame.contentWindow.location.replace(url);
  };
  tiles.forEach((tile, index) => tile.addEventListener('click', event => {
    event.preventDefault();
    videoDialog.showModal();
    play(index);
  }));
  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || !/^https:\/\/([\w-]+\.)?vk(video)?\.(com|ru)$/.test(event.origin)) return;
    let data = event.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return; } }
    const name = data && data.event;
    // VK remembers where a video was left and goes on from there. Here every opening starts from the beginning.
    if (fromStart && (name === 'started' || name === 'timeupdate')) {
      if (data.time > 2) { fromStart = false; frame.contentWindow.postMessage({method: 'seek', time: 0}, '*'); }
      else if (name === 'timeupdate' && data.time > 0) fromStart = false;
    }
    if (name === 'ended') showCover(true);
    // A short wait: moving along the timeline also pauses the player for a moment.
    else if (name === 'paused' && cover.hidden && !document.fullscreenElement) { clearTimeout(pauseTimer); pauseTimer = setTimeout(() => showCover(false), 350); }
    else if (name === 'started' || name === 'resumed') hideCover();
  });
  goOn.addEventListener('click', () => { hideCover(); frame.contentWindow.postMessage({method: 'play'}, '*'); });
  again.addEventListener('click', () => play(current));
  next.addEventListener('click', () => play(current + 1));
  videoDialog.addEventListener('close', () => { hideCover(); frame.contentWindow.location.replace('about:blank'); });
  videoDialog.addEventListener('click', event => { if (event.target === videoDialog) videoDialog.close(); });
  videoDialog.querySelector('.photo-close').addEventListener('click', () => videoDialog.close());
}

document.querySelectorAll('.rev').forEach(card => {
  const text = card.querySelector('.rev-text');
  const more = card.querySelector('.rev-more');
  const check = () => { if (!card.classList.contains('is-open')) more.hidden = !phone.matches && text.scrollHeight <= text.clientHeight + 1; };
  more.addEventListener('click', () => {
    const open = card.classList.toggle('is-open');
    more.textContent = open ? 'Свернуть' : 'Читать полностью';
  });
  check();
  addEventListener('resize', check);
});

/* Mobile only: keep scene photos below their text on short screens (iPhone Safari bars) */
function fitSceneArt() {
  document.querySelectorAll(phone.matches ? '.story-close.is-pinned .stage' : '.is-pinned .stage').forEach(fitStageArt);
}
function fitStageArt(stage) {
  const mobile = innerWidth <= 760;
  const stageH = stage.clientHeight;
  stage.querySelectorAll('.scene').forEach((scene) => {
    const copy = scene.querySelector('.copy');
    const art = scene.querySelector('.art');
    if (!copy || !art) return;
    art.style.top = ''; art.style.height = '';
    if (scene.classList.contains('hero') ) return;
    if (!mobile) return;
    const cs = getComputedStyle(art);
    const wantTop = parseFloat(cs.top);
    const wantH = parseFloat(cs.height);
    const copyBottom = copy.offsetTop + copy.offsetHeight;
    const limit = stageH - 28;
    const minTop = copyBottom + 14;
    if (wantTop >= minTop && wantTop + wantH <= limit) return;
    const top = Math.max(wantTop, minTop);
    const h = Math.max(Math.min(wantH, limit - top), 64);
    art.style.top = Math.round(top) + 'px';
    art.style.height = Math.round(h) + 'px';
  });
}
fitSceneArt();
addEventListener('resize', fitSceneArt);
addEventListener('load', fitSceneArt);

// Phones: the largest text at which both columns still end above the progress line.
let duoFitKey = '';
function fitDuo() {
  if (!pinned || !phone.matches) return;
  const key = innerWidth + 'x' + duoPanel.clientHeight;
  if (key === duoFitKey) return;
  duoFitKey = key;
  const note = document.getElementById('gift-text');
  const wasHidden = note.hidden;
  note.hidden = false;
  const floor = duoPanel.clientTop + duoPanel.clientHeight;
  const bottomOf = element => { let y = element.offsetHeight; for (let e = element; e && e !== duoPanel; e = e.offsetParent) y += e.offsetTop; return y; };
  const lastStep = herSteps[herSteps.length - 1];
  duoPanel.style.setProperty('--him-gap', '0px');
  duoPanel.style.setProperty('--him-line', 1.33);
  // Her steps fill the height; his column then ends exactly level with her last step.
  [['--her', lastStep, Math.max(17, innerWidth * .029), () => floor], ['--him', note, Math.max(18, innerWidth * .03), () => bottomOf(lastStep)]].forEach(([name, element, largest, limit]) => {
    let size = largest;
    do duoPanel.style.setProperty(name, size + 'px');
    while (bottomOf(element) > limit() && (size -= .25) >= 11);
  });
  // Spare height opens up the lines of his note first; what is left goes equally above and below the car.
  const level = bottomOf(lastStep);
  let line = 1.6;
  do duoPanel.style.setProperty('--him-line', line.toFixed(2));
  while (bottomOf(note) > level && (line -= .03) >= 1.33);
  if (bottomOf(note) > level) duoPanel.style.setProperty('--him-line', 1.33);
  duoPanel.style.setProperty('--him-gap', Math.max(0, bottomOf(lastStep) - bottomOf(note)) / 2 + 'px');
  note.hidden = wasHidden;
}
fitDuo();
addEventListener('resize', fitDuo);
addEventListener('load', () => { duoFitKey = ''; fitDuo(); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { duoFitKey = ''; fitDuo(); });
if (window.ResizeObserver) new ResizeObserver(fitDuo).observe(duoPanel);
addEventListener('orientationchange', () => setTimeout(fitSceneArt, 300));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSceneArt);

// Outside the pinned story (short screens, reduced motion) both chains simply appear.
if ('IntersectionObserver' in window) {
  new IntersectionObserver(entries => entries.forEach(entry => {
    if (!pinned && entry.isIntersecting) playDuo(true);
  })).observe(duoPanel);
}


