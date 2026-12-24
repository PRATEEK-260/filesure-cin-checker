import { STATES, STATE_WARNINGS, COMPANY_TYPES, TYPE_WARNINGS } from './codes.js';

const CIN = /^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/;
const LLPIN = /^([A-Z]{3})-?(\d{4})$/;
// Whole identifiers inside a longer line. The LLPIN hyphen is required here,
// so ordinary text such as "ABC1234" isn't picked up.
const EMBEDDED = /(?<![A-Z0-9])(?:[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}|[A-Z]{3}-\d{4})(?![A-Z0-9])/g;

const CIN_LENGTH = 21;
const CIN_SHAPE = 'A99999AA9999AAA999999'; // A = letter, 9 = digit
const LLPIN_SHAPE = 'AAA9999';
const CIN_PARTS = [
  ['listing letter', 1, 'letter'],
  ['industry code', 5, 'digit'],
  ['state code', 2, 'letter'],
  ['year', 4, 'digit'],
  ['company type', 3, 'letter'],
  ['registration number at the end', 6, 'digit'],
];

// Beyond this many wrong characters it's probably not that identifier at all.
const MAX_WRONG_CIN = 5;
const MAX_WRONG_LLPIN = 2;
const EARLIEST_LIKELY_YEAR = 1850;

const DIGIT_FOR = { O: '0', I: '1', L: '1', Z: '2', S: '5', B: '8' };
const LETTERS_FOR = { 0: 'O', 1: 'IL', 2: 'Z', 5: 'S', 8: 'B' };

const NOT_CHECKED = 'Not checked against MCA records.';
const LLPIN_HINT = 'An LLPIN has 3 letters and 4 digits, like AAA-1234.';
const CIN_HINT = 'A CIN has 21 letters and digits, like L17110MH1973PLC019786.';

const issue = (code, message) => ({ code, message });
const fourDigits = (year) => String(year).padStart(4, '0');
const isDigit = (char) => char >= '0' && char <= '9';

function clean(input) {
  return input
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '') // invisible characters
    .trim()
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-'); // long dashes
}

/** Positions where the text has a letter instead of a digit, or the reverse. */
function wrongPositions(text, shape) {
  return [...shape].flatMap((want, i) => (isDigit(text[i]) === (want === '9') ? [] : [i]));
}

function wrongCharacter(char, position, suggestion) {
  const found = isDigit(char) ? `the digit ${char}` : `the letter ${char}`;
  const wanted = isDigit(char) ? 'a letter' : 'a digit';
  const shown = suggestion === '0' ? '0 (zero)' : suggestion;
  const hint = suggestion ? ` Did you mean ${shown}?` : '';
  return {
    ...issue(
      'wrong-character',
      `Character ${position} is ${found}, but it should be ${wanted}.${hint}`,
    ),
    position,
  };
}

/** Suggest a letter only if it turns this part of the CIN into a known code. */
function suggestCinCharacter(text, i) {
  if (!isDigit(text[i])) return DIGIT_FOR[text[i]];
  const [start, end, known] =
    i === 0 ? [0, 1, { L: 1, U: 1 }] : i < 8 ? [6, 8, STATES] : [12, 15, COMPANY_TYPES];
  return [...(LETTERS_FOR[text[i]] ?? '')].find((letter) =>
    Object.hasOwn(known, text.slice(start, i) + letter + text.slice(i + 1, end)),
  );
}

/** We can't tell where the gap is: 205 could be 2015, 2005 or 2051. */
const missingDigits = (count, where) =>
  count === 1
    ? `Check which digit is missing; it could be anywhere ${where}.`
    : `Check which digits are missing; they could be anywhere ${where}.`;

function cinLengthError(text) {
  const total = `This has ${text.length} characters; a CIN has ${CIN_LENGTH}.`;
  const parts = text.match(/^([A-Z]+)(\d+)([A-Z]+)(\d+)([A-Z]+)(\d+)$/)?.slice(1) ?? [];
  const details = parts.flatMap((part, i) => {
    const [name, size, unit] = CIN_PARTS[i];
    if (part.length === size) return [];
    return ` The ${name} should have ${size} ${unit}${size === 1 ? '' : 's'}, but this has ${part.length}.`;
  });
  const error = issue('wrong-length', total + details.join(''));

  // Is everything right except one group of digits being too short?
  if (details.length !== 1 || !/^[LU]/.test(text)) return error;
  const i = parts.findIndex((part, n) => part.length !== CIN_PARTS[n][1]);
  const [name, size, unit] = CIN_PARTS[i];
  if (unit !== 'digit' || parts[i].length > size) return error;
  const where = `in the ${name.replace(' at the end', '')}`;
  return {
    ...error,
    message: `${error.message} ${missingDigits(size - parts[i].length, where)}`,
    insertAt: parts.slice(0, i + 1).join('').length,
  };
}

