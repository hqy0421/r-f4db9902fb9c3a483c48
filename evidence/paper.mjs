import { readEdition } from '../edition/catalog.mjs';

function escape(value) {
  return String(value ?? '').replace(/[<>&"']/g, c => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function formatList(items, render) {
  return items.length ? '<ul>' + items.map(item => '<li>' + render(item) + '</li>').join('') + '</ul>' : '<p>无登记项目</p>';
}

function picture(plate) {
  if (!plate?.image || !/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+$/.test(plate.image)) {
    return '<p>此取样无图版。</p>';
  }
  return '<figure><img src="' + escape(plate.image) + '" alt="' + escape(plate.plate) + '">'
    + '<figcaption>' + escape(plate.plate) + ' · ' + escape(plate.dimensions.join(' × ')) + '</figcaption></figure>';
}

function editionLabel(key) {
  return readEdition(key).label;
}

function bookmarkBlock(mark) {
  if (!mark) return '<p>未附位置记号。</p>';
  const state = mark.state === 'matched'
    ? '本版对应句与原书签一致'
    : mark.state === 'missing'
      ? '本版找不到该句，待复核'
      : '本版对应句与原书签不同，待复核';
  return [
    '<h3>原书签登记</h3>',
    '<p>版次 ' + escape(editionLabel(mark.edition)) + ' · 版宽 ' + escape(mark.measure) + '</p>',
    '<p>引用句：' + escape(mark.quote) + '</p>',
    '<h3>本次取样版次</h3>',
    '<p>版次 ' + escape(editionLabel(mark.currentEdition)) + ' · 版宽 ' + escape(mark.currentMeasure) + '</p>',
    '<p>引用句：' + (mark.currentQuote ? escape(mark.currentQuote) : '本版无对应句') + '</p>',
    '<p>核对：' + escape(state) + '</p>',
  ].join('');
}

function proofContents(proof) {
  if (!proof) return '<p>没有可打印的画面样本。</p>';
  const edition = readEdition(proof.edition);
  const target = edition.sections.find(section => section.key === proof.section);
  const notes = Array.isArray(proof.notes) ? proof.notes : [];
  const mark = proof.bookmark;
  return [
    '<section><h2>取样正文</h2><p>' + escape(target?.title) + ' · ' + escape(edition.label) + '</p>',
    '<blockquote>' + escape(proof.text) + '</blockquote>',
    '<p>样张宽度 ' + escape(proof.viewport[0]) + ' CSS px · ' + escape(proof.measure) + '</p></section>',
    '<section><h2>位置与批注</h2>',
    bookmarkBlock(mark),
    formatList(notes, note => escape(note.text)
      + ' <small>（' + escape(editionLabel(note.edition)) + ' · ' + escape(note.quoted) + '）</small>'),
    '</section><section><h2>图版</h2>' + picture(proof.plate) + '</section>',
  ].join('');
}

export function proofHtml(record) {
  return [
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>纸面核样 · ' + escape(record.title) + '</title>',
    '<style>body{max-width:730px;margin:40px auto;padding:18px;color:#283b33;font:16px/1.6 Georgia,serif}h1{font-size:34px}',
    'section{border-top:1px solid #afbdad;margin:20px 0;padding:10px 0}img{display:block;max-width:100%;height:auto}',
    'blockquote{background:#edf2e9;padding:18px;margin:12px 0}small{color:#515e56}@media print{section{break-inside:avoid}}</style>',
    '<body><h1>纸面核样</h1><p>' + escape(record.title) + ' · ' + escape(record.imprint) + '</p>',
    proofContents(record.proof),
    '<footer>交接编号 ' + escape(record.id) + '</footer></body></html>',
  ].join('\n');
}

export function download(name, mime, body) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadPaper(record) {
  return download('proof-' + record.id.slice(0, 8) + '.html', 'text/html;charset=utf-8', proofHtml(record));
}

export function downloadBundle(record) {
  return download('journey-' + record.id.slice(0, 8) + '.json', 'application/json;charset=utf-8', JSON.stringify(record, null, 2));
}
