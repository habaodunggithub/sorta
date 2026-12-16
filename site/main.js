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
  windows: { name: 'Windows' },
  mac: { name: 'macOS' },
  linux: { name: 'Linux' },
  android: { name: 'Android' },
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

// Downloads: one system at a time, the visitor's own first. Without this
// script the tabs stay hidden and every system is shown.
const tabList = document.querySelector('.dl-tabs');
const tabs = [...tabList.querySelectorAll('[role="tab"]')];
const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));

function selectTab(chosen, focus = false) {
  tabs.forEach((tab, i) => {
    const selected = tab === chosen;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    panels[i].hidden = !selected;
  });
  if (focus) chosen.focus();
}

tabList.addEventListener('click', (event) => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) selectTab(tab);
});
tabList.addEventListener('keydown', (event) => {
  const at = tabs.indexOf(document.activeElement);
  if (at < 0) return;
  const next = {
    ArrowRight: (at + 1) % tabs.length,
    ArrowLeft: (at - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  selectTab(tabs[next], true);
});
for (const panel of panels) {
  panel.setAttribute('role', 'tabpanel');
  panel.tabIndex = 0;
}
tabList.hidden = false;
selectTab(tabs.find((tab) => tab.dataset.platform === yours) ?? tabs[0]);

if (platforms[yours]) {
  heroLabel.textContent = `Download for ${platforms[yours].name}`;
  const tag = document.createElement('span');
  tag.className = 'yours';
  tag.textContent = 'Your device';
  document.querySelector(`.dl[data-platform="${yours}"] .dl-title`).append(tag);
} else if (yours === 'ios') {
  // An .ipa is installed from a computer, so the button shows how.
  heroLabel.textContent = 'How to install on iPhone';
  heroNote.textContent =
    'On iPhone and iPad, Sorta is installed from a computer with your Apple ID.';
  const tag = document.createElement('span');
  tag.className = 'yours';
  tag.textContent = 'Your device';
  document.querySelector('.dl[data-platform="ios"] .dl-title').append(tag);
}

/**
 * Only Chromium browsers say whether a Mac has an Intel chip; Safari and Firefox
 * say "Intel" on every Mac. Apple silicon is assumed unless the browser knows
 * better: every Mac made since 2020 has moved to it.
 */
let intelMac = false;
async function detectMacChip() {
  const hints = await navigator.userAgentData?.getHighEntropyValues?.(['architecture']);
  intelMac = hints?.architecture === 'x86';
}

async function showLatestRelease() {
  const response = await fetch('release.json', { cache: 'no-cache' });
  if (!response.ok) return; // Keep the links to the latest release page.
  const release = await response.json();

  // A card may offer more than one file (Linux: .deb and AppImage). Each button
  // names the end of its file in data-asset; the line after it shows the file,
  // under a label for whom it is meant when there are two. The main button at the top takes the first file, but
  // on Linux the .deb only when the browser says Ubuntu, Debian or Mint (Firefox
  // there does): the AppImage runs everywhere else. On a Mac, the Intel file only
  // when the browser says so.
  const debian = /Ubuntu|Debian|Mint/i.test(navigator.userAgent);
  if (yours === 'mac') await detectMacChip().catch(() => {});
  for (const card of document.querySelectorAll('.dl')) {
    card.querySelectorAll('.dl-btn').forEach((button, index) => {
      const asset = (release.assets ?? []).find((a) => a.name.endsWith(button.dataset.asset));
      if (!asset) return;
      button.href = asset.url;
      const line = button.nextElementSibling;
      const file = line.matches('[data-file]') ? line : line.querySelector('[data-file]');
      file.textContent = `${asset.name} · ${formatSize(asset.size)}`;
      const main =
        card.dataset.platform === 'linux'
          ? asset.name.endsWith('.deb') === debian
          : card.dataset.platform === 'mac'
            ? asset.name.endsWith('-x64.dmg') === intelMac
            : index === 0;
      // On an iPhone the button shows how to install instead: an .ipa needs a computer.
      if (main && card.dataset.platform === yours && yours !== 'ios') heroLink.href = asset.url;
    });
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
      .map((key) => platforms[key].name);
    const list = `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`;
    heroNote.textContent = `Version ${version} · Free for personal use · Also for ${list}`;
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

// Support: the number of stars, when GitHub answers, and a button that copies the
// account number for the bank transfer.
async function showStars() {
  const response = await fetch('https://api.github.com/repos/habaodunggithub/sorta');
  if (!response.ok) return;
  const { stargazers_count: count } = await response.json();
  if (typeof count !== 'number') return;
  const stars = document.getElementById('stars');
  stars.textContent = `★ ${count.toLocaleString('en')}`;
  stars.hidden = false;
}
showStars().catch(() => {
  // Offline or rate-limited: the button works without the number.
});

const copyButton = document.getElementById('copy-account');
copyButton?.addEventListener('click', async () => {
  const account = document.getElementById('account').textContent.trim();
  try {
    await navigator.clipboard.writeText(account);
  } catch {
    return; // No clipboard here: the number stays on screen to type.
  }
  copyButton.classList.add('done');
  copyButton.setAttribute('aria-label', 'Account number copied');
  setTimeout(() => {
    copyButton.classList.remove('done');
    copyButton.setAttribute('aria-label', 'Copy the account number');
  }, 1800);
});
