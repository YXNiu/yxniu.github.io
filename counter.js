// The real client is kept out of the offline review build. Only a public
// workers.dev endpoint is needed. It must also be allowed in the production CSP.
export function counterForPage(service, browser = window) {
  const flag = 'yx-visited-v1';
  let once;
  async function register() {
    if (browser.location.origin !== 'https://yxniu.github.io') return null;
    const endpoint = new URL(service);
    if (endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.workers.dev') ||
        endpoint.username || endpoint.password || endpoint.pathname !== '/visits' ||
        endpoint.search || endpoint.hash) return null;
    const send = async () => {
      let first = false;
      try {
        const local = browser.localStorage;
        if (local.getItem(flag) !== 'seen') {
          // If storage is blocked we still count the page view. A failed request
          // leaves "pending", so a later visit can try again.
          local.setItem(flag,'pending');
          first = local.getItem(flag) === 'pending';
        }
      } catch { /* No persistent visitor estimate for this load. */ }
      const signal = AbortSignal.timeout(4500);
      const response = await browser.fetch(endpoint.href,{
        method:'POST', body:first ? '1' : '0', signal,
        credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
        cache:'no-store', headers:{'Content-Type':'text/plain'}
      });
      if (!response.ok) return null;
      const data = await response.json();
      if (!Number.isSafeInteger(data?.visitors) || data.visitors < 0 ||
          !Number.isSafeInteger(data.views) || data.views < data.visitors ||
          !data.regions || typeof data.regions !== 'object') return null;
      if (first) {
        try { browser.localStorage.setItem(flag,'seen'); } catch { /* Storage became unavailable. */ }
      }
      return data;
    };
    // Serialise first loads in different tabs where Web Locks are available.
    return browser.navigator.locks ? browser.navigator.locks.request(flag,send) : send();
  }
  return () => once ??= register().catch(()=>null);
}

// Only the production build includes this module and the configured endpoint.
// A blocked or offline request leaves the section hidden and the rest usable.
if (typeof document !== 'undefined') {
  const service = document.getElementById('visitor-counter')?.dataset.service;
  if (service) {
    const count = counterForPage(service);
    count().then(data => {
      if (data) window.displayVisitorTotals?.(data);
    });
  }
}
