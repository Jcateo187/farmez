/**
 * Frontend email notifications for FarmEZ application verification (demo / capstone).
 * Uses EmailJS when configured; otherwise simulates delivery for local demos.
 */
(function (global) {
  'use strict';

  var LOG_KEY = 'farmez_email_log';

  var TEMPLATES = {
    pending_review: {
      subject: 'FarmEZ Application Received — Pending Review',
      body: 'Your FarmEZ application has been received and is pending review. Our team will verify your documents within 24–48 hours.',
    },
    approved: {
      subject: 'FarmEZ Application Approved',
      body: 'Your FarmEZ application has been approved. You may now access the platform.',
    },
    rejected: {
      subject: 'FarmEZ Application Declined',
      body: 'Your FarmEZ application has been rejected. Please review your submitted requirements.',
    },
    needs_resubmission: {
      subject: 'FarmEZ Application — Re-submission Required',
      body: 'Your application requires additional or corrected documents. Please resubmit within 7 days.',
    },
    expired: {
      subject: 'FarmEZ Application Expired',
      body: 'Your application has expired due to inactivity.',
    },
    application_failed: {
      subject: 'FarmEZ Application Unsuccessful',
      body: 'Your FarmEZ application could not be approved after review. Please contact FarmEZ support if you need assistance.',
    },
  };

  function cfg() {
    return global.FarmEZEmailConfig || { enabled: true, demoMode: true };
  }

  function normalizeStatus(status) {
    var s = String(status || '').toLowerCase().trim();
    if (s === 'approved') return 'approved';
    if (s === 'needs_resubmission') return 'needs_resubmission';
    if (s === 'rejected') return 'rejected';
    if (s === 'application_failed') return 'application_failed';
    if (s === 'expired') return 'expired';
    if (s === 'pending' || s === 'pending review' || s === 'pending_review') return 'pending_review';
    return 'pending_review';
  }

  function statusLabel(key) {
    var labels = {
      pending_review: 'Pending Review',
      approved: 'Approved',
      rejected: 'Rejected',
      needs_resubmission: 'Needs Re-submission',
      expired: 'Expired',
      application_failed: 'Application Failed',
    };
    return labels[key] || key;
  }

  function getTemplate(statusKey) {
    return TEMPLATES[statusKey] || TEMPLATES.pending_review;
  }

  function appendReason(body, reason) {
    if (!reason || !String(reason).trim()) return body;
    return body + '\n\nAdmin note: ' + String(reason).trim();
  }

  function logEmail(entry) {
    try {
      var list = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      list.unshift(entry);
      localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(0, 50)));
    } catch (e) { /* ignore */ }
  }

  function isEmailJsReady(config) {
    return !config.demoMode
      && config.publicKey
      && config.serviceId
      && config.templateId
      && config.publicKey !== 'YOUR_EMAILJS_PUBLIC_KEY'
      && config.serviceId !== 'YOUR_EMAILJS_SERVICE_ID'
      && config.templateId !== 'YOUR_EMAILJS_TEMPLATE_ID'
      && typeof global.emailjs !== 'undefined';
  }

  function loadEmailJs() {
    return new Promise(function (resolve, reject) {
      if (typeof global.emailjs !== 'undefined') {
        resolve(global.emailjs);
        return;
      }
      var script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/emailjs-com/3.2.0/email.min.js';
      script.onload = function () { resolve(global.emailjs); };
      script.onerror = function () { reject(new Error('EmailJS library failed to load')); };
      document.head.appendChild(script);
    });
  }

  function simulateSend(payload) {
    return new Promise(function (resolve) {
      setTimeout(function () {
        logEmail(Object.assign({ simulated: true, sentAt: new Date().toISOString() }, payload));
        if (typeof console !== 'undefined' && console.info) {
          console.info('[FarmEZ Email Demo]', payload.subject, '→', payload.to_email);
        }
        resolve({ ok: true, simulated: true });
      }, 350);
    });
  }

  function sendViaEmailJs(config, payload) {
    return loadEmailJs().then(function (emailjs) {
      emailjs.init(config.publicKey);
      return emailjs.send(config.serviceId, config.templateId, {
        to_email: payload.to_email,
        to_name: payload.to_name,
        subject: payload.subject,
        message: payload.message,
        account_type: payload.account_type,
        status_label: payload.status_label,
        from_name: config.fromName || 'FarmEZ',
      });
    }).then(function () {
      logEmail(Object.assign({ simulated: false, sentAt: new Date().toISOString() }, payload));
      return { ok: true, simulated: false };
    });
  }

  /**
   * @param {{ email: string, name?: string, accountType: 'client'|'agency', status: string, reason?: string }} options
   */
  function notifyApplicationStatusChange(options) {
    var config = cfg();
    if (!config.enabled) {
      return Promise.resolve({ ok: false, skipped: true });
    }

    var email = String(options.email || '').trim();
    if (!email) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'missing_email' });
    }

    var statusKey = normalizeStatus(options.status);
    var template = getTemplate(statusKey);
    var name = String(options.name || 'FarmEZ Applicant').trim();
    var accountType = options.accountType === 'agency' ? 'agency' : 'client';

    var payload = {
      to_email: email,
      to_name: name,
      account_type: accountType,
      status: statusKey,
      status_label: statusLabel(statusKey),
      subject: template.subject,
      message: appendReason(template.body, options.reason),
    };

    if (isEmailJsReady(config)) {
      return sendViaEmailJs(config, payload).catch(function (err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[FarmEZ Email] EmailJS failed, falling back to demo simulation.', err);
        }
        return simulateSend(payload);
      });
    }

    return simulateSend(payload);
  }

  /**
   * Sends the registration verification code to the applicant's email.
   * @param {{ email: string, name?: string, code: string, accountType: 'client'|'agency' }} options
   */
  function sendRegistrationCode(options) {
    var config = cfg();
    var email = String(options.email || '').trim();
    var code = String(options.code || '').trim();
    var name = String(options.name || 'FarmEZ Applicant').trim();
    var accountType = options.accountType === 'agency' ? 'agency' : 'client';
    var minutes = (global.FarmEZOtpConfig && global.FarmEZOtpConfig.expiryMinutes) || 10;
    if (!email || !code) {
      return Promise.resolve({ ok: false, skipped: true, simulated: true });
    }
    var payload = {
      to_email: email,
      to_name: name,
      account_type: accountType,
      status_label: 'Email Verification',
      subject: 'Your FarmEZ verification code',
      message: 'Your FarmEZ verification code is ' + code + '.\n\nIt expires in ' + minutes + ' minutes. If you did not start a FarmEZ registration, you can ignore this email.',
    };
    if (!config.enabled) {
      return Promise.resolve({ ok: false, skipped: true, simulated: true });
    }
    if (isEmailJsReady(config)) {
      return sendViaEmailJs(config, payload).catch(function (err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[FarmEZ Email] EmailJS failed, falling back to demo simulation.', err);
        }
        return simulateSend(payload);
      });
    }
    return simulateSend(payload);
  }

  global.FarmEZEmailNotifications = {
    notifyApplicationStatusChange: notifyApplicationStatusChange,
    sendRegistrationCode: sendRegistrationCode,
    normalizeStatus: normalizeStatus,
    getTemplate: getTemplate,
    getLog: function () {
      try {
        return JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      } catch (e) {
        return [];
      }
    },
  };
})(typeof window !== 'undefined' ? window : this);
