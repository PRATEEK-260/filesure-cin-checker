// MCA publishes no official list of these codes that we could find. They come
// from real CINs and published guides, so an unlisted code means "review",
// never "invalid".

export const STATES = {
  AN: 'Andaman and Nicobar Islands',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CH: 'Chandigarh',
  CT: 'Chhattisgarh',
  DD: 'Daman and Diu',
  DL: 'Delhi',
  DN: 'Dadra and Nagar Haveli',
  GA: 'Goa',
  GJ: 'Gujarat',
  HP: 'Himachal Pradesh',
  HR: 'Haryana',
  JH: 'Jharkhand',
  JK: 'Jammu and Kashmir',
  KA: 'Karnataka',
  KL: 'Kerala',
  LD: 'Lakshadweep',
  MH: 'Maharashtra',
  ML: 'Meghalaya',
  MN: 'Manipur',
  MP: 'Madhya Pradesh',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  OR: 'Odisha',
  PB: 'Punjab',
  PN: 'Maharashtra', // Pune registrar
  PY: 'Puducherry',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TG: 'Telangana',
  TN: 'Tamil Nadu',
  TR: 'Tripura',
  TS: 'Telangana', // older code, see STATE_WARNINGS
  TZ: 'Tamil Nadu', // Coimbatore registrar
  UP: 'Uttar Pradesh',
  UR: 'Uttarakhand',
  UT: 'Uttarakhand', // newer CINs
  WB: 'West Bengal',
};

export const STATE_WARNINGS = {
  CG: "We don't recognise state code CG. Chhattisgarh CINs normally use CT. Check the certificate of incorporation.",
  TS: 'TS is an older code for Telangana. This CIN may now use TG. Check the current CIN on the MCA portal.',
};

export const COMPANY_TYPES = {
  PLC: 'Public company',
  PTC: 'Private company',
  OPC: 'One-person company',
  NPL: 'Not-for-profit company (Section 8)',
  GOI: 'Central government company',
  SGC: 'State government company',
  FTC: 'Subsidiary of a foreign company',
  GAP: 'Public company limited by guarantee',
  GAT: 'Private company limited by guarantee',
  ULL: 'Public company with unlimited liability',
  ULT: 'Private company with unlimited liability',
};

export const TYPE_WARNINGS = {
  FLC: 'Company type code is FLC. Sources disagree on what it means, so we show only the code. Confirm the type on the MCA portal.',
};
