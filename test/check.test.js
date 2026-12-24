import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { checkIdentifier, checkList } from '../src/check.js';

const check = (input) => checkIdentifier(input, { currentYear: 2026 });
const errorText = (input) => check(input).errors.map((e) => e.message).join(' ');
const warningCodes = (input) => check(input).warnings.map((w) => w.code);

describe('valid CINs', () => {
  test('reads every part of a CIN', () => {
    const r = check('L17110MH1973PLC019786');
    assert.equal(r.valid, true);
    assert.equal(r.kind, 'company');
    assert.deepEqual(r.fields, {
      listing: 'Listed',
      industryCode: '17110',
      stateCode: 'MH',
      state: 'Maharashtra',
      year: 1973,
      typeCode: 'PLC',
      companyType: 'Public company',
      registrationNumber: '019786',
    });
    assert.deepEqual(r.warnings, []);
    assert.equal(r.readAs, null);
  });

  test('ignores case and outer spaces, and says how it was read', () => {
    const r = check(' l17110mh1973plc019786 ');
    assert.equal(r.valid, true);
    assert.equal(r.normalized, 'L17110MH1973PLC019786');
    assert.equal(r.readAs, 'L17110MH1973PLC019786');
    assert.equal(
      r.message,
      'Format is valid. Listed public company, Maharashtra, 1973. Not checked against MCA records.',
    );
  });

  test('ignores invisible characters picked up by copy and paste', () => {
    assert.equal(check('\uFEFFL17110MH1973PLC019786\u200B').valid, true);
  });

  // Real CINs found during research; see the sources in the chat.
  const real = [
    ['L02710CT1989PLC010052', 'Chhattisgarh', 'Public company'],
    ['U72900UR2019PTC010035', 'Uttarakhand', 'Private company'],
    ['U16292UT2023PTC016265', 'Uttarakhand', 'Private company'],
    ['U45400UR2010SGC033341', 'Uttarakhand', 'State government company'],
    ['U41000OD2025PTC049705', 'Odisha', 'Private company'],
    ['U29191PN2004PTC183956', 'Maharashtra', 'Private company'],
    ['L31200TZ1981PLC001124', 'Tamil Nadu', 'Public company'],
    ['U24220TG1995PTC022297', 'Telangana', 'Private company'],
    ['U85191MH2014NPL253514', 'Maharashtra', 'Not-for-profit company (Section 8)'],
  ];
  for (const [cin, state, type] of real) {
    test(`${cin} is ${state}, ${type}, with no warning`, () => {
      const r = check(cin);
      assert.equal(r.valid, true);
      assert.equal(r.fields.state, state);
      assert.equal(r.fields.companyType, type);
      assert.deepEqual(r.warnings, []);
    });
  }

  test('accepts the current year', () => {
    assert.equal(check('U72900MH2026PTC123456').valid, true);
  });
});

describe('LLPINs', () => {
  test('aaa1234 is valid and shown as AAA-1234', () => {
    const r = check('aaa1234');
    assert.equal(r.valid, true);
    assert.equal(r.kind, 'llp');
    assert.equal(r.readAs, 'AAA-1234');
    assert.equal(
      r.message,
      "Format is valid. Read as AAA-1234, an LLP. An LLPIN doesn't show state or year. Not checked against MCA records.",
    );
  });

  test('a cleanly typed LLPIN has nothing to read differently', () => {
    const r = check('ACE-6633');
    assert.equal(r.valid, true);
    assert.equal(r.readAs, null);
    assert.deepEqual(r.fields, {});
  });

  test('accepts the long dash that Word swaps in', () => {
    assert.equal(check('AAA\u20131234').readAs, 'AAA-1234');
  });

  test('says how many digits are wrong', () => {
    assert.equal(
      errorText('AAA-123'),
      'This looks like an LLPIN, but it has 3 digits after the letters. An LLPIN has 4, like AAA-1234. Check which digit is missing; it could be anywhere after the letters.',
    );
  });

  test('counts the hyphen when pointing at a character', () => {
    assert.equal(
      errorText('AAA-12O4'),
      'Character 7 is the letter O, but it should be a digit. Did you mean 0 (zero)?',
    );
  });

  test('MH-123456 is not an LLPIN', () => {
    const r = check('MH-123456');
    assert.equal(r.valid, false);
    assert.equal(r.kind, null);
    assert.equal(
      r.errors[0].message,
      "This isn't a recognised CIN or LLPIN. An LLPIN has 3 letters and 4 digits, like AAA-1234.",
    );
  });
});

