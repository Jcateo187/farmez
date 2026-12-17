/**
 * Extracted controller for index.html
 */
const modal = document.getElementById('loginModal');
        const getStartedBtn = document.getElementById('getStartedBtn');
        const closeModalBtn = document.getElementById('closeModalBtn');
        const confirmBtn = document.getElementById('confirmLoginBtn');
        const loginFeedback = document.getElementById('loginFeedback');
        const roleCards = document.querySelectorAll('.role-option-card');
        let selectedRoleValue = null;

        function clearSelected() {
            roleCards.forEach(card => card.classList.remove('selected'));
        }

        roleCards.forEach(card => {
            card.addEventListener('click', () => {
                clearSelected();
                card.classList.add('selected');
                selectedRoleValue = card.getAttribute('data-role');
                confirmBtn.disabled = false;
                loginFeedback.innerHTML = '<i class="fas fa-check-circle"></i> Selected: ' +
                    (card.querySelector('.role-name-large')?.innerText || '');
            });
        });

        function openLoginModal() {
            clearSelected();
            selectedRoleValue = null;
            confirmBtn.disabled = true;
            loginFeedback.innerHTML = '';
            modal.classList.add('active');
        }

        function closeModal() {
            modal.classList.remove('active');
        }

        closeModalBtn?.addEventListener('click', closeModal);
        getStartedBtn?.addEventListener('click', openLoginModal);
        document.querySelectorAll('.open-login').forEach((link) => {
            link.addEventListener('click', (event) => {
                event.preventDefault();
                openLoginModal();
            });
        });
        const stepTrack = document.getElementById('stepTrack');
        const stepFill = document.getElementById('stepLineFill');
        const stepItems = Array.from(document.querySelectorAll('.step-item'));
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        function paintSteps() {
            if (!stepTrack) return;
            if (reduceMotion) {
                stepItems.forEach((item) => item.classList.add('in'));
                if (stepFill) stepFill.style.height = '100%';
                return;
            }
            const trackRect = stepTrack.getBoundingClientRect();
            const start = window.innerHeight * 0.72;
            const traveled = start - trackRect.top;
            const range = Math.max(trackRect.height - window.innerHeight * 0.25, 1);
            const progress = Math.min(1, Math.max(0, traveled / range));
            if (stepFill) stepFill.style.height = (progress * 100) + '%';
            stepItems.forEach((item) => {
                item.classList.toggle('in', item.getBoundingClientRect().top < window.innerHeight * 0.78);
            });
        }
        paintSteps();
        window.addEventListener('scroll', paintSteps, { passive: true });
        window.addEventListener('resize', paintSteps);

        const detailCards = document.querySelectorAll('#roles .role-card, #work .work-card');
        if (reduceMotion) {
            detailCards.forEach((card) => card.classList.add('in'));
        } else if ('IntersectionObserver' in window) {
            const detailWatch = new IntersectionObserver((entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    entry.target.classList.add('in');
                    detailWatch.unobserve(entry.target);
                });
            }, { threshold: 0.35 });
            detailCards.forEach((card) => detailWatch.observe(card));
        } else {
            detailCards.forEach((card) => card.classList.add('in'));
        }
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        confirmBtn?.addEventListener('click', () => {
            if (!selectedRoleValue) {
                loginFeedback.innerHTML = '<i class="fas fa-exclamation-circle"></i> Please select a role.';
                return;
            }
            confirmBtn.disabled = true;
            if (selectedRoleValue === 'client') {
                loginFeedback.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Redirecting to client login...';
                setTimeout(() => { window.location.href = 'client/login.html'; }, 600);
            } else {
                loginFeedback.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Redirecting to agency login...';
                setTimeout(() => { window.location.href = 'agency/login.html'; }, 600);
            }
        });

        document.querySelector('.agency-register-btn')?.addEventListener('click', () => {
            window.location.href = 'agency/register.html';
        });
        document.querySelector('.post-request-btn')?.addEventListener('click', () => {
            window.location.href = 'client/register.html';
        });

// Never auto-redirect off the landing page. If a REAL verified Firebase Auth token is active,
// offer a non-intrusive "Open Dashboard" shortcut next to the Log in button.
window.addEventListener('farmez-auth-resume', async function () {
    const api = window.farmezAPI;
    if (!api || typeof api.verifyAuthToken !== 'function') return;
    try {
        const res = await api.verifyAuthToken();
        if (!res || !res.valid || !res.role) return;
        const headerActions = document.querySelector('.header-actions');
        if (!headerActions || document.getElementById('continueDashboardLink')) return;
        const dest = (typeof window.FarmEZApp?.getDashboardUrlForRole === 'function')
            ? window.FarmEZApp.getDashboardUrlForRole(res.role)
            : '';
        if (!dest) return;
        const link = document.createElement('a');
        link.id = 'continueDashboardLink';
        link.className = 'btn btn-line';
        link.href = dest;
        link.textContent = 'Open Dashboard';
        headerActions.insertBefore(link, headerActions.firstChild);
    } catch (e) { /* stay on landing page */ }
});
