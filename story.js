var SLOW_FROM = .255, SLOW_TO = .335, SLOW_EXTRA = .08;
const story = document.querySelector('.story');
const stage = story.querySelector('.stage');
const scenes = [...story.querySelectorAll('.scene')];
const starts = scenes.map(scene => Number(scene.dataset.at));
const carriage = story.querySelector('.carriage');
const carriageCaption = story.querySelector('.carriage-caption');
const captionText = carriageCaption.querySelector('p');
const chapterPaper = story.querySelector('.chapter-paper');
// Longer windows make every paper turn readable on a deliberate scroll.
const paperTransitions = [[.325, .43], [.895, .965]];
const paperChapter = chapterPaper.querySelector('.paper-chapter');
const paperTitles = ['Владислав в деле', 'Люди и чувства'];
const carriageMessage = 'Ваша история заслуживает красивого начала.';
let typedCharacters = -1;
const waveSprite = carriage.querySelector('[data-sprite="wave"]');
const wingSprite = carriage.querySelector('[data-sprite="wings"]');
const waveSequence = [0, 1, 2, 3, 4, 5, 2, 1, 0, 1, 2, 3, 4, 5, 2, 1, 0];
let spritesReady = false;

// Decode both sheets before switching from the original static cutouts.
Promise.all(['img/carriage-aligned-microphone-v2.webp', 'img/dove-flap-sheet-v1.webp'].map(src => {
  const image = new Image();
  image.src = src;
  return image.decode();
})).then(() => {
  spritesReady = true;
  carriage.classList.add('sprites-ready');
  scheduleRender();
}).catch(() => {
  // The original carriage and pigeons remain available if a sheet cannot load.
});

function showSpriteFrame(element, frame, rows = 2) {
  if (element.dataset.frame === String(frame)) return;
  element.dataset.frame = String(frame);
  element.style.backgroundPosition = (frame % 2) * 100 + '% ' + Math.floor(frame / 2) * 100 / (rows - 1) + '%';
}
const progressBar = story.querySelector('.progress-track span');
const sceneLabel = story.querySelector('.scene-label');
const previous = story.querySelector('[data-direction="-1"]');
const next = story.querySelector('[data-direction="1"]');
const scrollHint = story.querySelector('.scroll-hint');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const formatTabs = [...document.querySelectorAll('[data-format-index]')];
const formatPanels = [...document.querySelectorAll('.format-panel')];
const environments = [...document.querySelectorAll('[data-environment]')];
const formatPhotos = [...document.querySelectorAll('[data-format-photo]')];
const config = window.SITE_CONFIG || {};
const duoPanel = story.querySelector('.duo-panel');
const herSteps = [...story.querySelectorAll('.side-her .chain li')];
const strips = [['gallery', .255, .335], ['live', .405, .52]].map(([id, from, to]) => ({track: document.querySelector('#' + id + ' .strip-track'), from, to}));
// Stops for one wheel flick on desktop: every chapter plus the long ones in the middle.
const stops = [0, .145, .26, .2975, .335, .41, .52, .625, .73, .815, .845, .875, .965];
let pinned = false;
let scrollRange = 1;
let activeIndex = -1;
let scheduled = false;
let lastProgress = 0;
let currentFormat = -1;
let formatLocked = false;

// Colors follow the same scroll timeline as the six scenes.
const colorStops = [
  {at: 0, bg: '#231c26', surface: '#302633', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .12, bg: '#29232b', surface: '#382f37', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .24, bg: '#2b2329', surface: '#3b2f36', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .38, bg: '#30272b', surface: '#413237', ink: '#f5eee7', muted: '#d1c2c8', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .78, bg: '#203b34', surface: '#304c42', ink: '#f5eee7', muted: '#d1cec3', accent: '#d6a18b', accentSoft: '#f1cbb7'},
  {at: .93, bg: '#283e35', surface: '#394f44', ink: '#f5eee7', muted: '#d1cec3', accent: '#d6a18b', accentSoft: '#f1cbb7'}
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
  // Keep the text readable while the paper lightens between the last two scenes.
  const luminance = colors.bg.map(channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4);
  }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
  if (index === 5 && colorStops[6]) {
    const textPalette = luminance > .179 ? colorStops[6] : colorStops[5];
    for (const key of ['ink', 'muted', 'accent', 'accentSoft']) colors[key] = blendColor(textPalette[key], textPalette[key], 0);
  }
  const signature = Object.values(colors).flat().join(',');
  if (signature === appliedColors) return;
  appliedColors = signature;
  themeRoot.style.colorScheme = luminance > .179 ? 'light' : 'dark';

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