describe('needs review: format is valid, with a separate warning', () => {
  test('CG', () => {
    const r = check('U72900CG2019PTC010035');
    assert.equal(r.valid, true);
    assert.equal(r.needsReview, true);
    assert.equal(r.fields.stateCode, 'CG');
    assert.equal(r.fields.state, null);
    assert.equal(
      r.warnings[0].message,
      "We don't recognise state code CG. Chhattisgarh CINs normally use CT. Check the certificate of incorporation.",
    );
  });

  test('TS', () => {
    const r = check('U72900TS2019PTC010035');
    assert.equal(r.valid, true);
    assert.equal(r.fields.state, 'Telangana');
    assert.equal(
      r.warnings[0].message,
      'TS is an older code for Telangana. This CIN may now use TG. Check the current CIN on the MCA portal.',
    );
  });

  test('FLC shows the code and leaves the meaning open', () => {
    const r = check('U65910MH1995FLC123456');
    assert.equal(r.valid, true);
    assert.equal(r.fields.typeCode, 'FLC');
    assert.equal(r.fields.companyType, null);
    assert.equal(
      r.warnings[0].message,
      'Company type code is FLC. Sources disagree on what it means, so we show only the code. Confirm the type on the MCA portal.',
    );
    assert.equal(
      r.message,
      'Format is valid. Unlisted company, type code FLC, Maharashtra, 1995. Not checked against MCA records.',
    );
  });

  test('unknown state and unknown type each get a warning', () => {
    assert.deepEqual(warningCodes('U72900XX2019PVT010035'), ['unknown-state', 'unknown-type']);
  });

  test('a year before 1850', () => {
    const r = check('U72900MH1073PTC123456');
    assert.equal(r.valid, true);
    assert.deepEqual(warningCodes('U72900MH1073PTC123456'), ['early-year']);
  });

  test('an invalid entry is never also "needs review"', () => {
    const r = check('U72900CG2035PTC010035');
    assert.equal(r.valid, false);
    assert.equal(r.needsReview, false);
  });
});

describe('invalid CINs say exactly what is wrong', () => {
  const cases = [
    ['missing registration digit', 'L17110MH1973PLC01978',
      'This has 20 characters; a CIN has 21. The registration number at the end should have 6 digits, but this has 5. Check which digit is missing; it could be anywhere in the registration number.'],
    ['two missing registration digits', 'L17110MH1973PLC0197',
      'This has 19 characters; a CIN has 21. The registration number at the end should have 6 digits, but this has 4. Check which digits are missing; they could be anywhere in the registration number.'],
    ['missing industry digit', 'L1711MH1973PLC019786',
      'This has 20 characters; a CIN has 21. The industry code should have 5 digits, but this has 4. Check which digit is missing; it could be anywhere in the industry code.'],
    ['missing year digit', 'L17110MH193PLC019786',
      'This has 20 characters; a CIN has 21. The year should have 4 digits, but this has 3. Check which digit is missing; it could be anywhere in the year.'],
    ['extra year digit', 'L17110MH19733PLC019786',
      'This has 22 characters; a CIN has 21. The year should have 4 digits, but this has 5.'],
    ['cut short', 'L17110MH1973',
      'This has 12 characters; a CIN has 21.'],
    ['letter O for zero', 'L17110MH1973PLCO19786',
      'Character 16 is the letter O, but it should be a digit. Did you mean 0 (zero)?'],
    ['digit 1 for L in PLC', 'L17110MH1973P1C019786',
      'Character 14 is the digit 1, but it should be a letter. Did you mean L?'],
    ['letter with no likely digit', 'L17110MH19X3PLC019786',
      'Character 11 is the letter X, but it should be a digit.'],
    ['wrong first letter', 'X17110MH1973PLC019786',
      'The first character is X, but a CIN starts with L (listed) or U (unlisted).'],
    ['future year', 'U72900MH2035PTC123456',
      'The year of incorporation is 2035, which is in the future. Check characters 9 to 12.'],
    ['space inside', 'L17110 MH1973PLC019786',
      'There are spaces or symbols inside this CIN. Did you mean L17110MH1973PLC019786?'],
    ['label in front', 'CIN: L17110MH1973PLC019786',
      'There is extra text around the identifier. Did you mean L17110MH1973PLC019786?'],
    ['two on one line', 'L17110MH1973PLC019786, AAA-1234',
      'This line has 2 identifiers. Put each one on its own line.'],
    ['company name', 'Reliance Industries Ltd',
      "This isn't a recognised CIN or LLPIN. A CIN has 21 letters and digits, like L17110MH1973PLC019786. An LLPIN has 3 letters and 4 digits, like AAA-1234."],
  ];
  for (const [name, input, message] of cases) {
    test(name, () => {
      const r = check(input);
      assert.equal(r.valid, false);
      assert.equal(errorText(input), message);
      assert.equal(r.message, message);
    });
  }

  test('reports every wrong character, not just the first', () => {
    assert.equal(check('L171I0MH1973PLCO19786').errors.length, 2);
  });
});

