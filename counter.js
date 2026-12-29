// No credentials, persistent identifiers or location lookups in the browser.
// A successful read selects ONE writer. POST is never replayed on a timeout.
const origin = 'https://yxniu.github.io';
const flag = 'yx-visited-v1';
const options = {credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store'};

export function validTotals(data) {
  const count = n => Number.isSafeInteger(n) && n >= 0;
  if (!count(data?.visitors) || !count(data.views) || data.visitors > data.views ||
      !data.regions || typeof data.regions !== 'object' || Array.isArray(data.regions)) return false;
  let views = 0;
  for (const [code, n] of Object.entries(data.regions)) {
    if (!/^[A-Z]{2}$/.test(code) || !count(n)) return false;
    views += n;
  }
  return views === data.views;
}

async function totals(response) {
  if (!response.ok) throw new Error('Statistics unavailable');
  const data = await response.json();
  if (!validTotals(data)) throw new Error('Invalid totals');
  return data;
}

async function timedFetch(browser, url, init, milliseconds) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await totals(await browser.fetch(url, {...options, ...init, signal:controller.signal}));
  } finally {
    clearTimeout(timer);
  }
}

// Allow for slow mobile connections. Start the second read immediately on
// primary failure, or after 1.5 s if the primary is still pending.
async function choose(primary, fallback, browser) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const probe = async url => {
    const data = await totals(await browser.fetch(url, {
      ...options, method:'GET', signal:controller.signal
    }));
    return {url, data};
  };
  let backupTimer, retryTimer;
  try {
    if (!fallback) return await probe(primary);
    if (!Promise.any) return await probe(primary).catch(() => probe(fallback));
    let startBackup;
    const delay = new Promise(resolve => { startBackup = resolve; });
    backupTimer = setTimeout(startBackup, 1500);
    const first = probe(primary).catch(error => { startBackup(); throw error; });
    // Give an intermittent connection one fresh read if neither route won.
    // All three probes share the same 15-second deadline, and none can write.
    const retry = new Promise(resolve => { retryTimer = setTimeout(resolve, 4000); });
    return await Promise.any([
      first, delay.then(() => probe(fallback)), retry.then(() => probe(primary))
    ]);
  } finally {
    clearTimeout(backupTimer);
    clearTimeout(retryTimer);
    clearTimeout(timeout);
    controller.abort();
  }
}

export function counterForPage(service, browser = window, fallback = null) {
  let once;
  async function register() {
    if (browser.location.origin !== origin) return null;
    const allowed = /^https:\/\/[a-z0-9-]+\.(pages|[a-z0-9-]+\.workers)\.dev\/visits$/;
    if (!allowed.test(service) || (fallback && !allowed.test(fallback))) return null;
    const {url, data:before} = await choose(service, fallback, browser);
    const send = async () => {
      let first = false;
      try {
        const local = browser.localStorage;
        if (local.getItem(flag) !== 'seen') {
          local.setItem(flag,'pending');
          first = local.getItem(flag) === 'pending';
        }
      } catch { /* Storage disabled: count only a page view. */ }
      let data;
      try {
        data = await timedFetch(browser, url, {
          method:'POST', body:first ? '1' : '0', keepalive:true,
          headers:{'Content-Type':'text/plain'}
        }, 15000);
      } catch {
        // The server may already have counted this request. Use its last read.
        return before;
      }
      if (first) {
        try { browser.localStorage.setItem(flag,'seen'); } catch { /* Storage disabled. */ }
      }
      return data;
    };
    // Serialise first visits across tabs without blocking their initial reads.
    return browser.navigator.locks ? browser.navigator.locks.request(flag,send) : send();
  }
  return () => once ??= register().catch(()=>null);
}

if (typeof document !== 'undefined' && location.origin === origin) {
  const config = document.getElementById('visitor-counter')?.dataset;
  if (config?.service) {
    let shown;
    function display(data) {
      if (!data || (shown && (data.asOf || data.views < shown.views ||
          data.visitors < shown.visitors))) return;
      shown = data;
      window.displayVisitorTotals?.(data);
    }
    // A same-site copy can render while the live request is still travelling.
    timedFetch(window, '/visitors.json', {}, 8000)
      .then(data => {
        if (typeof data.asOf === 'string' && Number.isFinite(Date.parse(data.asOf))) display(data);
      }).catch(() => {});
    const count = counterForPage(config.service, window, config.fallback);
    count().then(display);
  }
}