function selectFormat(index, manual = false) {
  if (manual) formatLocked = true;
  if (currentFormat === index) return;
  currentFormat = index;
  formatTabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    formatPanels[position].hidden = !selected;
    environments[position].classList.toggle('is-active', selected);
    formatPhotos[position].classList.toggle('is-active', selected);
    formatPhotos[position].setAttribute('aria-hidden', String(!selected));
  });
}

formatTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectFormat(index, true));
  tab.addEventListener('keydown', event => {
    let target = index;
    if (event.key === 'ArrowRight') target = (index + 1) % formatTabs.length;
    else if (event.key === 'ArrowLeft') target = (index + formatTabs.length - 1) % formatTabs.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = formatTabs.length - 1;
    else return;
    event.preventDefault();
    selectFormat(target, true);
    formatTabs[target].focus();
  });
});
selectFormat(0);

// The photo strip gets twice the scroll distance: raw scroll is stretched there and squeezed back for the timeline.
function warp(raw) {
  const u = raw * (1 + SLOW_EXTRA);
  if (u < SLOW_FROM) return u;
  if (u < SLOW_FROM + 2 * SLOW_EXTRA) return SLOW_FROM + (u - SLOW_FROM) / 2;
  return Math.min(1, u - SLOW_EXTRA);
}
function unwarp(p) {
  const u = p < SLOW_FROM ? p : p < SLOW_TO ? SLOW_FROM + 2 * (p - SLOW_FROM) : p + SLOW_EXTRA;
  return u / (1 + SLOW_EXTRA);
}

// Photos of later scenes start loading only as the story approaches them.
const deferredImages = [...document.querySelectorAll('img[data-src]')].map(img => ({img, at: Number(img.closest('[data-at]').dataset.at)}));
function wakeImages(progress) {
  for (let i = deferredImages.length - 1; i >= 0; i--) {
    const {img, at} = deferredImages[i];
    if (progress >= at - .14) { img.src = img.dataset.src; deferredImages.splice(i, 1); }
  }
}

// Strip widths are measured once (and again after resize or a photo loads), never mid-frame.
let stripsDirty = true;
strips.forEach(strip => strip.track.addEventListener('load', () => { stripsDirty = true; scheduleRender(); }, true));
function measureStrips() {
  stripsDirty = false;
  strips.forEach(strip => { strip.distance = Math.max(0, strip.track.scrollWidth - strip.track.parentElement.clientWidth); });
}