describe('lists', () => {
  const list = [
    'L17110MH1973PLC019786', // 1
    '',                      // 2
    'aaa1234',               // 3
    '   ',                   // 4
    'L17110MH1973PLCO19786', // 5 invalid
    'l17110mh1973plc019786', // 6 same as 1
    'U72900CG2019PTC010035', // 7 needs review
    'AAA-1234',              // 8 same as 3
    'L17110MH1973PLCO19786', // 9 same as 5
    '',                      // 10
  ].join('\n');
  const run = (text) => checkList(text, { currentYear: 2026 });

  test('keeps original line numbers and skips blank lines', () => {
    assert.deepEqual(run(list).rows.map((r) => r.line), [1, 3, 5, 6, 7, 8, 9]);
  });

  test('points each duplicate to the first line it appeared on', () => {
    assert.deepEqual(run(list).rows.map((r) => r.duplicateOf), [null, null, null, 1, null, 3, 5]);
  });

  test('a duplicate keeps its own format answer', () => {
    const row = run(list).rows.find((r) => r.line === 6);
    assert.equal(row.valid, true);
    assert.equal(row.needsReview, false);
  });

  test('counts entries', () => {
    assert.deepEqual(run(list).summary, {
      total: 7, valid: 5, invalid: 2, needsReview: 1, duplicates: 3, blank: 3,
    });
  });

  test('Windows line endings do not shift line numbers', () => {
    assert.deepEqual(run('AAA-1234\r\n\r\nACE-6633').rows.map((r) => r.line), [1, 3]);
  });

  test('empty input gives no rows', () => {
    assert.deepEqual(run('').rows, []);
    assert.deepEqual(run(' \n\n').rows, []);
  });
});

describe('gaps found by trying odd inputs', () => {
  test('outer spaces alone are not worth a "read as" note', () => {
    assert.equal(check('AAA-1234 ').readAs, null);
    assert.equal(check(' L17110MH1973PLC019786').readAs, null);
  });

  test('a space or doubled hyphen inside an LLPIN gets a suggestion', () => {
    const message = 'There are spaces or symbols inside this LLPIN. Did you mean AAA-1234?';
    assert.equal(errorText('AAA 1234'), message);
    assert.equal(errorText('AAA--1234'), message);
  });

  test('a CIN missing its first letter', () => {
    assert.equal(
      errorText('17110MH1973PLC019786'),
      'This has 20 characters; a CIN has 21. The first letter is missing: L (listed) or U (unlisted).',
    );
  });

  test('a CIN with a space and a typo gets no unsafe suggestion', () => {
    const r = check('U72900M H2019PTC01OO35');
    assert.equal(r.kind, 'company');
    assert.equal(
      errorText('U72900M H2019PTC01OO35'),
      'There are spaces or symbols inside this CIN. Remove them and check it again.',
    );
  });

  test('shows all four digits of an early year', () => {
    const r = check('U17110KA0000PTC012345');
    assert.match(r.message, /Karnataka, 0000\./);
    assert.match(r.warnings[0].message, /is 0000, which/);
  });
});

describe('wrong characters report their position, so the page can point at them', () => {
  test('in a CIN', () => {
    assert.equal(check('L17110MH1973PLCO19786').errors[0].position, 16);
  });
  test('in an LLPIN, counting the hyphen', () => {
    assert.equal(check('AAA-12O4').errors[0].position, 7);
  });
  test('a wrong first letter', () => {
    assert.equal(check('X17110MH1973PLC019786').errors[0].position, 1);
  });
  test('problems with the whole entry have no position', () => {
    assert.equal(check('MH-123456').errors[0].position, undefined);
  });
});

describe('when one group of digits is short, the error says where that group ends', () => {
  const insertAt = (input) => check(input).errors[0].insertAt;

  test('industry code', () => assert.equal(insertAt('L1711MH1973PLC019786'), 5));
  test('year', () => assert.equal(insertAt('L17110MH193PLC019786'), 11));
  test('registration number', () => assert.equal(insertAt('L17110MH1973PLC01978'), 20));
  test('LLPIN with a hyphen', () => assert.equal(insertAt('AAA-123'), 7));
  test('LLPIN without a hyphen', () => assert.equal(insertAt('AAA123'), 6));

  for (const [name, input] of [
    ['two parts are short', 'L1711MH1973PLC01978'],
    ['one part is short and another too long', 'L1711MH19733PLC019786'],
    ['a letter is missing', 'L17110M1973PLC019786'],
    ['there is a digit too many', 'L17110MH1973PLC0197867'],
    ['the first letter is also wrong', 'X17110MH1973PLC01978'],
    ['an LLPIN has a digit too many', 'AAA-12345'],
  ]) {
    test(`not when ${name}`, () => {
      assert.equal(check(input).valid, false);
      assert.equal(insertAt(input), undefined);
    });
  }
});
