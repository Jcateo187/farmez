/**
 * FarmEZ Email OTP Verification Configuration
 * Uses free email verification codes via window.FarmEZEmailConfig (Firebase + EmailJS).
 * SMS / phone-number OTP is disabled.
 */
window.FarmEZOtpConfig = {
  /** Keep email verification active. */
  enabled: true,

  /** Email-only verification (SMS disabled). */
  channel: 'email',
  smsEnabled: false,
  smsMode: 'demo',

  /** Digits in a FarmEZ-generated email code. */
  codeLength: 6,

  /** How long a code stays valid. */
  expiryMinutes: 10,

  /** Seconds a user must wait before requesting another code. */
  resendCooldownSeconds: 60,

  /** Wrong-code entries allowed before the code is burned. */
  maxAttempts: 5,

  /** Default country calling code used only for contact number formatting (PH). */
  defaultCountryCode: '+63',
};
