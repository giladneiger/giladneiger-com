#!/usr/bin/env node
/*
 * Adds one AI in the Loop issue to the site. No dependencies, Node 20+.
 *
 *   node tools/add-newsletter-issue.cjs issue.json
 *
 * issue.json:
 * {
 *   "number": 38,                     // must be exactly one more than the newest issue on the site
 *   "date": "2026-12-17",             // the date in the email's subject line
 *   "title": "English title",         // the email's preview text, no full stop on a single sentence
 *   "titleHe": "Hebrew headline",     // the headline inside the issue
 *   "imageAlt": "What the main picture shows",
 *   "html": "path/to/rendered.html"   // HubSpot's rendered HTML of the email, not a copy from an inbox
 * }
 *
 * Writes dist/newsletters/issue-N.html and updates newsletter-issues.js, index.html and newsletters.html.
 * It stops without writing anything if personal, tracking or preview data is left in the page.
 */
const fs = require('fs');
const path = require('path');

const dist = path.join(__dirname, '..', 'dist');
const read = f => fs.readFileSync(path.join(dist, f), 'utf8');
const fail = m => { console.error('Stopped: ' + m); process.exit(1); };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Pictures that appear in every issue and already live in the repository.
const SHARED = {
  'develeap%20logo%20w%20x3.png': 'assets/8953b597d8900d41.webp',
  'Gilad2.png': 'assets/c17ace29b9e1fc72.webp',
  '1781190109051%201%201.png': 'assets/97447fc5bb8af52a.webp',
};

function replaceOnce(text, pattern, replacement, what) {
  const all = text.match(new RegExp(pattern.source, pattern.flags.replace('g', '') + 'g')) || [];
  if (all.length !== 1) fail(`expected one "${what}", found ${all.length}`);
  return text.replace(pattern, () => replacement);
}

function cleanUrl(raw) {
  const url = raw.replace(/&amp;/g, '&');
  if (!/^https?:/.test(url)) return raw;
  const [beforeHash, hash] = url.split('#');
  const [base, query] = beforeHash.split('?');
  const kept = (query || '').split('&').filter(p => p && !/^(utm_|_hs|hs|lipi=|mc_|fbclid|gclid)/i.test(p));
  return (base + (kept.length ? '?' + kept.join('&') : '') + (hash ? '#' + hash : '')).replace(/&/g, '&amp;');
}