let heroTurn = '';
function renderStory() {
  scheduled = false;
  if (pinned && stripsDirty) measureStrips();
  const length = pinned ? scrollRange : Math.max(1, story.offsetHeight - innerHeight);
  const raw = clamp(-story.getBoundingClientRect().top / length);
  const progress = pinned ? warp(raw) : raw;
  if (deferredImages.length) wakeImages(pinned ? progress : 1);
  updateScrollColors(progress);
  const turn = String(pinned ? +ease(range(progress, .025, .12)).toFixed(4) : 0);
  if (turn !== heroTurn) { heroTurn = turn; scenes[0].style.setProperty('--hero-turn', turn); }
  if (!pinned) return;
  lastProgress = progress;
  // Each sheet covers the outgoing photograph, then reveals the next chapter.
  const paperWindow = paperTransitions.find(([from, to]) => progress >= from && progress <= to);
  if (paperWindow) {
    const turn = ease(range(progress, paperWindow[0], paperWindow[1]));
    const lift = -110 + turn * 220;
    put(chapterPaper, 'visibility', 'visible');
    put(chapterPaper, 'transform', 'translateX(' + lift.toFixed(2) + '%) rotate(' + (-4 + turn * 8).toFixed(3) + 'deg)');
    const title = paperTitles[paperTransitions.indexOf(paperWindow)];
    if (paperChapter.textContent !== title) paperChapter.textContent = title;
    put(paperChapter, 'opacity', +Math.sin(turn * Math.PI).toFixed(4));
  } else {
    put(chapterPaper, 'visibility', 'hidden');
  }
  let current = 0;

  scenes.forEach((scene, index) => {
    const start = starts[index];
    const end = scene.id === 'live' ? .79 : (starts[index + 1] ?? 1.1);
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

    const formats = scene.id === 'formats';
    const textStart = formats ? .80 : start;
    const textIn = index === 0 ? 1 : ease(range(progress, textStart + .003, textStart + .023));
    const copyEnd = scene.id === 'live' ? .54 : end;
    const textOut = ease(range(progress, copyEnd - .023, copyEnd - .003));
    const copy = scene.querySelector('.copy');
    const textOpacity = textIn * (1 - textOut);
    put(copy, 'opacity', +textOpacity.toFixed(4));
    setInert(copy, textOpacity < .5);
    put(copy, 'translate', '0 ' + ((1 - textIn) * 14 - textOut * 14).toFixed(2) + 'px');

    const art = scene.querySelector('.art');
    const artIn = formats ? ease(range(progress, .78, .82)) : arriving;
    put(art, 'translate', ((1 - artIn) * 5 - leaving * 5).toFixed(3) + 'vw ' + ((1 - artIn) * 15).toFixed(2) + 'px');
    put(art, 'scale', +(1 + leaving * .025).toFixed(5));
    const artOpacity = scene.id === 'live' ? artIn * (1 - ease(range(progress, .52, .555))) : artIn;
    put(art, 'opacity', +artOpacity.toFixed(4));
    setInert(art, artOpacity < .5);
    if (scene.id === 'formats' || scene.id === 'weddings') {
      put(art, 'clip-path', 'inset(0 ' + ((1 - artIn) * 100).toFixed(2) + '% 0 0)');
    }
    if (progress >= start) current = index;
  });

  // Photo and video strips travel sideways while their chapter is pinned.
  strips.forEach(({track, from, to, distance}) => {
    put(track, 'transform', 'translate3d(' + (-distance * ease(range(progress, from, to))).toFixed(1) + 'px,0,0)');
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
  herSteps.forEach((step, n) => step.classList.toggle('is-in', progress >= .668 + n * .009));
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

  if (progress < .77 || progress > .93) formatLocked = false;
  if (!formatLocked) {
    const count = formatTabs.length;
    const index = Math.min(count - 1, Math.floor(range(progress, .82, .88) * count));
    selectFormat(index);
  }
  put(progressBar, 'transform', 'scaleX(' + progress.toFixed(4) + ')');
  const hintOpacity = 1 - range(progress, .01, .06);
  put(scrollHint, 'opacity', +hintOpacity.toFixed(3));
  // A hidden hint must not keep repainting its pulse animation.
  scrollHint.classList.toggle('is-gone', hintOpacity < .01);

  if (activeIndex !== current) {
    activeIndex = current;
    sceneLabel.textContent = scenes[current].dataset.label;
    previous.setAttribute('aria-disabled', String(current === 0));
    next.setAttribute('aria-disabled', String(current === scenes.length - 1));
    document.querySelectorAll('.desktop-nav a, .mobile-menu a').forEach(link => {
      if (link.hash === '#' + scenes[current].id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
}

function scheduleRender() {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(renderStory);
  }
}

let lastWidth = innerWidth;
let lastHeight = innerHeight;

function resizeStory(event) {
  const isResizeEvent = event && event.type === 'resize';
  const widthChanged = innerWidth !== lastWidth;
  const heightDelta = Math.abs(innerHeight - lastHeight);
  lastWidth = innerWidth;
  lastHeight = innerHeight;

  stripsDirty = true;
  if (isResizeEvent && !widthChanged && heightDelta < 160) {
    scrollRange = Math.max(1, story.offsetHeight - stage.offsetHeight);
    renderStory();
    return;
  }

  const wasPinned = pinned;
  const savedProgress = lastProgress;
  pinned = !reducedMotion.matches && innerHeight >= 620;
  story.classList.toggle('is-pinned', pinned);
  story.style.removeProperty('height');
  if (pinned) {
    story.style.height = story.offsetHeight + 'px';
  }
  scrollRange = Math.max(1, story.offsetHeight - stage.offsetHeight);
  if (!pinned) {
    carriage.classList.remove('is-riding');
    scenes.forEach(scene => {
      scene.style.removeProperty('opacity');
      scene.style.removeProperty('visibility');
      scene.inert = false;
      const copy = scene.querySelector('.copy');
      copy.inert = false;
      copy.style.removeProperty('opacity');
      copy.style.removeProperty('translate');
      const art = scene.querySelector('.art');
      art.style.removeProperty('translate');
      art.style.removeProperty('scale');
      art.style.removeProperty('opacity');
      art.style.removeProperty('clip-path');
      art.inert = false;
    });
    duoPanel.style.removeProperty('opacity');
    duoPanel.style.removeProperty('visibility');
    duoPanel.inert = false;
    herSteps.forEach(step => step.classList.add('is-in'));
    strips.forEach(({track}) => track.style.removeProperty('transform'));
    styleCache = new WeakMap();
    renderStory();
    return;
  }
  if (wasPinned) {
    scrollTo({top: scrollY + story.getBoundingClientRect().top + unwarp(savedProgress) * scrollRange, behavior: 'instant'});
  }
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
  const box = story.getBoundingClientRect();
  return pinned && box.top <= 2 && box.bottom >= innerHeight - 2;
}
function sceneNow() {
  const progress = warp(clamp(-story.getBoundingClientRect().top / scrollRange));
  let index = 0;
  starts.forEach((start, i) => { if (progress >= start) index = i; });
  return index;
}
function stepScene(dir) {
  if (!storyOnScreen() || !document.body || document.querySelector('dialog[open]') || document.getElementById('tarot-intro')) return false;
  const progress = warp(clamp(-story.getBoundingClientRect().top / scrollRange));
  let at = 0;
  stops.forEach((stop, i) => { if (progress >= stop - .004) at = i; });
  const target = dir > 0 ? at + 1 : (progress > stops[at] + .01 ? at : at - 1);
  if (target < 0 || target >= stops.length) return false;
  if (performance.now() >= stepLockUntil) animateScroll(scrollY + story.getBoundingClientRect().top + unwarp(stops[target]) * scrollRange, 1300);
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
  const position = index === 0 ? 0 : Math.min(.995, starts[index] + (scenes[index].id === 'formats' ? .035 : .025));
  const top = scrollY + story.getBoundingClientRect().top + unwarp(position) * scrollRange;
  if (behavior === 'smooth') animateScroll(top);
  else scrollTo({top, behavior});
}

function closeMenu() {}

function hashTarget(hash) {
  const legacyFormat = /^#format-([2-5])$/.exec(hash);
  if (legacyFormat) {
    selectFormat(Number(legacyFormat[1]) - 1, true);
    return scenes.findIndex(scene => scene.id === 'formats');
  }
  return scenes.findIndex(scene => '#' + scene.id === hash);
}

const tarotIntro = document.getElementById('tarot-intro');
const tarotCard = document.getElementById('tarot-card');
const tarotArrow = document.querySelector('.tarot-hint-arrow');
function fitTarotArrow() {
  if (!tarotArrow || !tarotCard) return;
  tarotArrow.style.width = '';
  tarotArrow.style.height = '';
  if (innerWidth <= 760) {
    const h = tarotCard.getBoundingClientRect().top - tarotArrow.getBoundingClientRect().top - 14;
    if (h > 30) tarotArrow.style.height = Math.round(Math.min(h, 120)) + 'px';
    return;
  }
  const w = tarotCard.getBoundingClientRect().left - tarotArrow.getBoundingClientRect().left - 18;
  if (w > 40) tarotArrow.style.width = Math.round(w) + 'px';
}
fitTarotArrow();
addEventListener('resize', fitTarotArrow);
addEventListener('load', fitTarotArrow);

if (tarotIntro && tarotCard) {
  let tarotStarted = false;
  tarotCard.addEventListener('click', () => {
    if (tarotStarted) return;
    tarotStarted = true;
    const targetArt = document.querySelector('.hero .art');
    const cardRect = tarotCard.getBoundingClientRect();
    const artRect = targetArt ? targetArt.getBoundingClientRect() : cardRect;
    const dx = (artRect.left + artRect.width / 2) - (cardRect.left + cardRect.width / 2);
    const dy = (artRect.top + artRect.height / 2) - (cardRect.top + cardRect.height / 2);
    const scale = Math.max(.5, Math.min(1.5, artRect.height / Math.max(1, cardRect.height)));
    tarotIntro.classList.add('is-fading');
    tarotCard.classList.add('is-docking');
    tarotCard.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px) scale(${scale})`;
    setTimeout(() => {
      tarotCard.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px) scale(${scale}) rotateY(180deg)`;
      setTimeout(() => {
        tarotIntro.classList.add('is-done');
        setTimeout(() => tarotIntro.remove(), 650);
      }, 1050);
    }, 1050);
  });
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
if (typeof reducedMotion.addEventListener === 'function') reducedMotion.addEventListener('change', resizeStory);
else if (typeof reducedMotion.addListener === 'function') reducedMotion.addListener(resizeStory);
resizeStory();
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
const endpoint = String(config.leadEndpoint || '').trim();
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

const dialog = document.querySelector('#contact-dialog');
const form = document.querySelector('#contact-form');
const submit = document.querySelector('#submit-lead');
const formStatus = document.querySelector('#form-status');
const result = document.querySelector('#message-result');
const resultEyebrow = document.querySelector('#result-eyebrow');
const resultTitle = document.querySelector('#result-title');
const resultDescription = document.querySelector('#result-description');
const sendTelegram = document.querySelector('#send-telegram');
let selectedFormat = '';
let submitting = false;
let submissionId = '';

if (!endpoint && telegram) {
  submit.textContent = 'Продолжить в Telegram';
  document.querySelector('.form-intro').textContent = 'Передадим детали в чат с Владиславом.';
  document.querySelector('.form-note').textContent = 'После заполнения откроется Telegram с текстом заявки. Отправьте сообщение в чате.';
  document.querySelector('#contact-label span').textContent = 'Телефон (по желанию)';
  form.elements.contact.required = false;
} else if (!endpoint) {
  submit.hidden = true;
  formStatus.textContent = 'Отправка заявок временно недоступна.';
}
document.querySelectorAll('[data-open]').forEach(button => {
  button.addEventListener('click', () => {
    selectedFormat = button.dataset.format || (scenes[activeIndex] && scenes[activeIndex].id === 'formats' ? formatPanels[currentFormat].querySelector('h3').textContent : '');
    form.hidden = false;
    result.hidden = true;
    closeMenu();
    dialog.showModal();
    document.body.classList.add('dialog-open');
  });
});
document.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => document.body.classList.remove('dialog-open'));
dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
form.addEventListener('input', () => { submissionId = ''; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting) return;
  const fields = Object.fromEntries(new FormData(form));
  if (fields.website) return;
  if (!endpoint && telegram) {
    const lines = [
      'Владислав, здравствуйте! Хотим обсудить свадьбу.',
      'Меня зовут ' + fields.name.trim() + '.'
    ];
    if (fields.date) {
      const [year, month, day] = fields.date.split('-');
      lines.push('Дата: ' + day + '.' + month + '.' + year);
    }
    if (fields.place.trim()) lines.push('Город и площадка: ' + fields.place.trim());
    if (selectedFormat) lines.push('Формат: ' + selectedFormat);
    if (fields.contact.trim()) lines.push('Связь: ' + fields.contact.trim());
    if (fields.details.trim()) lines.push(fields.details.trim());
    const destination = new URL(telegram);
    destination.searchParams.set('text', lines.join('\n'));
    sendTelegram.href = destination.href;
    sendTelegram.hidden = false;
    sendTelegram.textContent = 'Открыть заявку в Telegram';
    resultEyebrow.textContent = 'Продолжим в чате';
    resultTitle.textContent = 'Ваши идеи уже собраны';
    resultDescription.textContent = 'Текст заявки откроется в чате с Владиславом. Нажмите «Отправить» в Telegram.';
    form.hidden = true;
    result.hidden = false;
    window.open(destination.href, '_blank', 'noopener');
    sendTelegram.focus();
    return;
  }
  if (!endpoint) return;
  if (!submissionId) submissionId = crypto.randomUUID();
  submitting = true;
  submit.disabled = true;
  submit.textContent = 'Отправляем…';
  formStatus.textContent = '';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      signal: controller.signal,
      body: JSON.stringify({
        name: fields.name.trim(),
        contact: fields.contact.trim(),
        date: fields.date,
        place: fields.place.trim(),
        details: fields.details.trim(),
        format: selectedFormat,
        submissionId
      })
    });
    if (!response.ok) throw new Error('delivery');
    resultEyebrow.textContent = 'Заявка отправлена';
    resultTitle.textContent = 'Спасибо за знакомство';
    resultDescription.textContent = 'Владислав получил ваши контакты и детали свадьбы.';
    sendTelegram.hidden = !telegram;
    if (telegram) sendTelegram.href = telegram;
    form.hidden = true;
    result.hidden = false;
    form.reset();
    submissionId = '';
    document.querySelector('#edit-message').focus();
  } catch {
    formStatus.textContent = 'Не удалось отправить заявку. Данные сохранены в форме. Попробуйте ещё раз' + (telegram ? ' или напишите в Telegram.' : '.');
  } finally {
    clearTimeout(timeout);
    submitting = false;
    submit.disabled = false;
    submit.textContent = 'Отправить заявку';
  }
});
document.querySelector('#edit-message').addEventListener('click', () => {
  result.hidden = true;
  form.hidden = false;
  form.elements.name.focus();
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
  const showSteps = () => { giftText.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => giftText.classList.add('is-in'))); };
  const settle = () => { frame(giftBox, 5); frame(giftCar, 0); giftCar.style.opacity = 1; giftCar.style.transform = 'none'; showSteps(); };
  const resetGift = () => {
    giftTimers.forEach(clearTimeout); giftTimers = [];
    if (giftAnimation) giftAnimation.cancel();
    giftButton.classList.remove('is-open', 'is-busy');
    giftButton.setAttribute('aria-expanded', 'false');
    frame(giftBox, 0); giftCar.style.opacity = 0; giftCar.style.transform = '';
    giftText.classList.remove('is-in'); giftText.hidden = true;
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
    later(showSteps, 3000);
    later(() => giftButton.classList.remove('is-busy'), 3500);
  });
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
  photoDialog.addEventListener('click', () => photoDialog.close());
}

