import test from 'node:test';
import assert from 'node:assert/strict';

import { openControlPage } from '../run-one.mjs';

// Each new page takes the next outcome: an error message, or null for success.
function fakeBrowser(outcomes) {
  const pages = [];
  return {
    pages,
    newPage: async () => {
      const outcome = outcomes[pages.length];
      const page = {
        closed: false,
        goto: async () => { if (outcome) throw new Error(outcome); },
        close: async () => { page.closed = true; },
      };
      pages.push(page);
      return page;
    },
  };
}
const STARTUP_ERROR = 'page.goto: net::ERR_CERT_VERIFIER_CHANGED at https://127.0.0.1:8443/';

test('retries a Chromium startup error in a fresh page', async () => {
  const browser = fakeBrowser([STARTUP_ERROR, null]);
  assert.equal(await openControlPage(browser), browser.pages[1]);
  assert.equal(browser.pages[0].closed, true);
});

test('gives up after three network errors', async () => {
  const browser = fakeBrowser([STARTUP_ERROR, STARTUP_ERROR, STARTUP_ERROR, null]);
  await assert.rejects(openControlPage(browser), /ERR_CERT_VERIFIER_CHANGED/);
  assert.equal(browser.pages.length, 3);
});

test('does not retry other errors', async () => {
  const browser = fakeBrowser(['Target closed', null]);
  await assert.rejects(openControlPage(browser), /Target closed/);
  assert.equal(browser.pages.length, 1);
});

test('does not start another attempt after a stop', async () => {
  const controller = new AbortController();
  const browser = fakeBrowser([STARTUP_ERROR, null]);
  const { newPage } = browser;
  browser.newPage = async () => {
    const page = await newPage();
    const { goto } = page;
    page.goto = async () => { controller.abort(); return goto(); };
    return page;
  };
  await assert.rejects(openControlPage(browser, controller.signal), { name: 'AbortError' });
  assert.equal(browser.pages.length, 1);
  assert.equal(browser.pages[0].closed, true);
});

test('does not open a page when already stopped', async () => {
  const browser = fakeBrowser([null]);
  await assert.rejects(openControlPage(browser, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(browser.pages.length, 0);
});
