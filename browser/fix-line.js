// Drives the real page in Chrome: npm run test:browser
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

// Blank lines, spaces and lowercase are deliberate: they must survive a fix.
const PASTED = [
  'L17110MH1973PLC019786',     // 1
  '',                          // 2
  '   L17110MH1973PLCO19786',  // 3  one typo: letter O
  'aaa1234  ',                 // 4
  '    ',                      // 5
  '  U7290OMH2015PTC2O0001',   // 6  two typos: letter O twice
  '',                          // 7
  '\tACE-6633',                // 8
  ' L17110MH1973PLC01978  ',   // 9  registration number is a digit short
  'U72900CG2019PTC010035',     // 10
  '',                          // 11
  ' l17110mh1973plc019786',    // 12
  '  U7290MH201PTC200001 ',    // 13 industry code and year both a digit short
  '  U72900MH205PTC200001 ',   // 14 year is a digit short: 2015 without the 1
];

let server;
let browser;
let url;

before(async () => {
  server = createServer(async (req, res) => {
    const path = req.url === '/' ? '/index.html' : new URL(req.url, 'http://localhost').pathname;
    try {
      const body = await readFile(new URL(`..${path}`, import.meta.url));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function openChecked(viewport, pasted = PASTED) {
  const page = await browser.newPage({ viewport });
  // The test shouldn't depend on Google Fonts being reachable.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.goto(url);
  await page.fill('#list', pasted.join('\n'));
  await page.click('#check');
  return page;
}

const lines = async (page) => (await page.inputValue('#list')).split('\n');
const fixButton = (page, line) => page.getByRole('button', { name: `Fix line ${line}`, exact: true });
const jumpButton = (page, line) => page.locator('#todo').getByRole('button', { name: `Line ${line}`, exact: true });

/** What is selected, and where: line and column both start at 1. */
const selection = (page) =>
  page.$eval('#list', (list) => {
    const before = list.value.slice(0, list.selectionStart).split('\n');
    return {
      line: before.length,
      column: before.at(-1).length + 1,
      text: list.value.slice(list.selectionStart, list.selectionEnd),
      focused: document.activeElement === list,
    };
  });

for (const [name, viewport] of [
  ['laptop', { width: 1366, height: 768 }],
  ['phone', { width: 390, height: 844 }],
]) {
  describe(`Starting a new list, ${name} width`, () => {
    const NEXT = ['ACE-6633', '', ' U72900MH2015PTC2O0001', 'L02710CT1989PLC010052'];

    test('the empty page explains what to paste', async () => {
      const page = await browser.newPage({ viewport });
      await page.goto(url);
      assert.equal(await page.getAttribute('#list', 'placeholder'), 'Paste your list here');
      assert.match(await page.textContent('#intro'), /CIN.*company.*LLPIN.*LLP/s);
      assert.match(await page.textContent('#list-hint'), /only the ID column/);
      await page.close();
    });

    test('clearing a checked list starts over', async () => {
      const page = await openChecked(viewport);
      await page.getByRole('button', { name: 'Edit list' }).click();
      assert.equal(await page.isVisible('#todo'), true);

      await page.keyboard.press('Control+A');
      await page.keyboard.press('Delete');
      assert.equal(await page.inputValue('#list'), '');
      assert.equal(await page.isVisible('#todo'), false);
      assert.equal(await page.isVisible('#intro'), true);
      assert.equal(await page.textContent('#check'), 'Check list');

      await page.click('#check');
      assert.match(await page.textContent('#list-error'), /Paste at least one CIN or LLPIN/);
      assert.equal(await page.isVisible('#results'), false);

      await page.keyboard.insertText(NEXT.join('\n'));
      assert.equal(await page.textContent('#list-error'), '');
      await page.click('#check');
      assert.equal(await page.textContent('#results-title'), '1 to fix');
      assert.equal(await page.locator('.change').count(), 0);
      assert.deepEqual(await page.locator('.fix .line').allTextContents(), ['Line 3']);
      assert.deepEqual(await lines(page), NEXT);
      await page.close();
    });

    test('pasting over the whole old list also starts over', async () => {
      const page = await openChecked(viewport);
      await page.getByRole('button', { name: 'Edit list' }).click();
      await page.keyboard.press('Control+A');
      // A paste event plus the text, so the test never touches the real clipboard.
      await page.dispatchEvent('#list', 'paste');
      await page.keyboard.insertText(NEXT.join('\n'));
      await page.click('#check');
      assert.equal(await page.textContent('#results-title'), '1 to fix');
      assert.equal(await page.locator('.change').count(), 0);
      await page.close();
    });

    test('results say the details may be out of date, and give the MCA steps once', async () => {
      const page = await openChecked(viewport);
      assert.match(await page.textContent('.scope'), /may be out of date/);
      assert.equal(await page.getByText('MCA Services').count(), 1);
      await page.close();
    });
  });

  describe(`Fix line, ${name} width`, () => {
    test('one typo selects only the wrong character', async () => {
      const page = await openChecked(viewport);
      await fixButton(page, 3).click();
      // Character 16 of the CIN, after 3 leading spaces.
      assert.deepEqual(await selection(page), { line: 3, column: 19, text: 'O', focused: true });
      await page.close();
    });

    test('two typos select the whole line', async () => {
      const page = await openChecked(viewport);
      await fixButton(page, 6).click();
      assert.deepEqual(await selection(page), { line: 6, column: 1, text: PASTED[5], focused: true });
      await page.close();
    });

    test('two short parts select the whole line', async () => {
      const page = await openChecked(viewport);
      await fixButton(page, 13).click();
      assert.deepEqual(await selection(page), { line: 13, column: 1, text: PASTED[12], focused: true });
      await page.close();
    });

    test('a short registration number: typing the digit adds it and changes nothing else', async () => {
      const page = await openChecked(viewport);
      await fixButton(page, 9).click();
      // Nothing selected, cursor after the last digit and before the 2 trailing spaces.
      assert.deepEqual(await selection(page), { line: 9, column: 22, text: '', focused: true });
      assert.match(await page.textContent('#todo-message'), /Check which digit is missing/);

      await page.keyboard.type('6');
      const expected = [...PASTED];
      expected[8] = ' L17110MH1973PLC019786  ';
      assert.deepEqual(await lines(page), expected);

      await page.click('#check');
      assert.equal(await page.textContent('#results-title'), '4 to fix');
      assert.equal(await fixButton(page, 9).count(), 0);
      await page.close();
    });

    test('a digit missing in the middle of the year', async () => {
      const page = await openChecked(viewport);
      await fixButton(page, 14).click();
      // After 205, not at the end of the CIN.
      assert.deepEqual(await selection(page), { line: 14, column: 14, text: '', focused: true });
      assert.match(await page.textContent('#todo-message'), /it could be anywhere in the year/);

      await page.keyboard.press('ArrowLeft');
      await page.keyboard.type('1');
      const expected = [...PASTED];
      expected[13] = '  U72900MH2015PTC200001 ';
      assert.deepEqual(await lines(page), expected);

      await page.click('#check');
      assert.equal(await page.textContent('#results-title'), '4 to fix');
      assert.equal(await fixButton(page, 14).count(), 0);
      assert.deepEqual(await lines(page), expected);
      await page.close();
    });

    test('the cursor goes to the end of whichever part is short', async () => {
      for (const [input, column] of [
        ['  U7290MH2015PTC200001 ', 8], // industry code
        ['\tU72900MH205PTC200001', 13], // year
        [' L17110MH1973PLC01978  ', 22], // registration number
        [' AAA-123 ', 9],
        ['aaa123', 7],
        ['AAA\u2013123', 8], // long dash from Word
        ['\u200B U72900MH205PTC200001\u200B ', 14], // invisible characters around it
      ]) {
        const page = await openChecked(viewport, ['ACE-6633', '', input]);
        await fixButton(page, 3).click();
        assert.deepEqual(await selection(page), { line: 3, column, text: '', focused: true }, input);
        await page.close();
      }
    });

    test('fixing every mistake leaves every other line exactly as pasted', async () => {
      const page = await openChecked(viewport);
      assert.equal(await page.textContent('#results-title'), '5 to fix');

      await fixButton(page, 3).click();
      await page.keyboard.type('0');

      await jumpButton(page, 6).click();
      assert.equal((await selection(page)).text, PASTED[5]);
      await page.keyboard.type('U72900MH2015PTC200001');

      await jumpButton(page, 9).click();
      await page.keyboard.type('6');

      await jumpButton(page, 13).click();
      assert.equal((await selection(page)).text, PASTED[12]);
      await page.keyboard.type('U72900MH2015PTC200001');

      await jumpButton(page, 14).click();
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.type('1');

      await page.click('#check');
      assert.equal(await page.textContent('#results-title'), 'All 10 have a valid format');
      assert.equal(await page.textContent('.change'), 'Down from 5 at the last check.');

      const expected = [...PASTED];
      expected[2] = '   L17110MH1973PLC019786';
      expected[5] = 'U72900MH2015PTC200001';
      expected[8] = ' L17110MH1973PLC019786  ';
      expected[12] = 'U72900MH2015PTC200001';
      expected[13] = '  U72900MH2015PTC200001 ';
      assert.deepEqual(await lines(page), expected);
      await page.close();
    });
  });
}