function cinErrors(text, currentYear) {
  const errors = wrongPositions(text, CIN_SHAPE).map((i) =>
    wrongCharacter(text[i], i + 1, suggestCinCharacter(text, i)),
  );
  if (/^[^LU\d]/.test(text)) {
    errors.unshift({
      ...issue(
        'wrong-first-letter',
        `The first character is ${text[0]}, but a CIN starts with L (listed) or U (unlisted).`,
      ),
      position: 1,
    });
  }
  const year = text.slice(8, 12);
  if (/^\d{4}$/.test(year) && Number(year) > currentYear) {
    errors.push(
      issue(
        'future-year',
        `The year of incorporation is ${year}, which is in the future. Check characters 9 to 12.`,
      ),
    );
  }
  return errors;
}

function llpinErrors(text) {
  const digits = text.match(/^[A-Z]{3}-?(\d{1,6})$/)?.[1];
  if (digits && digits.length !== 4) {
    const count = `${digits.length} digit${digits.length === 1 ? '' : 's'}`;
    const error = issue(
      'wrong-length',
      `This looks like an LLPIN, but it has ${count} after the letters. An LLPIN has 4, like AAA-1234.`,
    );
    if (digits.length > 4) return [error];
    return [
      {
        ...error,
        message: `${error.message} ${missingDigits(4 - digits.length, 'after the letters')}`,
        insertAt: text.length,
      },
    ];
  }
  const hasHyphen = text[3] === '-';
  const compact = hasHyphen ? text.slice(0, 3) + text.slice(4) : text;
  if (!/^[A-Z0-9]{7}$/.test(compact)) return null;
  const wrong = wrongPositions(compact, LLPIN_SHAPE);
  if (wrong.length > MAX_WRONG_LLPIN) return null;
  return wrong.map((i) => {
    const char = compact[i];
    const position = i + 1 + (hasHyphen && i > 2 ? 1 : 0);
    return wrongCharacter(char, position, isDigit(char) ? LETTERS_FOR[char]?.[0] : DIGIT_FOR[char]);
  });
}

const looksLikeCin = (text) =>
  text.length === CIN_LENGTH && wrongPositions(text, CIN_SHAPE).length <= MAX_WRONG_CIN;

/** Works out what the text was meant to be, and what is wrong with it. */
function diagnose(text, currentYear) {
  const embedded = text.match(EMBEDDED) ?? [];
  if (embedded.length > 1) {
    return {
      kind: null,
      errors: [
        issue(
          'several-identifiers',
          `This line has ${embedded.length} identifiers. Put each one on its own line.`,
        ),
      ],
    };
  }
  if (embedded.length === 1) {
    return {
      kind: CIN.test(embedded[0]) ? 'company' : 'llp',
      errors: [
        issue(
          'extra-text',
          `There is extra text around the identifier. Did you mean ${embedded[0]}?`,
        ),
      ],
    };
  }

  const compact = text.replace(/[^A-Z0-9]/g, '');
  if (compact !== text) {
    const inside = (kind, name, advice) => ({
      kind,
      errors: [
        issue('extra-characters', `There are spaces or symbols inside this ${name}. ${advice}`),
      ],
    });
    const llpinParts = compact.match(LLPIN);
    if (llpinParts) {
      return inside('llp', 'LLPIN', `Did you mean ${llpinParts[1]}-${llpinParts[2]}?`);
    }
    if (CIN.test(compact)) return inside('company', 'CIN', `Did you mean ${compact}?`);
    if (looksLikeCin(compact)) return inside('company', 'CIN', 'Remove them and check it again.');
  }

  const llpin = llpinErrors(text);
  if (llpin) return { kind: 'llp', errors: llpin };

  if (compact === text) {
    if (looksLikeCin(text)) {
      return { kind: 'company', errors: cinErrors(text, currentYear) };
    }
    if (CIN.test(`U${text}`)) {
      return {
        kind: 'company',
        errors: [
          issue(
            'wrong-length',
            `This has ${text.length} characters; a CIN has ${CIN_LENGTH}. The first letter is missing: L (listed) or U (unlisted).`,
          ),
        ],
      };
    }
    if (text.length !== CIN_LENGTH && text.length >= 8 && /^[A-Z]\d{3}/.test(text)) {
      return { kind: 'company', errors: [cinLengthError(text)] };
    }
  }

  const hint = /^[A-Z]{1,4}-?\d+$/.test(text) ? LLPIN_HINT : `${CIN_HINT} ${LLPIN_HINT}`;
  return {
    kind: null,
    errors: [issue('unrecognised', `This isn't a recognised CIN or LLPIN. ${hint}`)],
  };
}

