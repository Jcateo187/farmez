/**
 * FarmEZ — Email OTP verification for client and agency registration.
 * A 6-digit code is emailed to the address on the form. The code is never
 * shown on the registration screen.
 */
(function (global) {
    'use strict';

    var RESEND_SECONDS = 30;

    function codeLength() {
        var configured = global.FarmEZOtpConfig && global.FarmEZOtpConfig.codeLength;
        var length = Number(configured) || 6;
        if (length < 4) return 4;
        if (length > 8) return 8;
        return length;
    }

    function randomCode() {
        var length = codeLength();
        var max = Math.pow(10, length);
        var n = 0;
        if (global.crypto && global.crypto.getRandomValues) {
            var buf = new Uint32Array(1);
            global.crypto.getRandomValues(buf);
            n = buf[0] % max;
        } else {
            n = Math.floor(Math.random() * max);
        }
        return String(n).padStart(length, '0');
    }

    function FarmEZOtpFlow(options) {
        this.options = options || {};
        this.state = 'idle'; // idle | pending | verified
        this.pendingCode = '';
        this.pendingEmail = '';
        this.verifiedEmail = '';
        this.pendingExpires = 0;
        this.attempts = 0;
        this.countdownTimer = null;
        this.countdownRemaining = 0;
        this._bindElements();
        this._bindEvents();
    }

    FarmEZOtpFlow.prototype._bindElements = function () {
        var o = this.options;
        this.stepInfo = o.stepInfo;
        this.stepReview = o.stepReview || null;
        this.stepOtp = o.stepOtp;
        this.stepDocuments = o.stepDocuments;
        this.continueBtn = o.continueBtn;
        this.confirmReviewBtn = document.getElementById(o.confirmReviewBtnId || 'confirmReviewBtn');
        this.editReviewBtn = document.getElementById(o.editReviewBtnId || 'editReviewBtn');
        this.emailInput = o.emailInput || document.getElementById('email');
        this.passwordInput = o.passwordInput || document.getElementById('password');
        this.openEmailLink = document.getElementById(o.openEmailLinkId || 'openEmailLink');
        this.otpInput = document.getElementById(o.otpInputId || 'otpInput');
        this.otpError = document.getElementById(o.otpErrorId || 'otpError');
        this.verifyBtn = document.getElementById(o.verifyBtnId || 'verifyOtpBtn');
        this.resendBtn = document.getElementById(o.resendBtnId || 'resendOtpBtn');
        this.backBtn = document.getElementById(o.otpBackBtnId || 'otpBackBtn');
        this.countdownEl = document.getElementById(o.countdownId || 'otpCountdown');
        this.sentMsgEl = document.getElementById(o.sentMsgId || 'otpSentMsg');
        this.phoneDisplayEl = document.getElementById(o.phoneDisplayId || 'otpPhoneDisplay');
        this.statusBadge = document.getElementById(o.statusBadgeId || 'otpStatusBadge');
        this.subtitleEl = o.subtitleEl || document.querySelector('.reg-sub');
    };

    FarmEZOtpFlow.prototype._bindEvents = function () {
        var self = this;

        if (this.continueBtn) {
            this.continueBtn.addEventListener('click', function (e) {
                e.preventDefault();
                if (!self._step1Valid()) return;
                if (self.stepReview) self.showReviewStep();
                else self.showOtpStep();
            });
        }

        if (this.confirmReviewBtn) {
            this.confirmReviewBtn.addEventListener('click', function (e) {
                e.preventDefault();
                if (!self._step1Valid()) {
                    self.showInfoStep();
                    return;
                }
                self.showOtpStep();
            });
        }

        if (this.editReviewBtn) {
            this.editReviewBtn.addEventListener('click', function (e) {
                e.preventDefault();
                self.showInfoStep();
            });
        }

        if (this.verifyBtn) {
            this.verifyBtn.addEventListener('click', function (e) {
                e.preventDefault();
                self.verifyOtp();
            });
        }

        if (this.otpInput) {
            this.otpInput.addEventListener('input', function () {
                var raw = self.otpInput.value;
                if (/oobCode|https?:/i.test(raw)) self.otpInput.value = raw.trim();
                else self.otpInput.value = raw.replace(/\D/g, '').slice(0, codeLength());
                if (self.otpError) self.otpError.classList.remove('show');
            });
            this.otpInput.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    self.verifyOtp();
                }
            });
        }

        if (this.resendBtn) {
            this.resendBtn.addEventListener('click', function (e) {
                e.preventDefault();
                if (self.resendBtn.disabled) return;
                self.sendEmailOtp(true);
            });
        }

        if (this.backBtn) {
            this.backBtn.addEventListener('click', function (e) {
                e.preventDefault();
                self.showInfoStep();
            });
        }

    };

    function sameEmail(a, b) {
        return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    }

    FarmEZOtpFlow.prototype._setStepVisible = function (step) {
        var steps = [
            { el: this.stepInfo, name: 'info' },
            { el: this.stepReview, name: 'review' },
            { el: this.stepOtp, name: 'otp' },
            { el: this.stepDocuments, name: 'documents' }
        ];
        steps.forEach(function (s) {
            if (!s.el) return;
            if (s.name === step) {
                s.el.hidden = false;
                s.el.classList.add('reg-step-active');
            } else {
                s.el.hidden = true;
                s.el.classList.remove('reg-step-active');
            }
        });
        var stepNumber = { info: 1, review: 1, otp: 2, documents: 3 }[step] || 1;
        document.querySelectorAll('#regStepper li').forEach(function (item) {
            var number = Number(item.getAttribute('data-reg-step'));
            item.classList.toggle('is-current', number === stepNumber);
            item.classList.toggle('is-done', number < stepNumber);
        });
    };

    FarmEZOtpFlow.prototype._updateStatusBadge = function () {
        if (!this.statusBadge) return;
        this.statusBadge.classList.remove('otp-pending', 'otp-verified');
        if (this.state === 'verified') {
            this.statusBadge.textContent = 'OTP Verified';
            this.statusBadge.classList.add('otp-verified');
        } else if (this.state === 'pending') {
            this.statusBadge.textContent = 'OTP Pending';
            this.statusBadge.classList.add('otp-pending');
        }
    };

    FarmEZOtpFlow.prototype._getEmailValue = function () {
        return this.emailInput ? this.emailInput.value.trim() : '';
    };

    FarmEZOtpFlow.prototype._whenApiReady = function () {
        var tries = 0;
        return new Promise(function (resolve) {
            (function look() {
                if (global.farmezAPI && typeof global.farmezAPI.sendRegistrationVerification === 'function') {
                    resolve(global.farmezAPI);
                    return;
                }
                tries += 1;
                if (tries > 25) {
                    resolve(global.farmezAPI || null);
                    return;
                }
                setTimeout(look, 200);
            })();
        });
    };

    function otpStorageKey() {
        return 'farmez_reg_email_otp';
    }

    function rememberCode(email, code) {
        var minutes = (global.FarmEZOtpConfig && global.FarmEZOtpConfig.expiryMinutes) || 10;
        var payload = {
            email: String(email || '').trim().toLowerCase(),
            code: code,
            exp: Date.now() + minutes * 60 * 1000
        };
        try { sessionStorage.setItem(otpStorageKey(), JSON.stringify(payload)); } catch (e) { /* ignore */ }
        return payload;
    }

    function rememberedCode() {
        try { return JSON.parse(sessionStorage.getItem(otpStorageKey()) || 'null'); } catch (e) { return null; }
    }

    function forgetCode() {
        try { sessionStorage.removeItem(otpStorageKey()); } catch (e) { /* ignore */ }
    }

    function parseEntry(raw) {
        var value = String(raw || '').trim();
        var fromLink = value.match(/[?&]oobCode=([^&#\s]+)/i);
        if (fromLink) {
            try { return { kind: 'oob', value: decodeURIComponent(fromLink[1]) }; }
            catch (e) { return { kind: 'oob', value: fromLink[1] }; }
        }
        if (value.length > 12) return { kind: 'oob', value: value };
        return { kind: 'otp', value: value.replace(/\D/g, '') };
    }

    FarmEZOtpFlow.prototype.sendEmailOtp = function (isResend) {
        var self = this;
        var email = this._getEmailValue();
        var password = this.passwordInput ? this.passwordInput.value : '';
        var code = randomCode();
        this.pendingCode = '';
        this.pendingEmail = '';
        this.pendingExpires = 0;
        this.attempts = 0;
        this.state = 'pending';
        this._updateStatusBadge();
        if (this.otpInput) this.otpInput.maxLength = 500;
        if (this.otpError) this.otpError.classList.remove('show');

        return this._whenApiReady().then(function (api) {
            if (!api || typeof api.sendRegistrationVerification !== 'function') {
                self.pendingCode = '';
                self._showOtpError('Email service is still loading. Wait a moment, then press Resend email.');
                return null;
            }
            var displayName = '';
            if (typeof self.options.recipientName === 'function') displayName = self.options.recipientName() || '';
            return api.sendRegistrationVerification({ email: email, password: password, displayName: displayName, code: code });
        }).then(function (result) {
            if (!result) return;
            if (!result.ok) {
                self.pendingCode = '';
                forgetCode();
                self._showOtpError('The verification email could not be sent. Please try again.');
                self._startCountdown();
                return;
            }
            if (result.alreadyVerified) {
                self.pendingCode = '';
                self.verifiedEmail = email;
                forgetCode();
                self.state = 'verified';
                self._updateStatusBadge();
                if (typeof self.options.onOtpSuccess === 'function') self.options.onOtpSuccess();
                self.showDocumentsStep();
                return;
            }
            self.pendingCode = code;
            self.pendingEmail = email;
            var saved = rememberCode(email, code);
            self.pendingExpires = saved.exp;
            if (self.verifyBtn) {
                self.verifyBtn.innerHTML = '<i class="fas fa-check-circle"></i> Verify code';
            }
            if (self.otpInput) self.otpInput.focus();
            self._startCountdown();
        }).catch(function (err) {
            self.pendingCode = '';
            forgetCode();
            self._showOtpError((err && err.message) || 'The verification email could not be sent. Please try again.');
            self._startCountdown();
        });
    };

    FarmEZOtpFlow.prototype._startCountdown = function () {
        var self = this;
        this._clearCountdown();
        this.countdownRemaining = RESEND_SECONDS;
        if (this.resendBtn) {
            this.resendBtn.disabled = true;
            this.resendBtn.classList.add('disabled');
        }
        this._tickCountdown();
        this.countdownTimer = setInterval(function () {
            self.countdownRemaining -= 1;
            if (self.countdownRemaining <= 0) {
                self._clearCountdown();
                if (self.resendBtn) {
                    self.resendBtn.disabled = false;
                    self.resendBtn.classList.remove('disabled');
                }
                if (self.countdownEl) self.countdownEl.textContent = '';
            } else {
                self._tickCountdown();
            }
        }, 1000);
    };

    FarmEZOtpFlow.prototype._tickCountdown = function () {
        if (this.countdownEl) {
            this.countdownEl.textContent = 'Resend available in ' + this.countdownRemaining + 's';
        }
    };

    FarmEZOtpFlow.prototype._clearCountdown = function () {
        if (this.countdownTimer) {
            clearInterval(this.countdownTimer);
            this.countdownTimer = null;
        }
    };

    FarmEZOtpFlow.prototype.showInfoStep = function () {
        this.state = 'idle';
        this._updateStatusBadge();
        this._clearCountdown();
        this.pendingCode = '';
        if (this.otpInput) this.otpInput.value = '';
        if (this.otpError) this.otpError.classList.remove('show');
        this._setStepVisible('info');
        if (this.subtitleEl && this.options.defaultSubtitle) {
            this.subtitleEl.textContent = this.options.defaultSubtitle;
        }
        if (typeof this.options.onShowInfo === 'function') {
            this.options.onShowInfo();
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    FarmEZOtpFlow.prototype._step1Valid = function () {
        if (typeof this.options.validateStep1 !== 'function') return true;
        if (this.options.validateStep1()) return true;
        var firstError = document.querySelector('.reg-step-info .error-msg.show, #regStep1 .error-msg.show');
        if (firstError) {
            firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return false;
    };

    FarmEZOtpFlow.prototype.showReviewStep = function () {
        if (!this._step1Valid()) {
            this._setStepVisible('info');
            return;
        }
        if (!this.stepReview) {
            this.showOtpStep();
            return;
        }
        if (typeof this.options.fillReview === 'function') {
            this.options.fillReview();
        }
        this._setStepVisible('review');
        if (this.subtitleEl) {
            this.subtitleEl.textContent = 'Review your details before verification';
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    FarmEZOtpFlow.prototype.showOtpStep = function () {
        if (!this._step1Valid()) {
            this._setStepVisible('info');
            return;
        }
        this._setStepVisible('otp');
        if (this.subtitleEl) {
            this.subtitleEl.textContent = 'Verify your email to continue';
        }
        this.sendEmailOtp(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    FarmEZOtpFlow.prototype.showDocumentsStep = function () {
        this._setStepVisible('documents');
        if (this.subtitleEl && this.options.documentsSubtitle) {
            this.subtitleEl.textContent = this.options.documentsSubtitle;
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (typeof this.options.onVerified === 'function') {
            this.options.onVerified();
        }
    };

    FarmEZOtpFlow.prototype._showOtpError = function (message) {
        if (!this.otpError) return;
        this.otpError.textContent = message;
        this.otpError.classList.add('show');
    };

    FarmEZOtpFlow.prototype._markVerified = function () {
        this.state = 'verified';
        this.verifiedEmail = this._getEmailValue().trim().toLowerCase();
        this.pendingCode = '';
        this.pendingEmail = '';
        forgetCode();
        this._updateStatusBadge();
        this._clearCountdown();
        if (this.otpError) this.otpError.classList.remove('show');
        if (typeof this.options.onOtpSuccess === 'function') this.options.onOtpSuccess();
        this.showDocumentsStep();
    };

    FarmEZOtpFlow.prototype.verifyOtp = function () {
        var self = this;
        var api = global.farmezAPI;
        var formEmail = self._getEmailValue();
        var parsed = parseEntry(self.otpInput && self.otpInput.value);
        var stored = rememberedCode();
        var issuedFor = self.pendingEmail || (stored && stored.email) || '';
        var expected = '';
        if (!issuedFor || sameEmail(issuedFor, formEmail)) {
            expected = self.pendingCode || (stored && stored.code) || '';
        }
        var expires = self.pendingExpires || (stored && stored.exp) || 0;

        if (parsed.kind === 'otp' && parsed.value) {
            if (issuedFor && !sameEmail(issuedFor, formEmail)) {
                self._showOtpError('That code was sent to ' + issuedFor + '. Press Resend email to send a new code to ' + formEmail + '.');
                return;
            }
            if (!expected) {
                self._showOtpError('Send the email first, then enter the code from that message.');
                return;
            }
            if (expires && Date.now() > expires) {
                self._showOtpError('That code has expired. Press Resend email and use the new code.');
                return;
            }
            if (parsed.value !== expected) {
                self.attempts += 1;
                var maxAttempts = (global.FarmEZOtpConfig && global.FarmEZOtpConfig.maxAttempts) || 5;
                if (self.attempts >= maxAttempts) {
                    self.pendingCode = '';
                    forgetCode();
                    self._showOtpError('Too many wrong codes. Press Resend email to get a new one.');
                    return;
                }
                self._showOtpError('That code does not match the FarmEZ email.');
                return;
            }
            self._markVerified();
            return;
        }

        if (parsed.kind === 'oob') {
            if (!api || typeof api.applyRegistrationActionCode !== 'function') {
                self._showOtpError('Email check is still loading. Wait a moment, then try again.');
                return;
            }
            if (self.verifyBtn) self.verifyBtn.disabled = true;
            Promise.resolve(api.applyRegistrationActionCode(parsed.value, formEmail)).then(function () {
                self._markVerified();
            }).catch(function (err) {
                self._showOtpError((err && err.message) || 'That code was not accepted.');
            }).finally(function () {
                if (self.verifyBtn) self.verifyBtn.disabled = false;
            });
            return;
        }

        if (!api || typeof api.confirmRegistrationEmail !== 'function') {
            self._showOtpError('Enter the 6-digit code from the email.');
            return;
        }
        if (self.verifyBtn) self.verifyBtn.disabled = true;
        Promise.resolve(api.confirmRegistrationEmail(formEmail)).then(function () {
            self._markVerified();
        }).catch(function (err) {
            self._showOtpError((err && err.message) || 'Enter the 6-digit code from the email, then try again.');
        }).finally(function () {
            if (self.verifyBtn) self.verifyBtn.disabled = false;
        });
    };

    FarmEZOtpFlow.prototype.isVerified = function () {
        return this.state === 'verified' && sameEmail(this.verifiedEmail, this._getEmailValue());
    };

    FarmEZOtpFlow.prototype.reset = function () {
        this.state = 'idle';
        this.pendingCode = '';
        this._clearCountdown();
        this._updateStatusBadge();
        if (this.otpInput) this.otpInput.value = '';
        if (this.otpError) this.otpError.classList.remove('show');
    };

    global.FarmEZOtpVerification = {
        create: function (options) {
            return new FarmEZOtpFlow(options);
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