const videoDialog = document.getElementById('video-dialog');
if (videoDialog) {
  const frame = videoDialog.querySelector('iframe');
  const box = videoDialog.querySelector('.video-frame');
  document.querySelectorAll('[data-video]').forEach(tile => tile.addEventListener('click', event => {
    event.preventDefault();
    box.classList.toggle('is-tall', tile.dataset.ratio === 'tall');
    frame.title = tile.querySelector('img').alt;
    frame.src = 'https://vk.com/video_ext.php?oid=61488431&id=' + tile.dataset.video + '&hd=2&autoplay=1' + (tile.dataset.extra || '');
    videoDialog.showModal();
  }));
  const stopVideo = () => { frame.src = 'about:blank'; };
  videoDialog.addEventListener('close', stopVideo);
  videoDialog.addEventListener('click', event => { if (event.target === videoDialog) videoDialog.close(); });
  videoDialog.querySelector('.photo-close').addEventListener('click', () => videoDialog.close());
}

document.querySelectorAll('.rev').forEach(card => {
  const text = card.querySelector('.rev-text');
  const more = card.querySelector('.rev-more');
  const check = () => { if (!card.classList.contains('is-open')) more.hidden = text.scrollHeight <= text.clientHeight + 1; };
  more.addEventListener('click', () => {
    const open = card.classList.toggle('is-open');
    more.textContent = open ? 'Свернуть' : 'Читать полностью';
  });
  check();
  addEventListener('resize', check);
});

