/**
 * Shared controller for the FarmEZ forgot-password pages.
 *
 * Email only, three steps on one card:
 *   1. identify  — account email
 *   2. code      — verification code from that email
 *   3. password  — set the new password
 *
 * Both Forgot_Password_Client.html and Forgot_Password_Agency.html call
 * initForgotPassword() with their role and login page.
 */
import {
  completePasswordReset,
  friendlyResetError,
  isResetEmail,
  sendResetPasswordEmail,
  verifyResetPasswordCode
} from "../../shared/js/services/firebase-password-service.js?v=20261110a";

export function initForgotPassword({ loginPage }) {
  const el = (id) => document.getElementById(id);

  const steps = {
    identify: el("stepIdentify"),
    code: el("stepCode"),
    password: el("stepPassword")
  };

  const identifyForm = el("identifyForm");
  const identifier = el("identifier");
  const identifierError = el("identifierError");
  const sendBtn = el("sendCodeBtn");

  const codeForm = el("codeForm");
  const codeInput = el("otpInput");
  const codeError = el("otpError");
  const verifyBtn = el("verifyOtpBtn");
  const resendBtn = el("resendOtpBtn");
  const changeMethodBtn = el("changeMethodBtn");
  const countdownEl = el("otpCountdown");
  const sentMsgEl = el("otpSentMsg");
  const destinationEl = el("otpDestination");
  const statusBadge = el("otpStatusBadge");

  const passwordForm = el("passwordForm");
  const newPassword = el("newPassword");
  const confirmPassword = el("confirmPassword");
  const passwordError = el("passwordError");
  const confirmError = el("confirmError");
  const resetBtn = el("resetBtn");

  const statusMsg = el("statusMsg");
  const subtitle = el("authSub");

  let accountEmail = "";
  let oobCode = "";
  let countdownTimer = null;

  const SUBTITLES = {
    identify: "Enter your account email. FarmEZ will email you a verification code.",
    code: "Enter the verification code from that email.",
    password: "Code confirmed. Choose your new password."
  };

  function showStep(name) {
    Object.entries(steps).forEach(([key, node]) => {
      if (node) node.hidden = key !== name;
    });
    if (subtitle) subtitle.textContent = SUBTITLES[name];
    hideStatus();
  }

  function showStatus(msg, isError) {
    if (!statusMsg) return;
    statusMsg.style.display = "block";
    statusMsg.style.background = isError ? "#fde8e8" : "#e8f5e9";
    statusMsg.style.color = isError ? "#c62828" : "#2e7d32";
    statusMsg.textContent = msg;
  }

  function hideStatus() {
    if (statusMsg) statusMsg.style.display = "none";
  }

  function showFieldError(node, message) {
    if (!node) return;
    if (message) node.textContent = message;
    node.classList.add("show");
  }

  function clearFieldErrors() {
    [identifierError, codeError, passwordError, confirmError].forEach((n) => {
      if (n) n.classList.remove("show");
    });
  }

  function setBadge(state) {
    if (!statusBadge) return;
    statusBadge.classList.remove("otp-pending", "otp-verified");
    if (state === "verified") {
      statusBadge.textContent = "Code Verified";
      statusBadge.classList.add("otp-verified");
    } else {
      statusBadge.textContent = "Code Pending";
      statusBadge.classList.add("otp-pending");
    }
  }

  function maskEmail(email) {
    const [name, domain] = String(email || "").split("@");
    if (!domain) return email;
    const head = name.slice(0, 2);
    return `${head}${"•".repeat(Math.max(2, name.length - 2))}@${domain}`;
  }

  function stopCountdown() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = null;
    if (countdownEl) countdownEl.textContent = "";
    if (resendBtn) {
      resendBtn.disabled = false;
      resendBtn.classList.remove("disabled");
    }
  }

  function startCountdown() {
    let remaining = 60;
    if (resendBtn) {
      resendBtn.disabled = true;
      resendBtn.classList.add("disabled");
    }
    const tick = () => {
      if (countdownEl) countdownEl.textContent = `Resend available in ${remaining}s`;
      if (remaining <= 0) return stopCountdown();
      remaining -= 1;
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  function showCodeStep(isResend) {
    if (destinationEl) destinationEl.textContent = maskEmail(accountEmail);
    if (sentMsgEl) {
      sentMsgEl.textContent = isResend
        ? "We sent a new verification code to"
        : "We sent a verification code to";
    }
    setBadge("pending");
    showStep("code");
    startCountdown();
    if (codeInput) codeInput.focus();
  }

  async function sendCode(isResend) {
    const value = identifier ? identifier.value.trim() : "";
    clearFieldErrors();
    if (!isResetEmail(value)) {
      showFieldError(identifierError, "Enter the email on your FarmEZ account.");
      return;
    }

    const button = isResend ? resendBtn : sendBtn;
    const original = button ? button.innerHTML : "";
    if (button) {
      button.disabled = true;
      if (!isResend) button.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Sending...';
    }

    try {
      await sendResetPasswordEmail(value);
      accountEmail = value.toLowerCase();
      oobCode = "";
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.innerHTML = 'Send verification code <i class="fas fa-paper-plane"></i>';
      }
      showCodeStep(isResend);
      showStatus("If that email is registered, the verification code is on the way.", false);
    } catch (err) {
      showStatus(friendlyResetError(err), true);
      if (button) {
        button.disabled = false;
        button.innerHTML = original;
      }
      if (isResend) stopCountdown();
    }
  }

  async function verify() {
    clearFieldErrors();
    const entered = codeInput ? codeInput.value.trim() : "";
    if (!entered) {
      showFieldError(codeError, "Enter the verification code from the email.");
      return;
    }

    verifyBtn.disabled = true;
    const original = verifyBtn.innerHTML;
    verifyBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Verifying...';

    try {
      const result = await verifyResetPasswordCode(entered);
      if (accountEmail && result.email && result.email !== accountEmail) {
        showFieldError(codeError, "That code was sent to a different email.");
        return;
      }
      oobCode = result.oobCode;
      if (!accountEmail) accountEmail = result.email;
      stopCountdown();
      setBadge("verified");
      showStep("password");
      if (newPassword) newPassword.focus();
    } catch (err) {
      showFieldError(codeError, friendlyResetError(err));
    } finally {
      verifyBtn.disabled = false;
      verifyBtn.innerHTML = original;
    }
  }

  async function savePassword() {
    clearFieldErrors();
    const pass = newPassword.value;
    const confirm = confirmPassword.value;
    let ok = true;

    if (!pass || pass.length < 6) {
      showFieldError(passwordError, "Password must be at least 6 characters.");
      ok = false;
    }
    if (pass !== confirm) {
      showFieldError(confirmError, "Passwords do not match.");
      ok = false;
    }
    if (!ok) return;

    resetBtn.disabled = true;
    resetBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Saving...';
    showStatus("Updating your password...", false);

    try {
      await completePasswordReset({ oobCode, newPassword: pass });
      showStatus("Password updated. You can now sign in with your new password.", false);
      resetBtn.innerHTML = 'Password Saved <i class="fas fa-check"></i>';
      setTimeout(() => { window.location.href = loginPage; }, 1200);
    } catch (err) {
      showStatus(friendlyResetError(err), true);
      resetBtn.disabled = false;
      resetBtn.innerHTML = 'Save New Password <i class="fas fa-check"></i>';
    }
  }

  identifyForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendCode(false);
  });

  codeForm.addEventListener("submit", (e) => {
    e.preventDefault();
    verify();
  });

  passwordForm.addEventListener("submit", (e) => {
    e.preventDefault();
    savePassword();
  });

  if (codeInput) {
    codeInput.addEventListener("input", () => {
      const raw = codeInput.value;
      if (/oobCode|https?:/i.test(raw)) codeInput.value = raw.trim();
      if (codeError) codeError.classList.remove("show");
    });
  }

  if (resendBtn) {
    resendBtn.addEventListener("click", (e) => {
      e.preventDefault();
      if (resendBtn.disabled) return;
      sendCode(true);
    });
  }

  if (changeMethodBtn) {
    changeMethodBtn.addEventListener("click", (e) => {
      e.preventDefault();
      stopCountdown();
      oobCode = "";
      if (codeInput) codeInput.value = "";
      showStep("identify");
      if (identifier) identifier.focus();
    });
  }

  const params = new URLSearchParams(location.search);
  if (params.get("email") && identifier) {
    identifier.value = params.get("email");
    accountEmail = params.get("email").trim().toLowerCase();
  }

  const arrivedCode = params.get("oobCode");
  if (arrivedCode && params.get("mode") === "resetPassword") {
    if (codeInput) codeInput.value = arrivedCode;
    showStep("code");
    verify();
    return;
  }

  showStep("identify");
}
