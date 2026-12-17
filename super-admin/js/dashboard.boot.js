/**
 * Extracted controller for super-admin/dashboard.html
 */
const session = requireAdminAuth(['super_admin']);
    if (!session) throw new Error('Unauthorized');

    fillAdminHeader(session);
    bindAdminLogout('#logoutBtn a');
    bindAdminLogout('#adminUserMenuLogout');

    const userDropdown = document.getElementById('userDropdown');
    const userAvatarBtn = document.getElementById('adminUserAvatar');
    userAvatarBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = userDropdown?.classList.toggle('open');
      userAvatarBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.getElementById('adminUserMenuLogout')?.addEventListener('click', () => {
      userDropdown?.classList.remove('open');
      userAvatarBtn?.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#userMenu')) {
        userDropdown?.classList.remove('open');
        userAvatarBtn?.setAttribute('aria-expanded', 'false');
      }
    });

    document.getElementById('settingsName').value = session.name || 'Super Admin';
    document.getElementById('settingsEmail').value = session.email || 'superadmin@gmail.com';

    if (location.protocol === 'file:') {
      document.getElementById('loadStatus').textContent = 'Run "node server.js" and open http://localhost:8000/super-admin/dashboard.html.';
      document.getElementById('loadStatus').className = 'load-status show error';
    }

    SuperAdminPortal.init(session);
