/**
 * Extracted controller for agency/login.html
 */
(function () {
FarmEZSession.noteEnded();

function canAutoResumeAgency() {
    if (window.location.search && window.location.search.indexOf('ended=') !== -1) return false;
    if (typeof isAgencyLoggedIn !== 'function' || !isAgencyLoggedIn()) return false;
    if (!window.FarmEZSession || typeof FarmEZSession.hasValidToken !== 'function' || !FarmEZSession.hasValidToken('agency')) return false;
    return true;
}

if (canAutoResumeAgency()) {
        var signedInAgency = typeof parseStoredAgency === 'function' ? parseStoredAgency() : null;
        var agencyDest = typeof getAgencyDashboardUrl === 'function'
            ? getAgencyDashboardUrl(signedInAgency && signedInAgency.status, signedInAgency && signedInAgency.is_verified)
            : 'dashboard.html';
        window.location.replace(agencyDest);
    }
    window.addEventListener('farmez-auth-resume', function () {
        if (!canAutoResumeAgency()) return;
        var resumedAgency = typeof parseStoredAgency === 'function' ? parseStoredAgency() : null;
        var resumedDest = typeof getAgencyDashboardUrl === 'function'
            ? getAgencyDashboardUrl(resumedAgency && resumedAgency.status, resumedAgency && resumedAgency.is_verified)
            : 'dashboard.html';
        window.location.replace(resumedDest);
    });

const agencyEmail = document.getElementById('agencyEmail');
    const agencyPassword = document.getElementById('agencyPassword');
    const loginBtn = document.getElementById('loginBtn');
    const loginForm = document.getElementById('loginForm');
    if (!loginForm || !agencyEmail || !agencyPassword) return;
    const emailError = document.getElementById('loginEmailError') || document.getElementById('emailError');
    const passwordError = document.getElementById('loginPasswordError') || document.getElementById('passwordError');
    const forgotPasswordLink = document.getElementById('forgotPasswordLink');
    const registerAgencyLink = document.getElementById('registerAgencyLink');

    function showToast(message, isError = false) {
        const existingToast = document.querySelector('.toast-notification');
        if (existingToast) existingToast.remove();
        const toast = document.createElement('div');
        toast.className = 'toast-notification' + (isError ? ' error' : '');
        toast.innerHTML = isError ? `<i class="fas fa-exclamation-circle"></i> ${message}` : `<i class="fas fa-check-circle"></i> ${message}`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3500);
    }

    function hideErrors() {
        emailError.classList.remove('show');
        passwordError.classList.remove('show');
    }

    function validateLogin() {
        let isValid = true;
        hideErrors();
        const email = agencyEmail.value.trim();
        if (!email || !/^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(email)) {
            emailError.classList.add('show');
            isValid = false;
        }
        if (!agencyPassword.value) {
            passwordError.classList.add('show');
            isValid = false;
        }
        return isValid;
    }

    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!validateLogin()) return;

        loginBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Verifying...';
        loginBtn.disabled = true;

        const selectedRole = (window.FarmEZAuthSplit && typeof window.FarmEZAuthSplit.getRole === 'function')
            ? window.FarmEZAuthSplit.getRole()
            : 'agency';
        farmezAPI.login(agencyEmail.value.trim(), agencyPassword.value, selectedRole)
        .then(data => {
            const resolvedRole = (data && data.user && data.user.role) || (data && data.role) || '';
            if (data.success && data.user && resolvedRole === 'agency') {
                persistAgencySession(data.user, agencyEmail.value.trim());
                try { sessionStorage.setItem('farmez_just_logged_in_agency', '1'); } catch (e) {}
                const dest = typeof getAgencyDashboardUrl === 'function'
                  ? getAgencyDashboardUrl(data.user.status, data.user.is_verified)
                  : 'pending.html';
                showToast(dest.indexOf('dashboard') !== -1
                  ? 'Login successful! Opening your agency portal...'
                  : 'Login successful! Your agency is pending admin verification...');
                window.location.replace(dest);
            } else if (data.success && data.user && resolvedRole === 'client') {
                persistClientSession(data.user, agencyEmail.value.trim());
                try { sessionStorage.setItem('farmez_just_logged_in_client', '1'); } catch (e) {}
                const dest = typeof getClientDashboardUrl === 'function'
                  ? getClientDashboardUrl(data.user.status, data.user.is_verified)
                  : '../client/dashboard.html';
                showToast('Login successful! Opening your client portal...');
                window.location.replace(dest);
            } else {
                showToast(data.message || 'Invalid email or password.', true);
                loginBtn.disabled = false;
                loginBtn.innerHTML = 'Sign In <i class="fas fa-arrow-right"></i>';
            }
        })
        .catch((err) => {
            const msg = (err && err.message) ? err.message : 'Login failed. Please try again.';
            showToast(msg, true);
            loginBtn.disabled = false;
            loginBtn.innerHTML = 'Sign In <i class="fas fa-arrow-right"></i>';
        });
    });

    if (registerAgencyLink) {
        registerAgencyLink.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.FarmEZAuthSplit && typeof window.FarmEZAuthSplit.setMode === 'function') {
                window.FarmEZAuthSplit.setMode('register', { focus: true });
                return;
            }
            window.location.href = 'register.html';
        });
    }

    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', (e) => {
            e.preventDefault();
            const email = agencyEmail.value.trim();
            window.location.href = 'forgot-password.html' + (email ? `?email=${encodeURIComponent(email)}` : '');
        });
    }

    agencyEmail.addEventListener('input', () => emailError?.classList.remove('show'));
    agencyPassword.addEventListener('input', () => passwordError?.classList.remove('show'));
})();
