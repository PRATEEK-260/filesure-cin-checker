# CIN and LLPIN checker

**Live demo:** https://filesure-cin-checker-rust.vercel.app

Paste a list of Indian company numbers (CINs) and LLP numbers (LLPINs), one per line. The page tells you which ones have a valid format, exactly what is wrong with the rest, and what each one means.

It checks **format only**. It can't tell you whether a company or LLP exists. The checking runs in your browser, so your list isn't sent anywhere.

## Run it

There is no build step, but the page has to be served rather than opened as a file:

```sh
python3 -m http.server 4173
```

Then open http://localhost:4173.

## Test it

You need Node.js (tested on version 26). The browser tests also need Google Chrome installed.

```sh
npm test               # checking rules
npm install            # once, before the browser tests
npm run test:browser   # finding and fixing mistakes, at laptop and phone widths
```

## What the results mean

| Result | Meaning |
|---|---|
| Fix these | The format is wrong. The message says where. |
| Needs review | The format is valid, but a code is unknown, outdated or unclear, or the year is before 1850. |
| Valid format | The structure and codes are ones we know. |

A CIN such as `L17110MH1973PLC019786` has six parts:

| Part | Example | Shows |
|---|---|---|
| 1 letter | `L` | Listed (`L`) or unlisted (`U`) |
| 5 digits | `17110` | Industry code |
| 2 letters | `MH` | State |
| 4 digits | `1973` | Year of incorporation |
| 3 letters | `PLC` | Company type |
| 6 digits | `019786` | Registration number |

An LLPIN such as `AAA-1234` is 3 letters and 4 digits. It has no state or year in it.

## What needs an MCA lookup

These need the Ministry of Corporate Affairs (MCA) [Master Data](https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html) page, which requires a sign-in:

- whether the company or LLP exists, and its name
- whether it is active or struck off
- whether a CIN is still current: listing status, for example, can change after a CIN is issued
- an LLP's state and year of incorporation
- a wrong digit that still fits the format, such as `019768` typed for `019786`

## Sources for the rules

We found no official MCA specification for either number, so the rules combine published guidance with real records.

| Rule | Source | Confidence |
|---|---|---|
| Order of the CIN parts; `L`/`U`; `PLC`, `PTC`, `FTC`, `GOI`, `NPL` | [ICAI study material, from page 2.18](https://resource.cdn.icai.org/87770bos-aps2160-ch2.pdf) | High |
| `U` changes to `L` after listing | [Company filing on NSE](https://nsearchives.nseindia.com/corporate/PURPLEUNITED_22122025182312_IntimationofCINChange.pdf) | High |
| `CT` is Chhattisgarh | [Nova Iron](https://www.bseindia.com/xml-data/corpfiling/AttachHis/feb5f522-78ab-496a-9e81-4fd69068eb1c.pdf) and [Vraj Iron](https://www.bseindia.com/xml-data/corpfiling/AttachHis/b2af93dc-fcc1-4239-a4b9-0c1c31665d7c.pdf) filings on BSE | High |
| `UR` is Uttarakhand; LLPINs look like `AAA-0293` | [MCA company data on data.gov.in](https://www.data.gov.in/resource/registrars-companies-roc-wise-company-master-data) | High |
| Newer LLPINs look like `ACE-6633` | [Dataful, LLPs registered in 2023](https://dataful.in/datasets/19415/) | Medium |
| Other state and company type codes | [CS Pratik Shah](https://learn.cspratik.com/docs/other-resources/state-codes-cin-format/) and [Ofin Legal](https://ofinlegal.com/tools-calculators/cin-llpin-lookup/) guides | Medium |
| `UT`, `OD`, `PN` and `TZ` are also in use | Third-party company listings | Medium |
| `TS` changed to `TG` for Telangana | [Taxscan report](https://www.taxscan.in/mca-portal-update-telangana-govt-orders-update-of-corporate-identification-numbers-from-ts-to-tg-uploaded/403048) | Medium |

Because the code lists aren't official, an unknown code gets a "Needs review" warning and is never rejected.

Known gaps:

- Sources disagree on what company type `FLC` means, so the page shows only the code.
- The 1850 cutoff for early years is our choice, not an official rule.
- A listed private company (`L…PTC…`) is unusual, but gets no warning because we haven't confirmed whether it can be legitimate.

## Files

| File | What it does |
|---|---|
| `src/check.js` | Checks and explains each entry |
| `src/codes.js` | State and company type codes |
| `src/app.js`, `index.html`, `styles.css` | The page |
| `test/`, `browser/` | Rule tests and browser tests |

## AI chats

The AI chats are unedited /export files from Claude Code. Shortened tool output is how Claude Code exports it.
