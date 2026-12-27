(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (selector) => document.querySelector(selector);
  const nav = $('#navigation');
  const menu = $('.menu');
  const header = $('.masthead');
  const dialog = $('#viewer');
  const panel = $('.dialog-body');
  const sections = Array.from(nav.querySelectorAll('a'), a => [a, $(a.hash)]);
  const inChinese = () => root.lang === 'zh-Hans';
  const t = (en, zh) => inChinese() ? zh : en;
  const langKey = 'yaoxin-niu-language';
  const labels = Array.from(document.querySelectorAll('[data-zh]'), el => [el, el.getAttribute('aria-label')]);
  const alts = Array.from(document.querySelectorAll('[data-alt-zh]'), el => [el, el.alt]);
  const englishTitle = document.title;

  function setLanguage(language) {
    root.lang = language === 'zh-Hans' ? 'zh-Hans' : 'en';
    document.title = t(englishTitle, '牛垚鑫 · Yaoxin Niu | 清华大学');
    for (const [el, label] of labels) el.setAttribute('aria-label', t(label, el.dataset.zh));
    for (const [el, alt] of alts) el.alt = t(alt, el.dataset.altZh);
    $('#copy-email').title = $('#copy-email').getAttribute('aria-label');
    $('.language').title = $('.language').getAttribute('aria-label');
  }

  function setMenu(open) {
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.querySelector('use').setAttribute('href', open ? '#i-close' : '#i-menu');
  }
  menu.addEventListener('click', () => {
    const opening = !nav.classList.contains('open');
    setMenu(opening);
    if (opening) nav.querySelector('a').focus({preventScroll: true});
  });
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) setMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (!header.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      setMenu(false);
      menu.focus();
    }
  });

  function currentSection() {
    const edge = header.offsetHeight + 62;
    const atEnd = Math.ceil(scrollY + innerHeight) >= root.scrollHeight - 1;
    if (atEnd) {
      const anchored = sections.find(([a, el]) => a.hash === location.hash && el.getBoundingClientRect().top >= edge - 62);
      return anchored || sections[sections.length - 1];
    }
    let active = sections[0];
    for (const pair of sections) {
      if (pair[1].getBoundingClientRect().top <= edge) active = pair;
    }
    return active;
  }
  function markSection() {
    const [current] = currentSection();
    if (current.hasAttribute('aria-current')) return;
    for (const [a] of sections) a.removeAttribute('aria-current');
    current.setAttribute('aria-current', 'location');
  }

  $('.language').addEventListener('click', () => {
    const section = currentSection()[1];
    const offset = section.getBoundingClientRect().top;
    setLanguage(inChinese() ? 'en' : 'zh-Hans');
    try { localStorage.setItem(langKey, root.lang); } catch { /* Optional preference. */ }
    if (scrollY > 20) scrollBy({top: section.getBoundingClientRect().top - offset, behavior: 'instant'});
    markSection();
  });
  let language;
  try { language = localStorage.getItem(langKey); } catch { /* Works with storage disabled. */ }
  setLanguage(language);
  window.addEventListener('scroll', markSection, {passive: true});
  window.addEventListener('resize', () => {
    if (innerWidth > 760) setMenu(false);
    markSection();
  });
  window.addEventListener('hashchange', markSection);
  window.addEventListener('load', markSection);

  let noticeTimer;
  function notify(message) {
    const status = dialog.open ? dialog.querySelector('.status') : $('body > .status');
    clearTimeout(noticeTimer);
    document.querySelectorAll('.status').forEach(el => el.textContent = '');
    status.textContent = message;
    noticeTimer = setTimeout(() => { status.textContent = ''; }, 2100);
  }

  // Some browsers disable the Clipboard API on file:// URLs.
  async function copyText(text, original) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const field = document.createElement('textarea');
      field.className = 'clipboard-helper';
      field.value = text;
      const focus = document.activeElement;
      (dialog.open ? dialog : document.body).append(field);
      field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* Select the original below. */ }
      field.remove();
      focus?.focus({preventScroll: true});
      if (!copied) {
        const range = document.createRange();
        range.selectNodeContents(original);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        notify(t('Text selected. Use your browser’s Copy command.', '已选中文字，请使用浏览器的复制功能。'));
      }
      return copied;
    }
  }
  $('#copy-email').addEventListener('click', async () => {
    const address = $('.mail a span');
    if (await copyText(address.textContent, address)) notify(t('Email address copied', '邮箱地址已复制'));
  });
  panel.addEventListener('click', async event => {
    if (!event.target.closest('.copy-bib')) return;
    const entry = panel.querySelector('pre');
    if (await copyText(entry.textContent, entry)) notify(t('BibTeX copied', 'BibTeX 已复制'));
  });

  document.querySelectorAll('[data-dialog]').forEach(trigger => {
    trigger.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const source = document.getElementById(trigger.dataset.dialog);
      if (!source || typeof dialog.showModal !== 'function') return;
      event.preventDefault();
      const figure = source.tagName === 'TEMPLATE';
      const paper = trigger.closest('article').querySelector('h3').textContent.split(':')[0];
      $('#dialog-title').textContent = figure ? paper : paper + ' · BibTeX';
      dialog.classList.toggle('full-figure', figure);
      panel.replaceChildren((figure ? source.content : source.querySelector('.bib-content')).cloneNode(true));
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  });
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    const box = dialog.getBoundingClientRect();
    if (event.target === dialog &&
        (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) {
      dialog.close();
    }
  });
  dialog.addEventListener('close', () => {
    panel.replaceChildren();
    dialog.querySelector('.status').textContent = '';
  });
  root.classList.add('js');
  markSection();
})();
