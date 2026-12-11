import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settings, findSentence, defaultSentence } from '../edition/catalog.mjs';
import { Notes } from '../edition/notes.mjs';
import { collectCosts, classifyBuild } from '../experiments/resources.mjs';
import { checkDelivery, checkCapture, checkRead } from '../experiments/budgets.mjs';
import { compareRecords } from '../evidence/compare.mjs';
import { assessRecord, createRecord, parseRecord } from '../evidence/bundle.mjs';
import { proofHtml } from '../evidence/paper.mjs';
import { ReaderStore } from '../recovery/storage.mjs';
import { Bookmarks } from '../recovery/bookmarks.mjs';
import { makePlate, plateType } from '../server/specimens.mjs';

test('catalog changes the sentence instance without changing its reading identifier', () => {
  assert.deepEqual(settings({ edition: 'absent', measure: 'narrow' }), {
    edition: 'morning', measure: 'narrow', profile: 'quick',
  });
  const original = findSentence('morning', 'mark');
  const revision = findSentence('revised', 'mark');
  assert.equal(original.section, 'sounding');
  assert.equal(defaultSentence('revised', original.section).id, 'drift');
  assert.notEqual(original.text, revision.text);
});

test('annotation insertion and resolution preserve its source quotation', () => {
  let saved;
  const book = new Notes(null, notes => { saved = structuredClone(notes); });
  const result = book.add({
    edition: 'revised', sentence: 'mark', kind: 'line', text: ' 调全宽 ', time: 1000,
  });
  assert.equal(saved[0].text, '调全宽');
  assert.equal(result.item.quoted, findSentence('revised', 'mark').text);
  assert.equal(book.forEdition('morning').length, 0);
  assert.equal(book.resolve(result.item.id, true), true);
  assert.equal(saved[0].resolved, true);
  assert.equal(book.add({ edition: 'revised', sentence: 'mark', kind: 'line', text: ' ' }).error, '请填写一条不超过 240 字的批注。');
});

test('separates transfer of the optional module from image transfer and checks delivery limits', () => {
  const rows = [
    { path: '/chunks/plate.mjs', asset: 'module', end: 101, transfer: 500, ms: 40 },
    { path: '/plates/fog.svg', asset: 'plate', end: 1701, transfer: 700, ms: 1600 },
    { path: '/plates/tide.svg', asset: 'plate', end: 30, transfer: 800, ms: 10 },
  ];
  const cost = collectCosts(rows, 100);
  assert.deepEqual([cost.entries.length, cost.moduleBytes, cost.plateBytes], [2, 500, 700]);
  assert.equal(checkDelivery(cost).pass, false);
  assert.deepEqual(classifyBuild({
    'chunks/plate.mjs': { loading: 'on demand', bytes: 480, gzip: 195 },
    'chunks/ruler.mjs': { loading: 'on demand', bytes: 300, gzip: 140 },
  }, rows).map(item => item.requested), [true, false]);
});

function sampleRecord() {
  const run = {
    id: 'local-proof', name: '核样甲', startedAt: 3000, endedAt: 4000,
    condition: { edition: 'morning', measure: 'wide', profile: 'quick', viewport: [650, 500] },
    events: [{ kind: 'pageshow' }],
    capture: { area: 1, frames: 2, edition: 'morning', sentence: 'mark', section: 'sounding',
      text: '刻度 < 80', viewport: [650, 500], measure: 'wide', geometry: [0, 90, 500, 55], notes: [] },
  };
  return createRecord({ run, cost: collectCosts([], 0), options: { edition: 'morning' }, now: 4000 });
}

test('paper files preserve quotation text and review requires a usable sample', () => {
  const record = sampleRecord();
  assert.equal(assessRecord(record).pass, true);
  assert.match(proofHtml(record), /刻度 &lt; 80/);
  assert.equal(parseRecord(JSON.stringify(record)).record.id, 'local-proof');
  assert.equal(assessRecord({ ...record, proof: null }).pass, false);
  assert.equal(checkCapture({ area: 0.42, frames: 5 }).pass, false);
  assert.equal(checkRead({ startedAt: 0, events: [] }, 699).pass, false);
});

test('paper proof separates the original bookmark from the sampled edition and marks a mismatch for review', () => {
  const original = findSentence('morning', 'mark');
  const sampled = findSentence('revised', 'mark');
  const record = sampleRecord();
  record.proof.edition = 'revised';
  record.proof.bookmark = {
    sentence: 'mark', edition: 'morning', measure: 'wide', quote: original.text,
    position: { x: 0, y: 2400 },
    currentEdition: 'revised', currentMeasure: 'narrow', currentQuote: sampled.text,
    state: 'review',
  };
  record.proof.notes = [{
    edition: 'morning', sentence: 'mark', quoted: original.text, text: '初校批注',
  }];
  const html = proofHtml(record);
  assert.match(html, /原书签登记/);
  assert.match(html, /本次取样版次/);
  assert.match(html, new RegExp(escapeHtml(original.text)));
  assert.match(html, new RegExp(escapeHtml(sampled.text)));
  assert.match(html, /待复核/);
  // The old note stays with its registered edition and quote.
  assert.match(html, /晨刊初校 · /);
});

