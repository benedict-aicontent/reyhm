// Starting content, taken from the original quotation. Everything here is editable in Settings.
export const COMPANY = {
  tagline: 'AIRCON AND REFRIGERATION SERVICES',
  name: 'Reyhm Aircon and Refrigeration Services',
  address: '#21 R A2 Saint James St. Tensuan Site., Brgy. Poblacion, Muntinlupa City',
  hotlines: 'Service Hotline: +63 910-700-2294 / +63 931-980-5058 / +63 975-043-7725',
  email: 'alvarez.rey@yahoo.com',
  queryPhones: '0910-700-2294 or 0931-980-5058',
  signatory: 'Reynante A. Alvarez',
  signatoryTitle: 'Manager',
  accent: '#c00000',
  totalColor: '#a9d08e',
  warranty: '7 days parts replacement warranty\n3 months labor warranty',
  vatRate: 12,
  showNumber: false,
  logo: null,          // null = bundled logo
  wordmark: 'default', // 'default' = bundled REYHM lettering, '' = plain text
  wordmarkText: 'REYHM',
};

const CONDITIONS = [
  'The above warranties do not extend to, or include damage to or breakdown of the system caused by fortuitous events such as but not limited to, strikes, lockouts, civil disorders, natural calamities like fire, explosion, flood, typhoon, earthquakes, or lightning and other acts of nature.',
  'Payment of the equipment and materials must be made in strict compliance with the "Terms of Payment" agreed upon. The above warranty shall not include consequential loss or damage, such as but not limited to damage to property, loss of revenue, loss of profits, loss of use and injury to persons.',
  'Any dispute arising out of or in connection with this contract including any questions regarding its existence, validity or termination shall be referred to and finally resolved by arbitration under the rules of procedure governing construction arbitration promulgated pursuant to EXECUTIVE ORDER 1008 (THE CONSTRUCTION INDUSTRY LAW) by one arbitrator to be appointed in accordance with such rules.',
].join('\n');

const template = (id, name, subject, scope, remarks) => ({
  id, name, subject, scope,
  intro: 'Please find below our proposal for the {subject}',
  sections: [
    { type: 'scope', title: 'SCOPE OF WORKS', text: '' },
    { type: 'text', title: 'TERMS OF PAYMENT', text: '50% Downpayment, 50% Upon Completion' },
    { type: 'text', title: 'WARRANTY', text: '{warranty}' },
    { type: 'text', title: 'VALIDITY', text: 'Fifteen (15) days from the date of this quotation' },
    { type: 'text', title: 'REMARKS', text: remarks },
  ],
  conditions: CONDITIONS,
  notice: 'Non-availability of electric power is not a valid reason for non-compliance to the terms of payment.',
  closing: 'Hoping for your favorable response and to be of service to you soon. For queries kindly call at {phones}',
  accept: 'To accept this quotation, sign here and return.',
});

const REMARKS = 'Reyhm will provide necessary tools and equipment for the services\nThe above price does not include major repairs';

export const TEMPLATES = [
  template('installation', 'Supply and Installation', 'Supply and Installation',
    'Mobilization and Preparation Works\nSupply of unit\nInstallation and testing the unit', REMARKS),
  template('cleaning', 'Cleaning', 'Aircon Cleaning',
    'Mobilization and Preparation Works\nCleaning of indoor and outdoor units\nTesting the unit', REMARKS),
  template('repair', 'Repair', 'Aircon Repair',
    'Mobilization and Preparation Works\nCheck-up and repair of the unit\nTesting the unit', REMARKS),
];
