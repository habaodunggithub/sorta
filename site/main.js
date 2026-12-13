// Theme switch, and download links that point at the files of the latest
// release. release.json is written when the site is deployed; without it every
// download button opens the latest release on GitHub instead.

const root = document.documentElement;
const themeButton = document.getElementById('theme');

function showTheme() {
  const dark = root.dataset.theme === 'dark';
  themeButton.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}

themeButton.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('sorta-theme', root.dataset.theme);
  } catch {
    // Not remembered, but switched for this visit.
  }
  showTheme();
});
showTheme();

const platforms = {
  windows: { name: 'Windows', suffix: '-x64.exe' },
  linux: { name: 'Linux', suffix: '-x86_64.AppImage' },
  android: { name: 'Android', suffix: '-android.apk' },
};

function detectPlatform() {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  // iPads ask for the desktop site and say they are Macs.
  if (/Macintosh|Mac OS X/i.test(ua)) return navigator.maxTouchPoints > 1 ? 'ios' : 'mac';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Linux|X11|CrOS/i.test(ua)) return 'linux';
  return null;
}

function formatSize(bytes) {
  return bytes >= 1e6
    ? `${Math.round(bytes / 1e6)} MB`
    : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

const yours = detectPlatform();
const heroLink = document.getElementById('hero-download');
const heroLabel = document.getElementById('hero-download-label');
const heroNote = document.getElementById('hero-note');

if (platforms[yours]) {
  heroLabel.textContent = `Download for ${platforms[yours].name}`;
  const card = document.querySelector(`.dl[data-platform="${yours}"]`);
  card.classList.add('is-yours');
  const tag = document.createElement('span');
  tag.className = 'yours';
  tag.textContent = 'Your device';
  card.prepend(tag);
} else if (yours === 'mac' || yours === 'ios') {
  heroLabel.textContent = 'See downloads';
  heroNote.textContent = `Sorta is not available for ${
    yours === 'mac' ? 'macOS' : 'iPhone and iPad'
  } yet. Windows, Linux and Android are ready.`;
}

async function showLatestRelease() {
  const response = await fetch('release.json', { cache: 'no-cache' });
  if (!response.ok) return; // Keep the links to the latest release page.
  const release = await response.json();

  for (const card of document.querySelectorAll('.dl')) {
    const { suffix } = platforms[card.dataset.platform];
    const asset = (release.assets ?? []).find((a) => a.name.endsWith(suffix));
    if (!asset) continue;
    card.querySelector('.dl-btn').href = asset.url;
    card.querySelector('[data-file]').textContent = `${asset.name} · ${formatSize(asset.size)}`;
    if (card.dataset.platform === yours) heroLink.href = asset.url;
  }

  const version = String(release.tagName ?? '').replace(/^v/, '');
  if (!version) return;
  const date = new Date(release.publishedAt);
  const released = Number.isNaN(date.getTime())
    ? ''
    : `, released ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  document.getElementById('release-line').textContent = `Version ${version}${released}.`;
  if (platforms[yours]) {
    const others = Object.keys(platforms)
      .filter((key) => key !== yours)
      .map((key) => platforms[key].name)
      .join(' and ');
    heroNote.textContent = `Version ${version} · Free for personal use · Also for ${others}`;
  }
}

showLatestRelease().catch(() => {
  // Offline or not deployed yet: the links to the latest release page stay.
});

// The promo video: a glass play/pause button and a thin progress line replace the
// browser's controls, which cannot be styled. Without this script the controls stay.
const promo = document.querySelector('.frame-video');
if (promo) {
  const video = promo.querySelector('video');
  const play = promo.querySelector('.video-play');
  const bar = promo.querySelector('.video-progress');
  const fill = bar.querySelector('span');
  video.controls = false;
  play.hidden = false;
  bar.hidden = false;
  const toggle = () => (video.paused ? video.play() : video.pause());
  play.addEventListener('click', toggle);
  video.addEventListener('click', toggle);
  video.addEventListener('play', () => {
    promo.classList.add('playing');
    play.setAttribute('aria-label', 'Pause the video');
  });
  video.addEventListener('pause', () => {
    promo.classList.remove('playing');
    play.setAttribute('aria-label', 'Play the video');
  });
  video.addEventListener('timeupdate', () => {
    fill.style.width = `${(100 * video.currentTime) / (video.duration || 1)}%`;
  });
  bar.addEventListener('click', (event) => {
    const box = bar.getBoundingClientRect();
    if (video.duration)
      video.currentTime = ((event.clientX - box.left) / box.width) * video.duration;
  });
}
