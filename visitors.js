(() => {
  'use strict';
  const panel = document.querySelector('#visitors');
  const find = selector => panel.querySelector(selector);
  const zh = () => document.documentElement.lang === 'zh-Hans';
  const tr = (en, cn) => zh() ? cn : en;
  const number = n => n.toLocaleString(zh() ? 'zh-CN' : 'en-US');

  // The previous sections change height when the language switches. Retain the
  // end of the document if the reader was looking at this last section.
  document.querySelector('.language').addEventListener('click', () => {
    if (panel.hidden || innerHeight + scrollY < document.documentElement.scrollHeight - 2) return;
    requestAnimationFrame(() => scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
  }, true);

  // Each plotted location represents a country or region, never an individual.
  const geography = window.globeGeography;
  const world = find('#visit-world');
  const context = world.getContext('2d');
  const tip = find('#visit-marker');
  const motion = find('.earth');
  let skipClick = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let spinning = !reduce.matches, active = false, dragging = null, hovering = false;
  let snapshot, pins = [], hot = null, points = [], side = 0, request = 0, last = 0;
  let longitude = 103, latitude = 21;
  const rad = Math.PI / 180, tau = Math.PI * 2;
  const {sin, cos, max, min, sqrt} = Math;
  const xyz = (x, y) => [sin(x*rad)*cos(y*rad), sin(y*rad), cos(x*rad)*cos(y*rad)];
  const land = [], grid = [];

  function makeEarth() {
    if (land.length) return;
    for (const [lat, n, ...segments] of geography.land) {
      for (let i = 0; i < segments.length; i += 2) {
        for (let j = segments[i]; j < segments[i+1]; j++) {
          land.push(xyz((j + 0.5)*360/n - 180, lat));
        }
      }
    }
    for (let lon = 0; lon < 360; lon += 30) {
      grid.push(Array.from({length:61}, (_, i) => xyz(lon, i*3 - 90)));
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      grid.push(Array.from({length:121}, (_, i) => xyz(i*3, lat)));
    }
  }

  function render() {
    if (!context || !side || !active) return;
    const a = cos(longitude*rad), b = sin(longitude*rad);
    const d = sin(latitude*rad), e = cos(latitude*rad);
    const radius = 124;
    const project = ([x, y, z]) => {
      const t = x*b + z*a;
      return [(x*a - z*b)*radius, (-y*e + t*d)*radius, y*d + t*e];
    };
    const ctx = context;
    ctx.setTransform(side/270, 0, 0, side/270, side/2, side/2);
    ctx.clearRect(-135,-135,270,270);
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, tau);
    ctx.clip();
    const water = ctx.createRadialGradient(-38,-48,6,0,0,125);
    water.addColorStop(0, '#fefcff');
    water.addColorStop(.65, '#f1e9fc');
    water.addColorStop(.9, '#e6d7f5');
    water.addColorStop(1, '#d4bce9');
    ctx.fillStyle = water;
    ctx.fillRect(-125,-125,250,250);
    ctx.lineWidth = .55;
    ctx.strokeStyle = '#dac9eb';
    ctx.beginPath();
    for (const path of grid) {
      let start = true;
      for (const v of path) {
        const [x, y, z] = project(v);
        if (z < 0) { start = true; continue; }
        if (start) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        start = false;
      }
    }
    ctx.stroke();

    ctx.fillStyle = '#9465b7';
    ctx.beginPath();
    for (const v of land) {
      const [x, y, z] = project(v);
      if (z <= 0) continue;
      const size = .31 + .82*sqrt(z);
      ctx.moveTo(x+size,y);
      ctx.arc(x, y, size, 0, tau);
    }
    ctx.fill();
    function dot(x, y, r, color, alpha) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x,y,r,0,tau);
      ctx.fillStyle = color;
      ctx.fill();
    }
    points = [];
    for (const pin of pins) {
      const [x,y,z] = project(pin.coord);
      if (z <= .01) continue;
      points.push({x,y,pin});
      const opacity = min(1, z*8);
      const size = 2.65 + min(1.4, Math.log10(pin.views + 1)*.8);
      dot(x,y,size+4.5,'#7234a6',opacity*.2);
      dot(x,y,size+1.2,'white',opacity);
      dot(x,y,size,'#510980',opacity);
      if (pin === hot) {
        ctx.beginPath();
        ctx.arc(x,y,size+4,0,tau);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#5b247b';
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0,0,radius,0,tau);
    ctx.lineWidth = .7;
    ctx.strokeStyle = '#d1b9e4';
    ctx.stroke();
  }

  function play() {
    return spinning && active && !dragging && !hovering && !document.hidden;
  }
  function frame(t) {
    request = 0;
    if (!play()) return;
    if (t-last >= 1000/30) {
      if (last) longitude = (longitude - min(t-last,100)*.0038 + 360)%360;
      last = t;
      render();
    }
    request = requestAnimationFrame(frame);
  }
  function animate() {
    if (!play()) {
      cancelAnimationFrame(request);
      last = request = 0;
    } else if (!request) request = requestAnimationFrame(frame);
  }
  function setMotion(on) {
    spinning = on;
    const caption = spinning ? tr('Pause rotation','暂停旋转') : tr('Resume rotation','继续旋转');
    motion.setAttribute('aria-label', tr('Visitor globe. Drag or use arrow keys to rotate. ',
      '访客地球。可拖动或按方向键旋转。') + caption);
    animate();
  }
  function resize() {
    const pixels = Math.round(world.getBoundingClientRect().width * min(devicePixelRatio || 1,3));
    if (!pixels || pixels === side) return;
    world.width = world.height = side = pixels;
    render();
  }
  function showPin(pin) {
    hot = pin;
    tip.hidden = !pin;
    tip.textContent = pin ? pin.label : '';
    render();
  }
  function pick(event) {
    const r = world.getBoundingClientRect();
    const x = (event.clientX-r.left)*270/r.width - 135;
    const y = (event.clientY-r.top)*270/r.height - 135;
    let dist = event.pointerType === 'touch' ? 18 : 11;
    let best = null;
    for (const p of points) {
      const delta = Math.hypot(x-p.x,y-p.y);
      if (delta < dist) { best = p.pin; dist = delta; }
    }
    if (best !== hot) showPin(best);
  }
  function orient(lon, lat) {
    longitude = lon;
    latitude = max(-80, min(80,lat));
    showPin(null);
  }
  world.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    skipClick = false;
    dragging = {x:event.clientX, y:event.clientY, longitude, latitude, moved:false};
    world.setPointerCapture(event.pointerId);
    animate();
  });
  world.addEventListener('pointermove', event => {
    if (!event.isPrimary) return;
    if (!dragging) {
      if (event.pointerType !== 'touch') { hovering = true; animate(); pick(event); }
      return;
    }
    const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
    if (Math.hypot(dx,dy) < 3 && !dragging.moved) return;
    dragging.moved = true;
    orient(dragging.longitude-dx*.6,dragging.latitude+dy*.48);
  });
  world.addEventListener('pointerup', event => {
    if (!event.isPrimary || !dragging) return;
    skipClick = dragging.moved;
    if (!dragging.moved) {
      pick(event);
      if (hot) {
        skipClick = true;
        if (event.pointerType === 'touch') setMotion(false);
      }
    }
    dragging = null;
    animate();
  });
  world.addEventListener('lostpointercapture', () => { dragging = null; animate(); });
  world.addEventListener('pointerleave', event => {
    if (event.pointerType === 'touch') return;
    hovering = false;
    showPin(null);
    animate();
  });
  motion.addEventListener('keydown', event => {
    const delta = {ArrowLeft:[15,0], ArrowRight:[-15,0], ArrowUp:[0,-10], ArrowDown:[0,10]}[event.key];
    if (!delta) return;
    event.preventDefault();
    setMotion(false);
    orient(longitude+delta[0], latitude+delta[1]);
  });
  motion.addEventListener('click', event => {
    if (!event.detail || !skipClick) { showPin(null); setMotion(!spinning); }
    skipClick = false;
  });
  reduce.addEventListener('change', () => setMotion(!reduce.matches));
  // A jump to the last section during load can precede the browser's first
  // intersection report. Check actual viewport coordinates on scroll.
  function updateVisibility() {
    const rect = world.getBoundingClientRect();
    const visible = rect.height > 0 && rect.top < innerHeight && rect.bottom > 0;
    if (visible !== active) {
      active = visible;
      if (active) { makeEarth(); resize(); render(); }
    }
    animate();
  }
  document.addEventListener('visibilitychange', updateVisibility);
  new ResizeObserver(() => { resize(); updateVisibility(); }).observe(world);
  window.addEventListener('scroll',updateVisibility,{passive:true});
  window.addEventListener('resize',updateVisibility);

  function updateText() {
    if (!snapshot) return;
    const {visitors, views, regions, asOf} = snapshot;
    const totals = find('.visitor-totals');
    if (asOf) {
      const date = new Date(asOf).toLocaleString(zh() ? 'zh-CN' : 'en-US');
      totals.title = tr('Last saved on ', '数据保存于 ') + date;
    } else {
      totals.removeAttribute('title');
    }
    find('#visit-people').textContent = number(visitors);
    find('#visit-views').textContent = number(views);
    const codes = Object.keys(regions).filter(k => k !== 'XX' && /^[A-Z]{2}$/.test(k) && regions[k] > 0);
    const names = typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames([zh() ? 'zh-Hans' : 'en'], {type:'region'}) : null;
    const places = codes.map(code => {
      const label = (names?.of(code) || code) + ' · ' + number(regions[code]) +
        tr(regions[code] === 1 ? ' view' : ' views', ' 次浏览');
      return {code, views:regions[code], label};
    });
    find('#visit-places').textContent = places.map(p=>p.label).join(tr(', ','，'));
    pins = places.filter(p => geography.labels[p.code])
      .map(p => ({...p,coord:xyz(...geography.labels[p.code])}));
    showPin(null);
    setMotion(spinning);
  }
  new MutationObserver(updateText).observe(document.documentElement, {attributes:true, attributeFilter:['lang']});
  window.displayVisitorTotals = data => {
    if (!Number.isSafeInteger(data?.visitors) || !Number.isSafeInteger(data.views) ||
        data.visitors < 0 || data.views < data.visitors || !data.regions) return;
    const opening = panel.hidden;
    snapshot = data;
    panel.hidden = false;
    updateText();
    // A reload may restore the old scroll position before this section exists.
    // Jump only once on reveal, never when live totals replace the snapshot.
    if (opening && location.hash === '#visitors') {
      panel.scrollIntoView({behavior:'instant'});
    }
    resize();
    updateVisibility();
  };
})();
