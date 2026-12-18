// ===== UNIFIED ENVIRONMENT CONFIGURATION =====
// This single file is used for both local development (`ng serve`) and production builds (`ng build`).
// Changing the `apiBaseUrl` here will apply everywhere across the entire application.

export const environment = {
  production: false,

   //apiBaseUrl: 'http://localhost:5153',
   //apiUrl: 'http://localhost:5153',

  apiBaseUrl: 'https://posapi.brositpos.com',
  apiUrl: 'https://posapi.brositpos.com',


  // apiBaseUrl: 'https://krishnasweetsapi.brositpos.com',
  // apiUrl: 'https://krishnasweetsapi.brositpos.com',



  // apiBaseUrl: 'https://krishnasweetsapi.brositecom.com',
  // apiUrl: 'https://krishnasweetsapi.brositecom.com',

  
  //apiBaseUrl: 'https://bismillahapi.brositpos.com',
  // --- NEW LIVE CLOUD API (brositpos.com) ---
  //apiBaseUrl: 'https://smartposapi.brositpos.com',
  //apiUrl: 'https://smartposapi.brositpos.com',

  // --- OLD LIVE CLOUD API (brositecom.com) ---
  //apiBaseUrl: 'https://smartposapi.brositecom.com',
  //apiUrl: 'https://smartposapi.brositecom.com',
  //apiBaseUrl: 'https://suprabathamrestaurantapi.brositecom.com',

  //apiBaseUrl: 'https://krishnasweetsapi.brositecom.com',
  //apiBaseUrl: 'https://amitieapi.brositecom.com',
  //apiBaseUrl: 'http://192.168.10.249:5153',



  paymentBackendUrl: 'https://bonelike-ungraded-undated.ngrok-free.dev',

  r2PublicBaseUrl: 'https://pub-07d2fd14235948a2a44c4340a3e56cb9.r2.dev',

  aiBackendUrl: '',

  merchantUpiId: 'karthi343kn@okicici',

  merchantName: 'BrosITSolution',

  tenantOrgId: '1',       // TODO: Read from JWT claim (OID) after auth is implemented
  tenantEntityId: '1',    // TODO: Read from JWT claim (EID) after auth is implemented

  enablePhysicalKOTPrinting: true,
};
