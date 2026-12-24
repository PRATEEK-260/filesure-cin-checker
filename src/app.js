import { checkList } from './check.js';

const MCA_URL = 'https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html';
const ROWS_AT_ONCE = 500;
const EXAMPLE = [
  'L17110MH1973PLC019786',
  'U72900UR2019PTC010035',
  'aaa1234',
  'L17110MH1973PLCO19786',
  'U72900CG2019PTC010035',
  'ACE-6633',
  'l17110mh1973plc019786',
  'MH-123456',
].join('\n');

const $ = (id) => document.getElementById(id);
const editor = $('editor');
const results = $('results');
const list = $('list');
const gutter = $('gutter');
const isNarrow = matchMedia('(max-width: 960px)');

// What the page remembers between "Check list" and "Edit list".
let checked = null; // { text, invalid } from the last check
let editorPlace = { top: 0, left: 0, start: 0, end: 0 };
let resultsScroll = 0;

/** Builds an element. Text is always set as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return el;
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const shorten = (text) => (text.length > 120 ? `${text.slice(0, 120)}…` : text);

// ---------- Editor ----------

function lineStart(text, line) {
  let start = 0;
  for (let i = 1; i < line; i++) start = text.indexOf('\n', start) + 1;
  return start;
}

function updateGutter() {
  const count = list.value.split('\n').length;
  if (Number(gutter.dataset.count) !== count) {
    gutter.dataset.count = count;
    gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
  }
  gutter.scrollTop = list.scrollTop;
}

/** Forgets the last check, so a new list isn't compared with the old one. */
function startOver() {
  checked = null;
  editor.classList.remove('rechecking');
  $('check').textContent = 'Check list';
  updateTodo();
}

/** Lists the lines still wrong while the user edits, after a first check. */
function updateTodo() {
  $('todo').hidden = checked === null;
  if (checked === null) return;

  const wrong = checkList(list.value).rows.filter((row) => !row.valid);
  const current = list.value.slice(0, list.selectionStart).split('\n').length;
  const shown = wrong.slice(0, 12);
  $('todo-lines').replaceChildren(
    h('strong', {}, wrong.length ? 'Still to fix' : 'Nothing left to fix'),
    ...shown.map((row) =>
      h('button', {
        type: 'button',
        'aria-current': row.line === current ? 'true' : null,
        onclick: () => goToLine(row),
      }, `Line ${row.line}`),
    ),
    wrong.length > shown.length ? h('span', {}, `and ${wrong.length - shown.length} more`) : '',
  );
  const here = wrong.find((row) => row.line === current);
  $('todo-message').textContent = here
    ? `Line ${here.line}: ${here.message}`
    : wrong.length
      ? 'Choose a line to jump to it.'
      : 'Check the list again to see the updated results.';
}

/** Where the nth character ends in the text as typed, not counting spaces or invisible characters. */
function offsetAfter(typed, n) {
  for (let i = 0, seen = 0; i < typed.length; i++) {
    if (!/[\s\u200B-\u200D\u2060\uFEFF]/.test(typed[i]) && ++seen === n) return i + 1;
  }
  return typed.length;
}

/**
 * Selects a single wrong character, or the whole line for anything else. When
 * one group of digits is just too short, puts the cursor after its last digit
 * instead, so typing the missing digit can't replace the whole entry.
 */
function goToLine(row) {
  const lineAt = lineStart(list.value, row.line);
  const entryAt = row.input.toUpperCase().indexOf(row.normalized);
  const position = row.errors[0]?.position;
  let start = lineAt;
  let end = lineAt + row.input.length;
  if (row.errors.length === 1 && position && entryAt >= 0) {
    start = lineAt + entryAt + position - 1;
    end = start + 1;
  } else if (row.errors[0]?.insertAt) {
    start = end = lineAt + offsetAfter(row.input, row.errors[0].insertAt);
  }
  list.focus({ preventScroll: true });
  list.setSelectionRange(start, end);
  const lineHeight = parseFloat(getComputedStyle(list).lineHeight);
  list.scrollTop = (row.line - 1) * lineHeight - list.clientHeight / 3;
  list.scrollLeft = 0;
  updateGutter();
  updateTodo();
  // Leave room for the on-screen keyboard.
  if (isNarrow.matches) $('todo').scrollIntoView();
}

function openEditor(row) {
  resultsScroll = scrollY;
  results.hidden = true;
  editor.hidden = false;
  scrollTo(0, 0);
  if (row) {
    goToLine(row);
    return;
  }
  list.focus({ preventScroll: true });
  list.setSelectionRange(editorPlace.start, editorPlace.end);
  list.scrollTop = editorPlace.top;
  list.scrollLeft = editorPlace.left;
  updateGutter();
  updateTodo();
}

