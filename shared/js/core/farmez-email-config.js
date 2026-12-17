/**
 * FarmEZ EmailJS configuration (capstone / demo).
 *
 * Used for email verification OTPs (auth/js/otp-verification.js) and admin
 * verification notices (shared/js/core/farmez-email-notifications.js).
 *
 * Real emails start sending as soon as the three keys below are filled in.
 * The verification code is never shown on the registration screen.
 *
 * Setup (free tier, 200 emails/month, no credit card):
 * 1. Create an account at https://www.emailjs.com/
 * 2. Email Services > Add New Service > Gmail, then connect your inbox.
 *    Copy the Service ID.
 * 3. Email Templates > Create New Template. Set the recipient field to
 *    {{to_email}}, the subject to {{subject}}, and the body to {{message}}.
 *    Copy the Template ID.
 * 4. Account > General > copy your Public Key.
 * 5. Paste all three below and save. Nothing else needs changing.
 *
 * Template variables FarmEZ sends:
 *   to_email, to_name, subject, message, account_type, status_label, from_name
 */
window.FarmEZEmailConfig = {
  enabled: true,

  /** Force simulation even when keys are present (useful for dry runs). */
  demoMode: false,

  publicKey: 'YOUR_EMAILJS_PUBLIC_KEY',
  serviceId: 'YOUR_EMAILJS_SERVICE_ID',
  templateId: 'YOUR_EMAILJS_TEMPLATE_ID',
  fromName: 'FarmEZ',
};
