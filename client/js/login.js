/**
 * Extracted controller for client/login.html
 */
FarmEZSession.noteEnded();

function canAutoResumeClient() {
    if (window.location.search && window.location.search.indexOf('ended=') !== -1) return false;
    if (typeof isClientLoggedIn !== 'function' || !isClientLoggedIn()) return false;
    if (!window.FarmEZSession || typeof FarmEZSession.hasValidToken !== 'function' || !FarmEZSession.hasValidToken('client')) return false;
    return true;
}

if (canAutoResumeClient()) {
        var signedInClient = typeof parseStoredClient === 'function' ? parseStoredClient() : null;
        var clientDest = typeof getClientDashboardUrl === 'function'
            ? getClientDashboardUrl(signedInClient && signedInClient.status, signedInClient && signedInClient.is_verified)
            : 'dashboard.html';
        window.location.replace(clientDest);
    }
    window.addEventListener('farmez-auth-resume', function () {
        if (!canAutoResumeClient()) return;
        var resumedClient = typeof parseStoredClient === 'function' ? parseStoredClient() : null;
        var resumedDest = typeof getClientDashboardUrl === 'function'
            ? getClientDashboardUrl(resumedClient && resumedClient.status, resumedClient && resumedClient.is_verified)
            : 'dashboard.html';
        window.location.replace(resumedDest);
    });

const clientEmail = document.getElementById('clientEmail');
    const clientPassword = document.getElementById('clientPassword');
    const loginBtn = document.getElementById('loginBtn');
    const loginForm = document.getElementById('loginForm');
    const emailError = document.getElementById('emailError');
    const passwordError = document.getElementById('passwordError');
    const createAccountLink = document.getElementById('createAccountLink');
    const forgotPasswordLink = document.getElementById('forgotPasswordLink');

    function showToast(message, isError = false) {
        const existingToast = document.querySelector('.toast-notification');
        if (existingToast) existingToast.remove();
        const toast = document.createElement('div');
        toast.className = 'toast-notification' + (isError ? ' error' : '');
        toast.innerHTML = isError ? `<i class="fas fa-exclamation-circle"></i> ${message}` : `<i class="fas fa-check-circle"></i> ${message}`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3000);
    }

    function hideErrors() {
        emailError.classList.remove('show');
        passwordError.classList.remove('show');
    }

    function validateLogin() {
        let isValid = true;
        hideErrors();
        const email = clientEmail.value.trim();
        if (!email || !/^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(email)) {
            emailError.classList.add('show');
            isValid = false;
        }
        if (!clientPassword.value) {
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

        farmezAPI.login(clientEmail.value.trim(), clientPassword.value, 'client')
        .then(data => {
            if (data.success && data.user && data.user.role === 'agency') {
                persistAgencySession(data.user, clientEmail.value.trim());
                const dest = typeof getAgencyDashboardUrl === 'function'
                  ? getAgencyDashboardUrl(data.user.status, data.user.is_verified)
                  : '../agency/dashboard.html';
                showToast('This email is an agency account. Opening the agency portal...');
                window.location.replace(dest);
            } else if (data.success && data.user && data.user.role === 'client') {
                persistClientSession(data.user, clientEmail.value.trim());
                try { sessionStorage.setItem('farmez_just_logged_in_client', '1'); } catch (e) {}
                const dest = typeof getClientDashboardUrl === 'function'
                  ? getClientDashboardUrl(data.user.status, data.user.is_verified)
                  : 'pending.html';
                showToast(dest.indexOf('Verified') !== -1
                  ? 'Login successful! Opening your client portal...'
                  : 'Login successful! Your account is pending admin verification...');
                window.location.replace(dest);
            } else {
                showToast(data.message || 'Invalid email or password.', true);
                loginBtn.disabled = false;
                loginBtn.innerHTML = 'SIGN IN TO PORTAL <i class="fas fa-arrow-right"></i>';
            }
        })
        .catch((err) => {
            const msg = (err && err.message) ? err.message : 'Login failed. Please try again.';
            showToast(msg, true);
            loginBtn.disabled = false;
            loginBtn.innerHTML = 'SIGN IN TO PORTAL <i class="fas fa-arrow-right"></i>';
        });
    });

    createAccountLink.addEventListener('click', (e) => {
        e.preventDefault();
        window.location.href = 'register.html';
    });

    forgotPasswordLink.addEventListener('click', (e) => {
        e.preventDefault();
        const email = clientEmail.value.trim();
        window.location.href = 'forgot-password.html' + (email ? `?email=${encodeURIComponent(email)}` : '');
    });

    clientEmail.addEventListener('input', () => emailError.classList.remove('show'));
    clientPassword.addEventListener('input', () => passwordError.classList.remove('show'));
