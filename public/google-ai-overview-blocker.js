const overviewStorageKey = 'googleAiOverviewsBlocked';
const overviewStyleId = 'heartbloom-ai-overview-style';
const hiddenAttribute = 'data-heartbloom-ai-overview-hidden';
const overviewMarkers = '#m-x-content, [data-attrid="AIOverview" i], [data-attrid="ai_overview" i], [aria-label="AI Overview" i]';
const protectedIds = new Set(['search', 'rso', 'rcnt', 'center_col', 'cnt', 'main']);
const headingPattern = /^(?:AI Overview|AI-översikt(?:er)?)$/i;

let overviewBlocked = false;
let settingChangedSinceLoad = false;
let observer = null;
let scanTimeout = null;

function isSearchResultsPage() {
  return location.pathname === '/search';
}

function isSafeContainer(element) {
  if (element === document.body || element === document.documentElement) return false;
  if (protectedIds.has(element.id) || element.getAttribute('role') === 'main') return false;
  if (element.querySelector('#search, #rso')) return false;
  return element.getBoundingClientRect().height <= Math.max(1500, window.innerHeight * 0.75);
}

function findOverviewContainer(marker) {
  let element = marker;
  for (let depth = 0; depth < 12 && element.parentElement; depth += 1) {
    const parent = element.parentElement;
    if (!isSafeContainer(parent)) break;
    if (parent.hasAttribute('data-hveid')) return parent;
    element = parent;
  }
  return isSafeContainer(marker) ? marker : null;
}

function installStyle() {
  if (document.getElementById(overviewStyleId)) return;
  const parent = document.head || document.documentElement;
  if (!parent) return;
  const style = document.createElement('style');
  style.id = overviewStyleId;
  style.textContent = `[${hiddenAttribute}] { display: none !important; }`;
  parent.appendChild(style);
}

function scanForOverviews() {
  if (!overviewBlocked || !isSearchResultsPage()) return;
  installStyle();

  const markers = new Set(document.querySelectorAll(overviewMarkers));
  for (const heading of document.querySelectorAll('h1, h2, h3, [role="heading"]')) {
    if (heading.closest('a[href]')) continue;
    if (headingPattern.test(heading.textContent.trim())) markers.add(heading);
  }

  for (const marker of markers) {
    const container = findOverviewContainer(marker);
    if (container && !container.hasAttribute(hiddenAttribute)) container.setAttribute(hiddenAttribute, '');
  }
}

function applyOverviewSetting(next) {
  overviewBlocked = next;
  if (!next) {
    observer?.disconnect();
    observer = null;
    clearTimeout(scanTimeout);
    scanTimeout = null;
    document.getElementById(overviewStyleId)?.remove();
    for (const element of document.querySelectorAll(`[${hiddenAttribute}]`)) element.removeAttribute(hiddenAttribute);
    return;
  }

  if (!document.documentElement) return;
  scanForOverviews();
  if (!observer) {
    observer = new MutationObserver(() => {
      if (scanTimeout !== null) return;
      scanTimeout = setTimeout(() => {
        scanTimeout = null;
        scanForOverviews();
      }, 50);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !(overviewStorageKey in changes)) return;
  settingChangedSinceLoad = true;
  applyOverviewSetting(changes[overviewStorageKey].newValue === true);
});

chrome.storage.local.get(overviewStorageKey).then((items) => {
  if (!settingChangedSinceLoad) applyOverviewSetting(items[overviewStorageKey] === true);
}).catch((error) => console.error('Could not load the AI Overview setting:', error));

document.addEventListener('DOMContentLoaded', () => {
  if (overviewBlocked) applyOverviewSetting(true);
}, { once: true });
