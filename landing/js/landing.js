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
            }, { threshold: 0.05 });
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


/* ==========================================================================
   Interactive 3D Floating Icon Orbs + Stop-to-Explain Popovers (Right Hero)
   ========================================================================== */
(function initHero3DFloatingObjects() {
    const stage = document.getElementById('hero3dStage');
    if (!stage) return;
    const nodes = Array.from(stage.querySelectorAll('.hero-3d-orb'));
    if (!nodes.length) return;

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const seeds = [
        { rx: 0.16, ry: 0.14, vx: 20,  vy: 15,  phase: 0.0, amp: 10, depth: 26 },
        { rx: 0.68, ry: 0.20, vx: -17, vy: 18,  phase: 1.3, amp: 11, depth: 18 },
        { rx: 0.24, ry: 0.48, vx: 18,  vy: -14, phase: 2.6, amp: 10, depth: 24 },
        { rx: 0.72, ry: 0.56, vx: -19, vy: -16, phase: 4.0, amp: 11, depth: 28 },
        { rx: 0.42, ry: 0.78, vx: 16,  vy: -17, phase: 5.2, amp: 9,  depth: 20 },
    ];

    let stageW = stage.clientWidth || 560;
    let stageH = stage.clientHeight || 540;

    const items = nodes.map((el, i) => {
        const s = seeds[i % seeds.length];
        const size = 68;
        return {
            el,
            btn: el.querySelector('.hero-3d-btn'),
            x: Math.max(12, Math.min(stageW - size - 12, s.rx * stageW)),
            y: Math.max(12, Math.min(stageH - size - 12, s.ry * stageH)),
            vx: s.vx,
            vy: s.vy,
            w: size,
            h: size,
            phase: s.phase,
            amp: s.amp,
            depth: s.depth,
            pinned: false,
        };
    });

    function syncOpenState(it) {
        it.el.classList.toggle('is-open', it.pinned);
        // Flip popover to the left if orb is on the right half so it never clips off-screen
        it.el.classList.toggle('pop-left', it.x > stageW * 0.44);
    }

    function measure() {
        stageW = stage.clientWidth || 560;
        stageH = stage.clientHeight || 540;
        items.forEach((it) => {
            it.x = Math.max(12, Math.min(Math.max(12, stageW - it.w - 12), it.x));
            it.y = Math.max(12, Math.min(Math.max(12, stageH - it.h - 12), it.y));
            syncOpenState(it);
        });
    }

    window.addEventListener('resize', measure, { passive: true });

    items.forEach((it) => {
        it.btn?.addEventListener('click', (e) => {
            e.stopPropagation();
            const willPin = !it.pinned;
            items.forEach((other) => {
                other.pinned = false;
                syncOpenState(other);
            });
            it.pinned = willPin;
            syncOpenState(it);
        });
        // Smooth scroll for anchor links inside popover
        it.el.querySelectorAll('a[href^="#"]').forEach((link) => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const target = document.querySelector(link.getAttribute('href'));
                it.pinned = false;
                syncOpenState(it);
                if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        });
    });

    // Clicking anywhere outside releases any pinned orb back into gentle float
    document.addEventListener('click', (e) => {
        if (e.target.closest('.hero-3d-orb')) return;
        items.forEach((it) => {
            if (it.pinned) {
                it.pinned = false;
                syncOpenState(it);
            }
        });
    });

    function paintItem(it, t) {
        const stopped = it.pinned;
        const bobY = (prefersReduced || stopped) ? 0 : Math.sin(t * 1.45 + it.phase) * it.amp;
        const rotY = (prefersReduced || stopped) ? 0 : Math.sin(t * 0.95 + it.phase) * 14;
        const rotX = (prefersReduced || stopped) ? 0 : Math.cos(t * 0.85 + it.phase) * 10;
        const rotZ = (prefersReduced || stopped) ? 0 : Math.sin(t * 0.6 + it.phase) * 4;
        const tz = stopped ? it.depth + 32 : it.depth + Math.sin(t * 1.1 + it.phase) * 8;
        const sc = stopped ? 1.06 : 1;
        it.el.style.transform =
            `translate3d(${it.x.toFixed(1)}px, ${(it.y + bobY).toFixed(1)}px, ${tz.toFixed(1)}px) ` +
            `rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) rotateZ(${rotZ.toFixed(1)}deg) scale(${sc})`;
    }

    if (prefersReduced) {
        items.forEach((it) => paintItem(it, 0));
        return;
    }

    let last = performance.now();
    function tick(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const t = now / 1000;

        if (stageW > 120 && stageH > 120) {
            for (let i = 0; i < items.length; i++) {
                const it = items[i];
                if (!it.pinned) {
                    it.x += it.vx * dt;
                    it.y += it.vy * dt;

                    const minX = 12;
                    const maxX = Math.max(minX, stageW - it.w - 12);
                    const minY = 14;
                    const maxY = Math.max(minY, stageH - it.h - 14);

                    if (it.x <= minX) { it.x = minX; it.vx = Math.abs(it.vx); }
                    else if (it.x >= maxX) { it.x = maxX; it.vx = -Math.abs(it.vx); }

                    if (it.y <= minY) { it.y = minY; it.vy = Math.abs(it.vy); }
                    else if (it.y >= maxY) { it.y = maxY; it.vy = -Math.abs(it.vy); }
                }
            }

            // Soft elastic collision separation so orbs bounce gently off each other
            for (let i = 0; i < items.length; i++) {
                for (let j = i + 1; j < items.length; j++) {
                    const a = items[i];
                    const b = items[j];
                    const dx = (b.x + b.w / 2) - (a.x + a.w / 2);
                    const dy = (b.y + b.h / 2) - (a.y + a.h / 2);
                    const minDist = a.w + 22;
                    const dist = Math.hypot(dx, dy) || 1;
                    if (dist < minDist) {
                        const overlap = (minDist - dist) * 0.5;
                        const nx = dx / dist;
                        const ny = dy / dist;
                        if (!a.pinned) {
                            a.x -= nx * overlap;
                            a.y -= ny * overlap;
                            a.vx = -nx * Math.max(15, Math.abs(a.vx));
                            a.vy = -ny * Math.max(14, Math.abs(a.vy));
                        }
                        if (!b.pinned) {
                            b.x += nx * overlap;
                            b.y += ny * overlap;
                            b.vx = nx * Math.max(15, Math.abs(b.vx));
                            b.vy = ny * Math.max(14, Math.abs(b.vy));
                        }
                    }
                }
            }
        }

        for (let i = 0; i < items.length; i++) {
            paintItem(items[i], t);
        }
        requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);
})();