function readingCopy(html, issue) {
  const reference = read('newsletters/issue-31.html');
  const extras = reference.match(/<style>@media print \{h1[\s\S]*?<\/style>/)[0]
    + reference.match(/<style>@media print\{\.archive-reading-nav[\s\S]*?<\/style>/)[0]
    + reference.match(/<style id="loop-reader-theme">[\s\S]*?<\/style>/)[0]
    + '<link rel="icon" href="../favicon.ico" sizes="any"><link rel="icon" type="image/svg+xml" href="../favicon.svg"><link rel="apple-touch-icon" href="../apple-touch-icon.png">';
  const nav = '<nav class="archive-reading-nav" style="max-width:600px;margin:16px auto;padding:14px;box-sizing:border-box;background:#faf8ee;display:flex;justify-content:space-between;font:14px Arial,sans-serif"><a style="color:#222" href="../newsletters.html">← All editions</a></nav>';
  let image = '';
  let s = html
    .replace(/^\s*<!DOCTYPE[^>]*>/i, '<!doctype html>\n')
    .replace(/<html([^>]*) lang="[^"]*"/i, '<html$1 lang="he"')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<meta http-equiv="(Content-Type|X-UA-Compatible)"[^>]*>/gi, '')
    .replace(/<meta property="og:url"[^>]*>/gi, '')
    .replace(/<p[^>]*>\s*<span[^>]*>\s*(<a[^>]*>)?\s*View in browser[\s\S]*?<\/p>/i, '')
    .replace(/<p>\s*<a href="[^"]*" data-unsubscribe="true"[\s\S]*?<\/p>/gi, '')
    .replace(/ data-(hs|unsubscribe)[\w-]*="[^"]*"/g, '')
    .replace(/ href="([^"]*)"/g, (m, u) => ` href="${cleanUrl(u)}"`)
    .replace(/<img[^>]*>/g, tag => {
      const src = (tag.match(/ src="([^"]*)"/) || [])[1] || '';
      const file = src.split('?')[0].split('/').pop();
      if (SHARED[file]) return tag.replace(/ src="[^"]*"/, ` src="${SHARED[file]}"`);
      if (!image && /[?&]width=1200\b/.test(src)) {
        image = src.replace(/&amp;/g, '&');
        return / alt="/.test(tag) ? tag.replace(/ alt="[^"]*"/, () => ` alt="${esc(issue.imageAlt)}"`) : tag;
      }
      return tag;
    });
  s = replaceOnce(s, /<head>/i, '<head><meta charset="utf-8">', '<head>');
  s = replaceOnce(s, /<\/head>/i, extras + '</head>', '</head>');
  const body = (s.match(/<body[^>]*>/i) || fail('no <body>'))[0];
  s = s.replace(body, () => body + nav);
  if (!image) fail('main picture (width=1200) not found');

  const left = [/\{\{/, /hs_preview/i, /_hsenc|_hsmi|hsCta|hs-link-id/i, /unsubscribe/i, /View in browser/i, /<script/i, /lipi=/, /utm_/,
    /\/e3t\/|\/e2t\/|\/events\/public/i, /[\w.+-]+@(?!\dx\.(?:png|jpe?g|webp|gif)\b)[\w-]+\.[a-z]{2,}/i].filter(p => p.test(s));
  if (left.length) fail('left in the page: ' + left.join(' '));
  return { page: s, image };
}

const input = process.argv[2] || fail('give the path of issue.json');
const issue = JSON.parse(fs.readFileSync(input, 'utf8'));
for (const k of ['number', 'date', 'title', 'titleHe', 'imageAlt', 'html']) if (!issue[k]) fail('missing ' + k);
if (!/^\d{4}-\d\d-\d\d$/.test(issue.date)) fail('date must be YYYY-MM-DD');

const data = read('newsletter-issues.js');
const issues = JSON.parse(data.slice(data.indexOf('=') + 1).trim().replace(/;$/, ''));
if (issue.number !== issues[0].number + 1) fail(`the newest issue on the site is ${issues[0].number}, so the next one is ${issues[0].number + 1}`);
if (issue.date <= issues[0].date) fail('the date is not after the newest issue on the site');

const { page, image } = readingCopy(fs.readFileSync(path.resolve(path.dirname(input), issue.html), 'utf8'), issue);
issues.unshift({ number: issue.number, date: issue.date, title: issue.title, url: `newsletters/issue-${issue.number}.html`, language: 'he' });

const parts = d => d.split('-').map(Number);
const short = d => { const [y, m, day] = parts(d); return `${String(day).padStart(2, '0')} ${MONTHS[m - 1].slice(0, 3).toUpperCase()} ${y}`; };
const long = d => { const [y, m, day] = parts(d); return `${day} ${MONTHS[m - 1]} ${y}`; };
const sentence = t => esc(/[.?!]$/.test(t) ? t : t + '.');
const [firstY, firstM] = parts(issues[issues.length - 1].date), [lastY, lastM] = parts(issue.date);
const span = `${MONTHS[firstM - 1]}${firstY === lastY ? '' : ' ' + firstY}–${MONTHS[lastM - 1]} ${lastY}`;
const attrs = i => /^https?:/.test(i.url) ? `href="${esc(i.url)}" target="_blank" rel="noopener"` : `href="${esc(i.url)}"`;
const past = (i, cls = '') => `<a ${cls}${attrs(i)}><span>${i.number} / ${short(i.date)}</span><h4>${sentence(i.title)}</h4><span class="loop-read">Read edition ${i.number} ↗</span></a>`;

let home = read('index.html');
home = replaceOnce(home, /<a class="loop-latest"[\s\S]*?<\/a>/, `<a class="loop-latest" href="newsletters/issue-${issue.number}.html"><div class="loop-latest-top"><span>THE LATEST · ${short(issue.date)}</span><span>${issue.number} ↗</span></div><div class="loop-art"><img src="${esc(image)}" alt="${esc(issue.imageAlt)}" width="600" height="600" loading="lazy"></div><div class="loop-latest-copy"><h3>${sentence(issue.title)}</h3><span>Read the latest edition ↗</span></div></a>`, 'latest issue card');
home = replaceOnce(home, /Explore all \d+ editions/, `Explore all ${issues.length} editions`, 'edition count');
home = replaceOnce(home, /<div class="loop-past-grid">[\s\S]*?<\/div>/, `<div class="loop-past-grid">${past(issues[1])}${past(issues[2])}${past(issues[3], 'class="loop-download" ')}</div>`, 'past issues');

let archive = read('newsletters.html');
archive = replaceOnce(archive, /\d+ editions · [^·<]+ · Written in Hebrew/, `${issues.length} editions · ${span} · Written in Hebrew`, 'archive summary');
archive = replaceOnce(archive, /<article class="latest-issue">[\s\S]*?<\/article>/, `<article class="latest-issue"><div class="latest-art"><img src="${esc(image)}" alt="${esc(issue.imageAlt)}"></div><div class="latest-copy"><p class="issue-meta">Latest edition · No. ${issue.number} · <time datetime="${issue.date}">${long(issue.date)}</time></p><h2>${sentence(issue.title)}</h2><p lang="he" dir="rtl" class="hebrew-title">${esc(issue.titleHe)}</p><div class="issue-actions"><a class="button" href="newsletters/issue-${issue.number}.html">Read the issue ↗</a></div></div></article>`, 'latest issue');

const write = (f, t) => fs.writeFileSync(path.join(dist, f), t);
write(`newsletters/issue-${issue.number}.html`, page);
write('newsletter-issues.js', 'window.NEWSLETTER_ISSUES = ' + JSON.stringify(issues, null, 2) + ';\n');
write('index.html', home);
write('newsletters.html', archive);
console.log(`Added issue ${issue.number}, ${long(issue.date)}: ${issue.title}. The site now has ${issues.length} editions.`);
