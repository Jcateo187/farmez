/**
 * Pending-account UI on verified dashboards (when features are locked).
 */
(function (global) {
  'use strict';

  function bindResubmitForm(options) {
    var form = document.getElementById(options.formId);
    if (!form || form.dataset.ready === '1') return;
    form.dataset.ready = '1';

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!options.userId) {
        if (typeof Swal !== 'undefined') Swal.fire('Session expired', 'Please log in again.', 'warning');
        return;
      }

      var btn = document.getElementById(options.submitBtnId);
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Uploading...';
      }

      var idFile = document.getElementById(options.idInputId);
      var idFileObj = idFile && idFile.files[0] ? idFile.files[0] : null;
      var clearanceFileObj = null;
      if (options.clearanceInputId) {
        var clearanceFile2 = document.getElementById(options.clearanceInputId);
        clearanceFileObj = clearanceFile2 && clearanceFile2.files[0] ? clearanceFile2.files[0] : null;
      }
      var docs = {};
      if (idFileObj) docs.idDocument = idFileObj;
      if (clearanceFileObj) docs.clearanceDocument = clearanceFileObj;

      farmezAPI.resubmitDocuments(options.userId, options.role, docs)
        .then(function () {
          if (global.FarmEZEmailNotifications && options.userEmail) {
            global.FarmEZEmailNotifications.notifyApplicationStatusChange({
              email: options.userEmail,
              name: options.userName || 'FarmEZ Applicant',
              accountType: options.role,
              status: 'pending_review',
            });
          }
          options.onSuccess();
          if (typeof Swal !== 'undefined') Swal.fire('Submitted', 'Documents re-submitted.', 'success');
        })
        .catch(function (err) {
          if (typeof Swal !== 'undefined') Swal.fire('Error', err.message || 'Could not upload documents.', 'error');
        })
        .finally(function () {
          if (btn) {
            btn.disabled = false;
            btn.innerHTML = options.submitBtnHtml || '<i class="fas fa-upload"></i> Re-submit Documents';
          }
        });
    });
  }

  function initPendingPortal(config) {
    var user = config.getUser();
    if (!user) return;

    var userId = user.id;
    var accountStatus = typeof normalizeAccountStatus === 'function'
      ? normalizeAccountStatus(user.status, user.is_verified)
      : 'pending';
    var rejectionReason = null;

    var panel = document.getElementById('accountPendingPanel');
    if (panel) panel.style.display = 'block';

    var banner = document.getElementById('verificationBanner');
    if (banner) banner.style.display = 'none';

    function applyStatusBanner(reason) {
      if (reason !== undefined) rejectionReason = reason;
      if (typeof applyApplicationStatusUI === 'function') {
        applyApplicationStatusUI({
          status: accountStatus,
          rejectionReason: rejectionReason,
          roleLabel: config.roleLabel,
          badgeEl: document.getElementById('statusBadge'),
          welcomeBanner: null,
          welcomeSubtitle: document.getElementById('welcomeSubtitle'),
          resubmitPanel: document.getElementById('rejectedPanel'),
          failedPanel: document.getElementById(config.failedPanelId),
          chatPanel: document.getElementById('applicationChatPanel'),
          resubmitForm: document.getElementById(config.resubmitFormId),
        });
      }
    }

    function updateProgressUI() {
      var progressText = document.getElementById('verificationProgressText');
      var progressBar = document.getElementById('verificationProgressBar');
      var pct = accountStatus === 'needs_resubmission' ? 40 : 50;
      if (progressText) progressText.textContent = pct + '% Complete';
      if (progressBar) progressBar.style.width = pct + '%';

      var reviewIcon = document.getElementById('clientStepReviewIcon') || document.getElementById('iconStep3');
      var reviewStatus = document.getElementById('clientStepReviewStatus') || document.getElementById('statusStep3');
      if (accountStatus === 'needs_resubmission') {
        if (reviewIcon) {
          reviewIcon.className = 'step-icon waiting';
          reviewIcon.innerHTML = '<i class="fas fa-redo"></i>';
        }
        if (reviewStatus) {
          reviewStatus.textContent = 'Re-submit';
          reviewStatus.style.color = '#c0392b';
        }
      } else if (accountStatus === 'application_failed') {
        if (reviewIcon) {
          reviewIcon.className = 'step-icon waiting';
          reviewIcon.innerHTML = '<i class="fas fa-ban"></i>';
        }
        if (reviewStatus) {
          reviewStatus.textContent = 'Failed';
          reviewStatus.style.color = '#6c3483';
        }
      }
    }

    applyStatusBanner();
    updateProgressUI();

    if (accountStatus === 'needs_resubmission' || accountStatus === 'application_failed') {
      if (typeof notifyApplicationDeclined === 'function') {
        notifyApplicationDeclined(config.role, rejectionReason, accountStatus);
      }
    }

    if (accountStatus === 'approved') {
      config.persistUser(Object.assign({}, user, { status: 'approved', is_verified: true }));
      var verifiedPage = config.role === 'agency' ? 'Agency_Verified_Dashboard.html' : 'Client_Verified_Dashboard.html';
      window.location.replace(verifiedPage);
      return;
    }

    if (userId && typeof initApplicationChat === 'function' && (typeof canChatWithAdmin !== 'function' || canChatWithAdmin(accountStatus))) {
      initApplicationChat(config.role, userId);
    }

    if (userId && typeof farmezAPI !== 'undefined') {
      var pollStatus = function () {
        farmezAPI.checkStatus(userId, config.role)
          .then(function (data) {
            if (data) {
              accountStatus = typeof normalizeAccountStatus === 'function'
                ? normalizeAccountStatus(data.status, data.is_verified)
                : accountStatus;
              if (accountStatus === 'approved') {
                config.persistUser(Object.assign({}, user, { status: 'approved', is_verified: true }));
                var dest = config.role === 'agency' ? 'Agency_Verified_Dashboard.html' : 'Client_Verified_Dashboard.html';
                window.location.replace(dest);
                return;
              }
              applyStatusBanner(data.rejection_reason);
              updateProgressUI();
              if (userId && typeof initApplicationChat === 'function' && (typeof canChatWithAdmin !== 'function' || canChatWithAdmin(accountStatus))) {
                initApplicationChat(config.role, userId);
              }
            }
          })
          .catch(function () {
            applyStatusBanner();
            updateProgressUI();
          });
      };
      pollStatus();
      setInterval(pollStatus, 12000);
    }

    bindResubmitForm({
      formId: config.resubmitFormId,
      submitBtnId: config.submitBtnId,
      idInputId: 'resubmitIdUpload',
      clearanceInputId: config.clearanceInputId || null,
      userId: userId,
      role: config.role,
      userEmail: user.email || '',
      userName: user.name || user.agencyName || '',
      submitBtnHtml: config.submitBtnHtml,
      onSuccess: function () {
        accountStatus = 'pending';
        rejectionReason = null;
        var updated = Object.assign({}, user, { status: 'pending', is_verified: 0 });
        config.persistUser(updated);
        applyStatusBanner(null);
        updateProgressUI();
      },
    });
  }

  function initClientPending() {
    initPendingPortal({
      role: 'client',
      roleLabel: 'client',
      failedPanelId: 'clientFailedPanel',
      resubmitFormId: 'clientResubmitForm',
      submitBtnId: 'clientResubmitBtn',
      submitBtnHtml: '<i class="fas fa-upload"></i> Re-submit Documents',
      getUser: function () {
        return typeof parseStoredClient === 'function' ? parseStoredClient() : null;
      },
      persistUser: function (updated) {
        if (typeof persistClientSession === 'function') persistClientSession(updated, updated.email);
        else localStorage.setItem('farmez_user', JSON.stringify(updated));
      },
    });
  }

  function initAgencyPending() {
    initPendingPortal({
      role: 'agency',
      roleLabel: 'agency',
      failedPanelId: 'agencyFailedPanel',
      resubmitFormId: 'agencyResubmitForm',
      submitBtnId: 'agencyResubmitBtn',
      submitBtnHtml: '<i class="fas fa-upload"></i> Re-submit Documents',
      getUser: function () {
        return typeof parseStoredAgency === 'function' ? parseStoredAgency() : null;
      },
      persistUser: function (updated) {
        if (typeof persistAgencySession === 'function') persistAgencySession(updated, updated.email);
        else {
          localStorage.setItem('farmez_agency', JSON.stringify(updated));
          localStorage.setItem('farmez_current_agency', JSON.stringify(updated));
        }
      },
    });
  }

  function init(options) {
    options = options || {};
    if (options.isApproved) return;
    if (options.role === 'agency') initAgencyPending();
    else initClientPending();
  }

  global.FarmEZPendingPortal = { init: init };
})(typeof window !== 'undefined' ? window : globalThis);
