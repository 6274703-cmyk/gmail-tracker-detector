// ==UserScript==
// @name         זיהוי מעקב במיילים - Gmail
// @namespace    copymash.gmail.tracker-detector
// @version      1.3.0
// @description  נקודה ירוקה ליד מייל שיש בו מעקב, ברשימת המיילים ובכותרת המייל הפתוח
// @match        https://mail.google.com/*
// @grant        GM_addStyle
// @grant        unsafeWindow
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/6274703-cmyk/gmail-tracker-detector/main/gmail-tracker-detector.user.js
// @downloadURL  https://raw.githubusercontent.com/6274703-cmyk/gmail-tracker-detector/main/gmail-tracker-detector.user.js
// ==/UserScript==

(function () {
  'use strict';

  // שירותים שכל תמונה מהם היא מעקב פתיחה
  const TRACKERS = {
    'mailtrack.io': 'Mailtrack', 'mltrk.io': 'Mailtrack', 'mailsuite.com': 'Mailsuite',
    'mailfoogae.appspot.com': 'Streak', 'yesware.com': 'Yesware',
    'bananatag.com': 'Bananatag', 'mixmax.com': 'Mixmax',
    'getnotify.com': 'GetNotify', 'readnotify.com': 'ReadNotify',
    'superhuman.com': 'Superhuman', 'saleshandy.com': 'Saleshandy',
    'cirrusinsight.com': 'Cirrus Insight', 'boomeranggmail.com': 'Boomerang',
    'emltrk.com': 'Litmus', 't.email36.com': 'Email36', 'google-analytics.com': 'Google Analytics'
  };

  // שירותי דיוור: תמונה רגילה מהם אינה מעקב, רק פיקסל
  const MAILERS = {
    'list-manage.com': 'Mailchimp', 'mandrillapp.com': 'Mandrill',
    'sendgrid.net': 'SendGrid', 'mailgun.org': 'Mailgun',
    'hubspotlinks.com': 'HubSpot', 'hubspotemail.net': 'HubSpot',
    'hs-sites.com': 'HubSpot', 'klclick.com': 'Klaviyo', 'klaviyomail.com': 'Klaviyo',
    'awstrack.me': 'Amazon SES', 'rs6.net': 'Constant Contact',
    'exacttarget.com': 'Salesforce', 'sendibt2.com': 'Brevo', 'sendibt3.com': 'Brevo',
    'mailerlite.com': 'MailerLite', 'mlsend.com': 'MailerLite',
    'mjt.lu': 'Mailjet', 'createsend.com': 'Campaign Monitor', 'cmail19.com': 'Campaign Monitor',
    'cmail20.com': 'Campaign Monitor', 'customeriomail.com': 'Customer.io',
    'responder.co.il': 'רב מסר', 'activetrail.com': 'ActiveTrail',
    'smoove.io': 'Smoove', 'pulseem.com': 'Pulseem', 'pulseem.co.il': 'Pulseem',
    'inforu.co.il': 'InforU'
  };

  const OPEN_PATH = /\/(wf\/open|track\/open|trk\/open|e\/o|o\/open|email[-_]?open|open\.(php|aspx?|gif|png)|track(ing)?[-_]?pixel|pixel\.(gif|png|php)|beacon\.(gif|png))(?:[\/?.]|$)/i;
  const SPACER = /\/(spacer|blank|transparent|clear|shim)[^\/]*\.(gif|png)$/i;
  const MAX = 3;

  GM_addStyle(`
    .tmk-dot{display:inline-block;width:5px;height:5px;border-radius:50%;background:#1e8e3e;
      margin-inline-end:5px;vertical-align:middle}
    .tmk-dot.tmk-head{margin:0 8px;align-self:center;flex:none}
  `);

  function parse(u) { try { return new URL(u); } catch (e) { return null; } }

  function lookup(host, map) {
    for (const d in map) if (host === d || host.endsWith('.' + d)) return map[d];
    return null;
  }

  // Gmail מעביר תמונות דרך שרת של גוגל ושומר את הכתובת המקורית אחרי #
  function originalUrl(img) {
    const src = img.getAttribute('src') || '';
    const m = src.match(/^https?:\/\/[^\/]*googleusercontent\.com\/[^#]*#(https?:.+)$/i);
    if (!m) return src;
    if (parse(m[1])) return m[1];
    return src;
  }

  function size(img, side) {
    const fromStyle = parseFloat(img.style[side]);
    return isNaN(fromStyle) ? parseFloat(img.getAttribute(side)) : fromStyle;
  }

  function isTiny(img) {
    const w = size(img, 'width'), h = size(img, 'height');
    if (w > MAX || h > MAX) return false;          // כולל קווי הפרדה ומרווחים
    if (w <= MAX && h <= MAX) return true;
    return img.complete && img.naturalWidth > 0 &&
      img.naturalWidth <= MAX && img.naturalHeight <= MAX;
  }

  function checkImage(img) {
    const raw = originalUrl(img);
    const url = parse(raw);
    if (!url || !/^https?:$/.test(url.protocol)) return null;
    const host = url.hostname.toLowerCase();
    const tracker = lookup(host, TRACKERS);
    if (tracker) return { sure: true, host, name: tracker };
    const mailer = lookup(host, MAILERS);
    if (OPEN_PATH.test(url.pathname)) return { sure: true, host, name: mailer };
    if (!isTiny(img)) return null;
    if (mailer) return { sure: true, host, name: mailer };
    if (SPACER.test(url.pathname) && !url.search) return null;
    if (/\.googleusercontent\.com$/.test(host)) return { sure: false, host: 'מקור לא ידוע', name: null };
    return { sure: false, host, name: null };
  }

  function label(x) { return x.name ? x.name + ' (' + x.host + ')' : x.host; }
  function unique(list) { return [...new Set(list.map(label))]; }

  function analyze(body) {
    const pixels = [...body.querySelectorAll('img')].map(checkImage).filter(Boolean);
    return {
      sure: unique(pixels.filter(p => p.sure)),
      maybe: unique(pixels.filter(p => !p.sure))
    };
  }

  // ---------- נקודה ירוקה ברשימת המיילים ----------
  // תוכן המייל נקרא מתצוגת ההדפסה של Gmail: לא מסמן כנקרא, והתמונות לא נטענות
  const STORE = 'tmk-results-v1', KEEP = 3000, PARALLEL = 2;
  let results = {};
  try { results = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { /* מתחילים ריק */ }
  const queue = new Map(), failures = {};
  let running = 0, pausedUntil = 0;

  const identity = x => x;
  let policy = { createHTML: identity };
  try { if (window.trustedTypes) policy = trustedTypes.createPolicy('tmk-parse', { createHTML: identity }); }
  catch (e) { /* ממשיכים בלי */ }

  function save() {
    const keys = Object.keys(results);
    if (keys.length > KEEP) {
      const kept = {};
      keys.slice(-KEEP / 2).forEach(k => { kept[k] = results[k]; });
      results = kept;
    }
    try { localStorage.setItem(STORE, JSON.stringify(results)); } catch (e) { /* לא חובה */ }
  }

  async function check(thread) {
    const ik = unsafeWindow.GM_ID_KEY;
    const base = (location.pathname.match(/^\/mail\/u\/\d+\//) || ['/mail/u/0/'])[0];
    if (!ik) throw new Error('חסר מזהה Gmail');
    const res = await fetch(base + '?ui=2&ik=' + encodeURIComponent(ik) +
      '&view=pt&search=all&permthid=' + encodeURIComponent(thread), { credentials: 'same-origin' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const doc = new DOMParser().parseFromString(policy.createHTML(await res.text()), 'text/html');
    if (!doc.querySelector('table.message')) throw new Error('תשובה לא צפויה');
    return describe(analyze(doc.body));
  }

  function describe(r) {
    return r.sure.length ? 'מעקב: ' + r.sure.join(', ')
      : r.maybe.length ? 'חשד למעקב: ' + r.maybe.join(', ') : '';
  }

  function pump() {
    const wait = pausedUntil - Date.now();
    if (wait > 0) { setTimeout(pump, wait + 50); return; }
    while (running < PARALLEL && queue.size) {
      const [id, thread] = queue.entries().next().value;
      queue.delete(id);
      running++;
      check(thread).then(text => { results[id] = text; save(); schedule(); }, e => {
        failures[id] = (failures[id] || 0) + 1;
        pausedUntil = Date.now() + 15000;      // לא להעמיס על Gmail אחרי תקלה
        console.warn('[זיהוי מעקב]', e.message);
        setTimeout(schedule, 15100);
      }).finally(() => { running--; setTimeout(pump, 200); });
    }
  }

  function scanList() {
    queue.clear();                             // רק מה שמוצג עכשיו
    document.querySelectorAll('tr.zA').forEach(row => {
      if (!row.offsetParent) return;
      const info = row.querySelector('[data-thread-id][data-legacy-last-message-id]');
      const cell = row.querySelector('td.xW');
      if (!info || !cell) return;
      const id = info.getAttribute('data-legacy-last-message-id');
      const thread = info.getAttribute('data-thread-id').replace('#', '');
      const text = results[id];
      let dot = cell.querySelector('.tmk-dot');
      if (!text) { if (dot) dot.remove(); }
      else if (!dot || dot.title !== text) {
        if (!dot) {
          dot = document.createElement('span');
          dot.className = 'tmk-dot';
          cell.insertBefore(dot, cell.firstChild);
        }
        dot.title = text;
      }
      if (text === undefined && id && !(failures[id] >= 3)) queue.set(id, thread);
    });
    if (queue.size) pump();
  }

  // נקודה בכותרת של מייל פתוח, מיד אחרי הכוכב
  function scanOpen() {
    document.querySelectorAll('div.adn').forEach(msg => {
      const body = msg.querySelector('.a3s');
      const star = msg.querySelector('td.gH .gK .zd');
      if (!body || !star) return;
      const id = msg.getAttribute('data-legacy-message-id');
      const text = describe(analyze(body)) || results[id] || '';
      const head = star.closest('.gK');
      let dot = head.querySelector('.tmk-dot');
      if (!text) { if (dot) dot.remove(); return; }
      if (!dot) {
        let item = star;
        while (item.parentNode !== head) item = item.parentNode;
        dot = document.createElement('span');
        dot.className = 'tmk-dot tmk-head';
        item.after(dot);
      }
      if (dot.title !== text) dot.title = text;
    });
  }

  let timer = null;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; scanList(); scanOpen(); }, 400);
  }

  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  // פיקסל בלי גודל מוצהר מתגלה רק אחרי שהתמונה נטענה
  document.addEventListener('load', e => {
    if (e.target.tagName === 'IMG' && e.target.closest('.a3s')) schedule();
  }, true);
  schedule();
})();