/* Mobile only: keep scene photos below their text on short screens (iPhone Safari bars) */
function fitSceneArt() {
  const stage = document.querySelector('.is-pinned .stage');
  if (!stage) return;
  const mobile = innerWidth <= 760;
  const stageH = stage.clientHeight;
  stage.querySelectorAll('.scene').forEach((scene) => {
    const copy = scene.querySelector('.copy');
    const art = scene.querySelector('.art');
    if (!copy || !art) return;
    art.style.top = ''; art.style.height = '';
    if (scene.classList.contains('hero') || scene.querySelector('.strip')) return;
    if (!mobile) return;
    const cs = getComputedStyle(art);
    const wantTop = parseFloat(cs.top);
    const wantH = parseFloat(cs.height);
    const copyBottom = copy.offsetTop + copy.offsetHeight;
    const limit = stageH - 77 - 12;
    const minTop = copyBottom + 14;
    if (wantTop >= minTop && wantTop + wantH <= limit) return;
    const top = Math.max(wantTop, minTop);
    const h = Math.max(Math.min(wantH, limit - top), 90);
    art.style.top = Math.round(top) + 'px';
    art.style.height = Math.round(h) + 'px';
  });
}
fitSceneArt();
addEventListener('resize', fitSceneArt);
addEventListener('load', fitSceneArt);
addEventListener('orientationchange', () => setTimeout(fitSceneArt, 300));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSceneArt);

// Outside the pinned story (short screens, reduced motion) both chains simply appear.
if ('IntersectionObserver' in window) {
  new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting && !pinned) herSteps.forEach(step => step.classList.add('is-in'));
  })).observe(duoPanel);
}
