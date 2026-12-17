/**
 * Extracted controller for admin/login.html
 */
import { staffLogin, friendlyAuthError } from '../../shared/js/services/firebase-staff-login.js?v=20261217r';

FarmEZSession.noteEnded();

    const adminEmail = document.getElementById('adminEmail');
    const adminPassword = document.getElementById('adminPassword');
    const loginBtn = document.getElementById('loginBtn');
    const loginForm = document.getElementById('loginForm');
    const emailError = document.getElementById('emailError');
    const passwordError = document.getElementById('passwordError');
    const statusMsg = document.getElementById('statusMsg');

    function showStatus(msg, isError) {
        statusMsg.style.display = 'block';
        statusMsg.style.background = isError ? '#fde8e8' : '#e8f5e9';
        statusMsg.style.color = isError ? '#c62828' : '#2e7d32';
        statusMsg.textContent = msg;
    }

    function showToast(message, isError) {
        const existing = document.querySelector('.toast-notification');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.className = 'toast-notification' + (isError ? ' error' : '');
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);
    }

    function validateLogin() {
        let ok = true;
        emailError.classList.remove('show');
        passwordError.classList.remove('show');
        if (!adminEmail.value.trim() || !/^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(adminEmail.value.trim())) {
            emailError.classList.add('show'); ok = false;
        }
        if (!adminPassword.value) {
            passwordError.classList.add('show'); ok = false;
        }
        return ok;
    }

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!validateLogin()) return;

        loginBtn.disabled = true;
        loginBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Verifying...';
        showStatus('Signing in to Firebase...', false);

        try {
            // This page always opens the verification dashboard (admin/dashboard.html)
            const data = await staffLogin(adminEmail.value.trim(), adminPassword.value, null);
            if (data.role !== 'admin' && data.role !== 'super_admin') {
                throw Object.assign(new Error('This account is not a staff admin.'), { code: 'farmez/wrong-role' });
            }
            persistAdminSession(data.user, adminEmail.value.trim());
            localStorage.setItem('farmez_role', data.role);
            showStatus('Login successful! Opening Admin Dashboard...', false);
            showToast('Login successful.');
            setTimeout(() => { window.location.replace('dashboard.html'); }, 700);
        } catch (err) {
            const msg = friendlyAuthError(err);
            showStatus(msg, true);
            showToast(msg, true);
            loginBtn.disabled = false;
            loginBtn.innerHTML = 'SIGN IN <i class="fas fa-arrow-right"></i>';
        }
    });

    adminEmail.addEventListener('input', () => emailError.classList.remove('show'));
    adminPassword.addEventListener('input', () => passwordError.classList.remove('show'));

    const existing = parseAdminSession();
    const hasAdminToken = window.FarmEZSession && typeof FarmEZSession.hasValidToken === 'function' && FarmEZSession.hasValidToken('admin');
    const endedReason = window.location.search && window.location.search.indexOf('ended=') !== -1;
    if (!endedReason && existing && existing.role === 'admin' && hasAdminToken) {
        // Only auto-forward matching Admin sessions with a valid Firebase Auth token
        window.location.href = 'dashboard.html';
    } else if (!endedReason && existing && existing.role === 'super_admin' && hasAdminToken) {
        showStatus(
            'You are logged in as Super Admin. Sign in below to open verification, or go to Super Admin / clear session.',
            false
        );
        const note = document.createElement('div');
        note.className = 'portal-note';
        note.style.marginTop = '10px';
        note.innerHTML =
            '<a href="dashboard.html" style="color:#1b7b44;font-weight:700;">Open Admin Dashboard</a>' +
            ' · <a href="../super-admin/dashboard.html" style="color:#1b7b44;font-weight:700;">Super Admin</a>' +
            ' · <a href="#" id="clearStaffSessionLink" style="color:#c62828;font-weight:700;">Sign out &amp; stay here</a>';
        statusMsg.parentNode.insertBefore(note, statusMsg.nextSibling);
        document.getElementById('clearStaffSessionLink')?.addEventListener('click', (e) => {
            e.preventDefault();
            clearAdminSession();
            if (localStorage.getItem('farmez_agency_logged_in') === 'true') localStorage.setItem('farmez_role', 'agency');
            else if (localStorage.getItem('farmez_logged_in') === 'true') localStorage.setItem('farmez_role', 'client');
            else localStorage.removeItem('farmez_role');
            window.location.reload();
        });
    } else {
        showStatus('Ready. Sign in with the admin account a super admin created for you.', false);
    }
