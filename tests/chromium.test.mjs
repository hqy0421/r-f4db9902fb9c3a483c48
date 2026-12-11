import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startServer } from '../server/http.mjs';
import { launch } from './cdp.mjs';

test('run a sample, load distinct optional chunks, traverse a local entry and review its saved proof', { timeout: 35000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    browser = await launch();
    const session = await browser.context();
    const page = await session.page();
    await page.go(server.origin);
    await page.ready();
    assert.equal(await page.text('h1'), '排版往返实验台');
    assert.deepEqual(await page.js('performance.getEntriesByType("resource").filter(e=>e.name.includes("/chunks/")).map(e=>e.name)'), []);
    await page.click('#begin-run');
    await page.click('#toggle-ruler');
    await page.wait('document.querySelector(".ruler")?.dataset.measuredWidth', 'calibrated ruler');
    await page.click('#load-plate');
    await page.wait('document.querySelector("#plate-holder img")?.naturalWidth === 920', 'decoded plate');
    await page.wait('performance.getEntriesByType("resource").filter(e=>e.name.includes("/chunks/")).length === 2');
    await page.click('[data-jump="sounding"]');
    await page.click('#mark-place');
    await page.click('[data-jump="register"]');
    await page.click('#return-place');
    await page.wait('document.querySelector("#frame-status").textContent.includes("100%")', 'settled selected sentence');
    await page.click('#capture-frame');
    assert.match(await page.text('#desk-message'), /已保存取样/);
    await page.click('#finish-run');

    const original = await page.js('JSON.parse(localStorage.getItem("tlp:records")).at(-1)');
    assert.equal(original.proof.sentence, 'drift');
    assert.equal(original.proof.plate.plate, 'fog');

    await page.click('a[href="/archive"]');
    await page.wait('location.pathname === "/archive" && document.querySelector("#return-reader")', 'local detour');
    await page.click('#return-reader');
    await page.ready();
    await page.wait('document.querySelector("#return-banner").textContent.includes("资料室")', 'native pageshow captured return');
    const events = await page.js('Array.from(document.querySelectorAll("#timeline-list details pre"), pre => JSON.parse(pre.textContent))');
    assert.ok(events.some(event => event.kind === 'pageshow' && event.trusted && typeof event.detail.persisted === 'boolean'));

    const other = await session.page();
    await other.go(server.origin + '/review?record=' + original.id);
    await other.wait('document.querySelector("#review-output")?.dataset.recordId');
    assert.equal(await other.text('#review-verdict'), '可交接');
    assert.match(browser.version.product, /(Chrome|Edge)\//);
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});

test('returning to a bookmark in a narrower revision lands on the corresponding sentence and flags it, and the paper keeps the original quote', { timeout: 35000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    browser = await launch();
    const session = await browser.context();
    const page = await session.page();
    await page.go(server.origin);
    await page.ready();

    // Mark the third/fourth-cell sentence in the initial edition, wide measure.
    await page.click('[data-jump="sounding"]');
    await page.click('[data-sentence="mark"]');
    await page.click('#mark-place');
    const recorded = await page.js('JSON.parse(sessionStorage.getItem("tlp:bookmark"))');
    assert.equal(recorded.edition, 'morning');
    assert.equal(recorded.sentence, 'mark');

    // Switch to the narrow revised edition, scroll away, then return to the bookmark.
    await page.value('#edition-option', 'revised');
    await page.value('#measure-option', 'narrow');
    await page.click('[data-jump="transfer"]');
    const away = await page.js('(function(){const v=document.querySelector("#reader-view");const b=document.querySelector("[data-sentence=\\"mark\\"]").getBoundingClientRect();const r=v.getBoundingClientRect();return b.bottom<r.top||b.top>r.bottom;})()');
    assert.equal(away, true, 'the sentence is off-window before returning');
    await page.click('#return-place');
    await page.wait('document.querySelector("#desk-message").textContent.includes("待复核")', 'review notice');
    assert.equal(await page.js('document.querySelector("[data-sentence=\\"mark\\"]").getAttribute("aria-pressed")'), 'true');
    const inWindow = await page.js('(function(){const v=document.querySelector("#reader-view");const b=document.querySelector("[data-sentence=\\"mark\\"]").getBoundingClientRect();const r=v.getBoundingClientRect();return b.top>=r.top+35-1&&b.bottom<=r.bottom+1;})()');
    assert.equal(inWindow, true, 'selected sentence sits inside the reading window');

    // The stored bookmark is not rewritten by the return.
    const after = await page.js('JSON.parse(sessionStorage.getItem("tlp:bookmark"))');
    assert.equal(after.edition, 'morning');
    assert.equal(after.quote, recorded.quote);
    assert.equal(after.position.y, recorded.position.y);

    // Take a sample so the paper proof records this edition alongside the bookmark.
    await page.click('#begin-run');
    await page.wait('document.querySelector("#frame-status").textContent.includes("100%")', 'settled revised sentence');
    await page.click('#capture-frame');
    await page.wait('document.querySelector("#desk-message").textContent.includes("已保存取样")', 'sampled');
    await page.click('#finish-run');
    await page.wait('JSON.parse(localStorage.getItem("tlp:records")).length >= 1', 'sealed record');
    const record = await page.js('JSON.parse(localStorage.getItem("tlp:records")).at(-1)');
    assert.equal(record.proof.edition, 'revised');
    assert.equal(record.proof.bookmark.edition, 'morning');
    assert.equal(record.proof.bookmark.currentEdition, 'revised');
    assert.equal(record.proof.bookmark.state, 'review');
    assert.notEqual(record.proof.bookmark.quote, record.proof.bookmark.currentQuote);
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});

test('switch active Chromium tabs and collect the native hidden and visible states', { timeout: 35000 }, async () => {
  const server = await startServer({ port: 0 });
  let browser;
  try {
    browser = await launch();
    const session = await browser.context();
    const reader = await session.page();
    const other = await session.page();
    await reader.go(server.origin);
    await other.go(server.origin + '/reference');
    await reader.activate();
    await reader.ready();
    await reader.wait('document.visibilityState === "visible"');
    await reader.click('#begin-run');
    await other.activate();
    await reader.wait('document.visibilityState === "hidden"');
    await reader.activate();
    await reader.wait('document.visibilityState === "visible"');
    await reader.wait('document.querySelector("#visibility-count").textContent.includes("离开 1 次 · 回到 1 次")');
    const events = await reader.js('Array.from(document.querySelectorAll("#timeline-list details pre"), el=>JSON.parse(el.textContent))');
    assert.ok(events.some(row => row.kind === 'visibilitychange' && row.state === 'hidden' && row.trusted));
    assert.ok(events.some(row => row.kind === 'visibilitychange' && row.state === 'visible' && row.trusted));
    await session.close();
  } finally {
    await browser?.close();
    await server.close();
  }
});