function escapeHtml(text) {
  return text.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
}

test('closed sample comparison associates conditions and geometry from each record', () => {
  const left = sampleRecord();
  const right = structuredClone(left);
  right.id = 'second';
  right.condition.measure = 'narrow';
  right.proof.geometry[1] = 115;
  right.time[1] += 100;
  const result = compareRecords(left, right);
  assert.deepEqual(result.different, ['版宽']);
  assert.equal(result.delta, 100);
  assert.equal(result.drift.offset, 25);
});

test('record retention and dedicated reader settings occupy distinct stores', () => {
  const make = () => {
    const contents = new Map();
    return { getItem: key => contents.get(key) ?? null, setItem: (key, val) => contents.set(key, val) };
  };
  const local = make();
  const one = new ReaderStore(make(), local);
  const two = new ReaderStore(make(), local);
  one.saveSession('settings', { edition: 'revised' });
  assert.equal(two.readSession('settings'), null);
  assert.equal(one.commit(sampleRecord()), true);
  assert.equal(two.latest().id, 'local-proof');
});

function bookmarkStore(mark) {
  const contents = new Map();
  if (mark) contents.set('tlp:bookmark', JSON.stringify(mark));
  return new ReaderStore(
    { getItem: key => contents.get(key) ?? null, setItem: (key, val) => contents.set(key, val) },
    { getItem: () => null, setItem: () => {} },
  );
}

test('a mark filed under the initial edition resolves to the revised wording without overwriting it', () => {
  const original = findSentence('morning', 'mark');
  const store = bookmarkStore({
    edition: 'morning', measure: 'wide', sentence: 'mark',
    quote: original.text, section: 'sounding', name: '测深',
    position: { x: 0, y: 2400, offset: 12, window: [650, 500] },
  });
  const book = new Bookmarks(store);
  const resolved = book.resolve({ edition: 'revised', measure: 'narrow' });
  assert.equal(resolved.state, 'review');
  assert.equal(resolved.needsReview, true);
  assert.equal(resolved.quote, original.text);
  assert.equal(resolved.currentQuote, findSentence('revised', 'mark').text);
  assert.equal(resolved.currentEdition, 'revised');
  assert.equal(resolved.present, true);
  assert.equal(book.forPaper({ edition: 'revised', measure: 'narrow' }, 'mark').state, 'review');
  // The recorded bookmark is left untouched.
  assert.equal(store.readSession('bookmark').edition, 'morning');
  assert.equal(store.readSession('bookmark').position.y, 2400);
});

test('a mark whose sentence no longer exists in this edition reports a review, not a match', () => {
  const book = new Bookmarks(bookmarkStore({
    edition: 'evening', measure: 'wide', sentence: 'absent', quote: '废弃的句子',
    section: 'sounding', name: '测深', position: { x: 0, y: 10, offset: 0, window: [650, 500] },
  }));
  const resolved = book.resolve({ edition: 'morning', measure: 'wide' });
  assert.equal(resolved.state, 'missing');
  assert.equal(resolved.needsReview, true);
  assert.equal(resolved.present, false);
});

test('notes registered under an earlier edition stay attributed to that edition and quote', () => {
  let ignored;
  const book = new Notes(null, notes => { ignored = notes; });
  const morning = book.add({ edition: 'morning', sentence: 'mark', kind: 'line', text: '初校记', time: 1 }).item;
  const revised = book.add({ edition: 'revised', sentence: 'mark', kind: 'plate', text: '复校记', time: 2 }).item;
  const shared = book.forSentence('mark');
  assert.deepEqual(shared.map(note => note.edition), ['morning', 'revised']);
  assert.equal(shared[0].quoted, morning.quoted);
  assert.equal(shared[1].quoted, revised.quoted);
  assert.notEqual(morning.quoted, revised.quoted);
});

test('plate endpoints select only the three local test specimens', () => {
  assert.equal(plateType('/plates/dusk.svg'), 'dusk');
  assert.equal(plateType('/plates/future.svg'), null);
  assert.match(makePlate('dusk'), /viewBox="0 0 920 420"/);
  assert.notEqual(makePlate('dusk'), makePlate('tide'));
});