function runCheck() {
  const { rows, summary } = checkList(list.value);
  if (rows.length === 0) {
    $('list-error').textContent = 'Paste at least one CIN or LLPIN first.';
    list.focus();
    return;
  }

  const before = checked;
  const unchanged = before?.text === list.value;
  checked = { text: list.value, invalid: summary.invalid };
  editorPlace = {
    top: list.scrollTop,
    left: list.scrollLeft,
    start: list.selectionStart,
    end: list.selectionEnd,
  };
  $('check').textContent = 'Check again';
  editor.classList.add('rechecking');

  // Unchanged text keeps the same results, including what was open or scrolled.
  if (!unchanged) renderResults(rows, summary, before?.invalid ?? 0);
  editor.hidden = true;
  results.hidden = false;
  $('results-title').focus({ preventScroll: true });
  scrollTo(0, unchanged ? resultsScroll : 0);
}

// ---------- Results ----------

/** The entry as typed, with wrong characters marked. */
function typedEntry(row) {
  const typed = row.input.trim();
  const marks = new Set(row.errors.map((e) => e.position).filter(Boolean));
  if (marks.size === 0 || typed.length !== row.normalized.length) {
    return h('code', { className: 'id' }, shorten(typed));
  }
  return h('code', { className: 'id' },
    [...typed].map((char, i) => (marks.has(i + 1) ? h('mark', {}, char) : char)),
  );
}

function notes(row) {
  return [
    row.readAs ? h('span', { className: 'note' }, `Typed as ${shorten(row.input.trim())}`) : null,
    row.duplicateOf ? h('span', { className: 'note' }, `Same as line ${row.duplicateOf}`) : null,
  ];
}

const entity = (row) =>
  h('span', { className: `entity ${row.kind}` }, row.kind === 'llp' ? 'LLP' : 'Company');

const listing = ({ fields }) =>
  h('span', { className: `listing ${fields.listing.toLowerCase()}` }, fields.listing);

const companyType = ({ fields }) => fields.companyType ?? `Code ${fields.typeCode}, meaning unclear`;
const state = ({ fields }) => fields.state ?? `Code ${fields.stateCode}, not recognised`;
const year = ({ fields }) => String(fields.year).padStart(4, '0');

async function copyId(button, id) {
  let label = 'Copied';
  try {
    await navigator.clipboard.writeText(id);
    $('announce').textContent = `Copied ${id}`;
  } catch {
    label = "Couldn't copy";
    $('announce').textContent = `Couldn't copy ${id}. Select it and copy it yourself.`;
  }
  button.textContent = label;
  setTimeout(() => { button.textContent = 'Copy ID'; }, 1600);
}

function actions(row) {
  return h('div', { className: 'row-actions' },
    h('button', {
      type: 'button',
      'aria-label': `Copy ID ${row.normalized}`,
      onclick: (event) => copyId(event.currentTarget, row.normalized),
    }, 'Copy ID'),
    h('a', {
      href: MCA_URL,
      target: '_blank',
      rel: 'noopener',
      'aria-label': `Check ${row.normalized} on MCA, opens in a new tab, sign-in needed`,
    }, 'Check on MCA'),
  );
}

const lineLabel = (row) => h('span', { className: 'line' }, `Line ${row.line}`);

function fixRow(row) {
  return h('li', { className: 'entry' },
    lineLabel(row),
    h('div', { className: 'entry-main' },
      h('div', { className: 'entry-id' }, typedEntry(row), notes(row)),
      row.errors.map((error) => h('p', {}, error.message)),
    ),
    h('button', { type: 'button', className: 'secondary', onclick: () => openEditor(row) },
      `Fix line ${row.line}`),
  );
}

function reviewRow(row) {
  return h('li', { className: 'entry' },
    lineLabel(row),
    h('div', { className: 'entry-main' },
      h('div', { className: 'entry-id' },
        h('code', { className: 'id' }, row.normalized), notes(row)),
      row.warnings.map((warning) => h('p', {}, warning.message)),
      h('div', { className: 'facts' },
        entity(row), listing(row),
        h('span', {}, companyType(row)), h('span', {}, state(row)), h('span', {}, year(row))),
    ),
    actions(row),
  );
}

function validRow(row) {
  const isLlp = row.kind === 'llp';
  const cell = (label, content, props = {}) =>
    h('td', { 'data-label': label, ...props }, content);
  return h('tr', { className: isLlp ? 'is-llp' : '' },
    h('td', { className: 'cell-line' }, h('span', { className: 'line-word' }, 'Line '), String(row.line)),
    h('td', { className: 'cell-id' }, h('code', { className: 'id' }, row.normalized), notes(row)),
    cell('Entity', entity(row)),
    isLlp
      ? [
          cell('Listing', 'Not applicable', { className: 'muted cell-na' }),
          cell('Company type', 'Not applicable', { className: 'muted cell-na' }),
          cell('State and year', 'Not in an LLPIN', { className: 'muted', colSpan: 2 }),
        ]
      : [
          cell('Listing', listing(row)),
          cell('Company type', companyType(row)),
          cell('State', state(row)),
          cell('Year', year(row)),
        ],
    h('td', { className: 'cell-actions' }, actions(row)),
  );
}