function readCin(match) {
  const [, listing, industryCode, stateCode, year, typeCode, registrationNumber] = match;
  return {
    listing: listing === 'L' ? 'Listed' : 'Unlisted',
    industryCode,
    stateCode,
    state: STATES[stateCode] ?? null,
    year: Number(year),
    typeCode,
    companyType: COMPANY_TYPES[typeCode] ?? null,
    registrationNumber,
  };
}

function cinWarnings({ stateCode, state, year, typeCode, companyType }) {
  const warnings = [];
  if (STATE_WARNINGS[stateCode]) {
    warnings.push(issue(state ? 'older-state' : 'unknown-state', STATE_WARNINGS[stateCode]));
  } else if (!state) {
    warnings.push(
      issue(
        'unknown-state',
        `We don't recognise state code ${stateCode}. Check it against the certificate of incorporation.`,
      ),
    );
  }
  if (year < EARLIEST_LIKELY_YEAR) {
    warnings.push(
      issue('early-year', `The year of incorporation is ${fourDigits(year)}, which is unusually early. Check characters 9 to 12.`),
    );
  }
  if (TYPE_WARNINGS[typeCode]) {
    warnings.push(issue('unclear-type', TYPE_WARNINGS[typeCode]));
  } else if (!companyType) {
    warnings.push(
      issue(
        'unknown-type',
        `We don't recognise company type code ${typeCode}. Check it against the certificate of incorporation.`,
      ),
    );
  }
  return warnings;
}

function describeCin({ listing, stateCode, state, year, typeCode, companyType }) {
  const company = companyType
    ? `${listing} ${companyType[0].toLowerCase()}${companyType.slice(1)}`
    : `${listing} company, type code ${typeCode}`;
  return `Format is valid. ${company}, ${state ?? `state code ${stateCode}`}, ${fourDigits(year)}. ${NOT_CHECKED}`;
}

/**
 * Checks the format of one CIN or LLPIN. It can't tell whether the company or
 * LLP exists.
 *
 * `valid` answers the format question. `warnings` is separate: a valid entry
 * can still need review. `readAs` is set only when we read the entry
 * differently from how it was typed, ignoring outer spaces.
 */
export function checkIdentifier(input, { currentYear = new Date().getFullYear() } = {}) {
  const text = clean(input);
  const typed = input.trim();

  const llpin = text.match(LLPIN);
  if (llpin) {
    const normalized = `${llpin[1]}-${llpin[2]}`;
    const readAs = normalized === typed ? null : normalized;
    const intro = readAs ? `Read as ${readAs}, an LLP.` : 'This is an LLP.';
    return {
      input,
      valid: true,
      needsReview: false,
      kind: 'llp',
      normalized,
      readAs,
      fields: {},
      errors: [],
      warnings: [],
      message: `Format is valid. ${intro} An LLPIN doesn't show state or year. ${NOT_CHECKED}`,
    };
  }

  const cin = text.match(CIN);
  if (cin && Number(cin[4]) <= currentYear) {
    const fields = readCin(cin);
    const warnings = cinWarnings(fields);
    return {
      input,
      valid: true,
      needsReview: warnings.length > 0,
      kind: 'company',
      normalized: text,
      readAs: text === typed ? null : text,
      fields,
      errors: [],
      warnings,
      message: describeCin(fields),
    };
  }

  // A well-formed CIN only gets here because of its year.
  const { kind, errors } = cin
    ? { kind: 'company', errors: cinErrors(text, currentYear) }
    : diagnose(text, currentYear);
  return {
    input,
    valid: false,
    needsReview: false,
    kind,
    normalized: text,
    readAs: null,
    fields: {},
    errors,
    warnings: [],
    message: errors.map((e) => e.message).join(' '),
  };
}

/** Checks a pasted list, one entry per line. Line numbers match the source. */
export function checkList(text, options) {
  const lines = text.split(/\r\n|\r|\n/);
  const firstSeen = new Map();
  const rows = [];

  lines.forEach((input, index) => {
    if (clean(input) === '') return;
    const line = index + 1;
    const result = checkIdentifier(input, options);
    const duplicateOf = firstSeen.get(result.normalized) ?? null;
    if (duplicateOf === null) firstSeen.set(result.normalized, line);
    rows.push({ line, ...result, duplicateOf });
  });

  const count = (test) => rows.filter(test).length;
  return {
    rows,
    summary: {
      total: rows.length,
      valid: count((r) => r.valid),
      invalid: count((r) => !r.valid),
      needsReview: count((r) => r.needsReview),
      duplicates: count((r) => r.duplicateOf !== null),
      blank: text === '' ? 0 : lines.length - rows.length,
    },
  };
}
