/**
 * FarmEZ password-reset verification configuration (capstone / demo).
 *
 * Email codes reuse window.FarmEZEmailConfig (see js/farmez-email-config.js).
 * SMS codes need one of the modes below.
 *
 * SMS setup options
 * ----------------
 * smsMode: 'semaphore'   <-- current setting
 *   Sends through api/send_sms_code.php (Semaphore, a Philippine gateway).
 *   Chosen over Firebase because it needs no credit card and no Blaze plan.
 *   Setup:
 *     1. Register at https://semaphore.co and copy your API key.
 *     2. Add it to db.local.php:  define('SEMAPHORE_API_KEY', 'your-key');
 *     3. Load prepaid credits (roughly PHP 0.50-1.00 per SMS).
 *   Until step 2 is done this automatically behaves like 'demo', so the
 *   reset flow keeps working and the code is shown on screen.
 *
 * smsMode: 'demo'
 *   No SMS is sent. The code is shown on the page so the flow can be
 *   demonstrated without any provider account.
 *
 * smsMode: 'firebase'
 *   Uses Firebase phone authentication to send the SMS and verify the code.
 *   Requires, in the Firebase console:
 *     1. Blaze (pay-as-you-go) plan with a billing account attached.
 *        Phone auth is NOT available on the free Spark plan.
 *     2. Authentication > Sign-in method > Phone enabled.
 *     3. Authentication > Settings > Authorized domains includes localhost.
 *   Cost: first 10 SMS per day are free, then about $0.16 per SMS to
 *   Philippine numbers.
 */
window.FarmEZOtpConfig = {
  /** Turn the whole code-verification step off (falls back to nothing). */
  enabled: true,

  /** 'demo' | 'firebase' | 'semaphore' */
  smsMode: 'semaphore',

  /** Digits in a FarmEZ-generated code (email and demo SMS). */
  codeLength: 6,

  /** How long a code stays valid. */
  expiryMinutes: 10,

  /** Seconds a user must wait before requesting another code. */
  resendCooldownSeconds: 60,

  /** Wrong-code entries allowed before the code is burned. */
  maxAttempts: 5,

  /** Default country calling code used to normalize local numbers (PH). */
  defaultCountryCode: '+63',

  /** Endpoint used when smsMode is 'semaphore'. */
  semaphoreEndpoint: 'api/send_sms_code.php',
};