/** Adds rows in batches so a very long list doesn't freeze the page. */
function fill(container, rows, renderRow) {
  const more = h('button', { type: 'button', className: 'secondary more', onclick: () => add() });
  let shown = 0;
  function add() {
    container.append(...rows.slice(shown, shown + ROWS_AT_ONCE).map(renderRow));
    shown = Math.min(shown + ROWS_AT_ONCE, rows.length);
    more.hidden = shown === rows.length;
    more.textContent = `Show more (${rows.length - shown} left)`;
  }
  add();
  return more;
}

const mcaNote = () =>
  h('p', { className: 'group-note' },
    'To look up a record, copy its ID and sign in to MCA. If MCA opens its home page, go to MCA Services, then Master Data Services.');

function listGroup(className, title, note, rows, renderRow) {
  const items = h('ol', { className: 'entries' });
  const more = fill(items, rows, renderRow);
  return h('section', { className: `group ${className}` },
    h('h2', {}, title, h('span', { className: 'count' }, String(rows.length))),
    ...[note].flat().filter(Boolean), items, more);
}

function validGroup(rows, open, showMcaNote) {
  const body = h('tbody');
  const more = fill(body, rows, validRow);
  const hasLlp = rows.some((row) => row.kind === 'llp');
  return h('details', { className: 'group valid', open },
    h('summary', {},
      h('h2', {}, 'Valid format', h('span', { className: 'count' }, String(rows.length)))),
    hasLlp
      ? h('p', { className: 'group-note' },
          'Why LLPs have no state or year: a CIN has both written into it, but an LLPIN is only 3 letters and 4 digits. MCA has these details on the LLP’s record.')
      : null,
    showMcaNote ? mcaNote() : null,
    h('table', {},
      h('thead', {}, h('tr', {},
        ['Line', 'ID', 'Entity', 'Listing', 'Company type', 'State', 'Year', 'Check it yourself'].map(
          (name) => h('th', { scope: 'col' }, name)))),
      body),
    more);
}

function renderResults(rows, summary, invalidBefore) {
  const fix = rows.filter((row) => !row.valid);
  const review = rows.filter((row) => row.needsReview);
  const valid = rows.filter((row) => row.valid && !row.needsReview);

  const title = summary.invalid
    ? `${summary.invalid} to fix`
    : summary.total === 1 ? 'The format is valid' : `All ${summary.total} have a valid format`;
  const details = [
    summary.invalid ? `${summary.valid} of ${summary.total} have a valid format.` : null,
    summary.needsReview
      ? `${plural(summary.needsReview, 'valid entry needs', 'valid entries need')} review.` : null,
    summary.duplicates ? `${plural(summary.duplicates, 'is a duplicate', 'are duplicates')}.` : null,
  ].filter(Boolean).join(' ');

  results.replaceChildren(...[
    h('div', { className: 'results-head' },
      h('div', {},
        h('h1', { id: 'results-title', tabIndex: -1 }, title),
        details ? h('p', { className: 'lead' }, details) : null,
        invalidBefore > summary.invalid
          ? h('p', { className: 'change' }, `Down from ${invalidBefore} at the last check.`)
          : null,
        h('p', { className: 'scope' }, 'This checks format only, not whether the company or LLP exists. Details such as listing and state come from the ID itself and may be out of date.')),
      h('button', { type: 'button', className: 'primary', onclick: () => openEditor() }, 'Edit list')),
    fix.length ? listGroup('fix', 'Fix these', null, fix, fixRow) : null,
    review.length
      ? listGroup('review', 'Needs review',
          [
            h('p', { className: 'group-note' }, 'The format is valid, but something is worth checking.'),
            mcaNote(),
          ],
          review, reviewRow)
      : null,
    valid.length ? validGroup(valid, !(isNarrow.matches && fix.length), !review.length) : null,
  ].filter(Boolean));
}

// ---------- Events ----------

let timer;
const refreshSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(updateTodo, 200);
};

list.addEventListener('input', () => {
  $('list-error').textContent = '';
  $('example').hidden = list.value !== '';
  updateGutter();
  if (list.value.trim() === '') startOver();
  else refreshSoon();
});
list.addEventListener('paste', () => {
  if (list.selectionStart === 0 && list.selectionEnd === list.value.length) startOver();
});
list.addEventListener('scroll', () => { gutter.scrollTop = list.scrollTop; });
for (const type of ['keyup', 'click']) list.addEventListener(type, refreshSoon);
list.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) runCheck();
});
$('check').addEventListener('click', runCheck);
$('example').addEventListener('click', () => {
  list.value = EXAMPLE;
  list.dispatchEvent(new Event('input'));
  runCheck();
});

// Browsers can refill the box after a reload.
$('example').hidden = list.value !== '';
updateGutter();
