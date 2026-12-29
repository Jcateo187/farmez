/**
 * Extracted controller for agency/register.html
 */
if (window.FarmEZLaborTypes) {
            FarmEZLaborTypes.renderJobTypeCheckboxes(document.getElementById('agencyJobTypes'));
        }

        // File upload handlers
        const idUploadInput = document.getElementById('idUpload');
        const idFileName = document.getElementById('idFileName');
        let idFile = null;

        const ALLOWED_UPLOAD_EXT = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'heic'];
        const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

        function isAllowedUploadFile(file) {
            if (!file) return false;
            const ext = (file.name.split('.').pop() || '').toLowerCase();
            const extOk = ALLOWED_UPLOAD_EXT.includes(ext);
            const mimeOk = !file.type
                || file.type.startsWith('image/')
                || file.type === 'application/pdf'
                || file.type === 'application/x-pdf';
            return (extOk || mimeOk) && file.size > 0 && file.size <= MAX_UPLOAD_BYTES;
        }

        function assignFileToInput(input, file) {
            const dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
        }

        function handleFileSelection(input, displayEl, errorId, setter) {
            input.addEventListener('change', () => {
                if (input.files.length === 0) {
                    setter(null);
                    displayEl.innerText = 'No file chosen';
                    displayEl.style.color = '#6b8c7a';
                    return;
                }
                const file = input.files[0];
                if (isAllowedUploadFile(file)) {
                    setter(file);
                    displayEl.innerText = `✅ ${file.name}`;
                    displayEl.style.color = '#1f7b3e';
                    document.getElementById(errorId).classList.remove('show');
                } else {
                    setter(null);
                    input.value = '';
                    displayEl.innerText = '❌ Invalid file (use PDF, PNG, JPG, max 5MB)';
                    displayEl.style.color = '#d9534f';
                    document.getElementById(errorId).classList.add('show');
                }
            });
        }

        function bindDropZone(zoneEl, input, displayEl, errorId, setter) {
            zoneEl.addEventListener('dragover', (e) => {
                e.preventDefault();
                zoneEl.style.borderColor = '#1f7b3e';
                zoneEl.style.background = '#eef6ea';
            });
            zoneEl.addEventListener('dragleave', () => {
                zoneEl.style.borderColor = '#c2dbc8';
                zoneEl.style.background = '#fbfef9';
            });
            zoneEl.addEventListener('drop', (e) => {
                e.preventDefault();
                zoneEl.style.borderColor = '#c2dbc8';
                zoneEl.style.background = '#fbfef9';
                if (e.dataTransfer.files.length > 0) {
                    const file = e.dataTransfer.files[0];
                    assignFileToInput(input, file);
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        }

        handleFileSelection(idUploadInput, idFileName, 'idError', (f) => { idFile = f; });
        bindDropZone(document.getElementById('uploadIdArea'), idUploadInput, idFileName, 'idError', (f) => { idFile = f; });

        // Show toast
        function showToast(message, isError = false) {
            const toast = document.createElement('div');
            toast.className = 'toast-notification';
            if (isError) toast.classList.add('error');
            toast.innerHTML = isError ? `<i class="fas fa-exclamation-circle"></i> ${message}` : `<i class="fas fa-check-circle"></i> ${message}`;
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 3500);
        }

        // Validation — step 1: account details (before OTP)
        function validateStep1() {
            let isValid = true;

            const agencyName = document.getElementById('agencyName').value.trim();
            if (!agencyName) {
                document.getElementById('nameError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('nameError').classList.remove('show');
            }

            const phone = document.getElementById('contactNumber').value.trim();
            const phoneDigits = phone.replace(/\D/g, '');
            if (!phoneDigits || phoneDigits.length !== 10 || !phoneDigits.startsWith('9')) {
                document.getElementById('phoneError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('phoneError').classList.remove('show');
            }

            const email = document.getElementById('email').value.trim();
            const emailPattern = /^[^\s@]+@([^\s@]+\.)+[^\s@]+$/;
            if (!email || !emailPattern.test(email)) {
                document.getElementById('emailError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('emailError').classList.remove('show');
            }

            const password = document.getElementById('password').value;
            if (!password || password.length < 6) {
                document.getElementById('passwordError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('passwordError').classList.remove('show');
            }

            const jobs = window.FarmEZLaborTypes
                ? FarmEZLaborTypes.getSelectedJobTypes(document.getElementById('agencyJobTypes'))
                : [];
            if (jobs.length === 0) {
                document.getElementById('jobError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('jobError').classList.remove('show');
            }

            const lat = document.getElementById('latitude').value;
            const lng = document.getElementById('longitude').value;
            if (!lat || !lng) {
                document.getElementById('mapError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('mapError').classList.remove('show');
            }

            return isValid;
        }

        // Validation — step 2: documents (after OTP)
        function validateStep2() {
            let isValid = true;

            idFile = idFile || (idUploadInput.files[0] && isAllowedUploadFile(idUploadInput.files[0]) ? idUploadInput.files[0] : null);

            if (!idFile) {
                document.getElementById('idError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('idError').classList.remove('show');
            }

            const termsCheck = document.getElementById('termsCheckbox');
            if (!termsCheck || !termsCheck.checked) {
                document.getElementById('termsError').classList.add('show');
                isValid = false;
            } else {
                document.getElementById('termsError').classList.remove('show');
            }

            return isValid;
        }

        function validateForm() {
            return validateStep1() && validateStep2();
        }

        // Registration submit - redirect to pending.html
        const registerBtn = document.getElementById('registerBtn');
        const registrationForm = document.getElementById('registrationForm');

        function handleAgencyRegister(e) {
            if (e) e.preventDefault();

            if (!agencyOtpFlow.isVerified()) {
                showToast('Please verify your email first.', true);
                agencyOtpFlow.showOtpStep();
                return;
            }

            const validationOk = validateStep2();
            if (!validationOk) {
                showToast('Please complete all required fields and upload the business permit.', true);
                const firstError = document.querySelector('.error-msg.show');
                if (firstError) firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
            }
            {
                const selectedJobs = window.FarmEZLaborTypes
                    ? FarmEZLaborTypes.getSelectedJobTypes(document.getElementById('agencyJobTypes'))
                    : [];

                registerBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Registering...';
                registerBtn.disabled = true;

                const resetRegisterBtn = () => {
                    registerBtn.innerHTML = '<i class="fas fa-user-check"></i> Register Agency';
                    registerBtn.disabled = !document.getElementById('termsCheckbox')?.checked;
                };

                const officeAddress = (document.getElementById('exactLocation')?.value || document.getElementById('exactLocationLabel')?.textContent || '').trim();
                const serviceArea = officeAddress && !/will appear after you pin/i.test(officeAddress) ? [officeAddress] : [];

                const registerPromise = farmezAPI.registerAgency({
                    agencyName: document.getElementById('agencyName').value.trim(),
                    contactNumber: `+63${document.getElementById('contactNumber').value.trim().replace(/\D/g, '')}`,
                    email: document.getElementById('email').value.trim(),
                    password: document.getElementById('password').value,
                    serviceAreas: serviceArea,
                    jobTypes: selectedJobs,
                    idDocument: idFile,
                    clearanceDocument: null,
                    latitude: document.getElementById('latitude').value,
                    longitude: document.getElementById('longitude').value
                });

                Promise.race([
                    registerPromise,
                    new Promise((_, reject) => setTimeout(() => reject(new Error('Registration is taking too long. Please try again with a new email.')), 20000))
                ])
                    .then(data => {
                        if (data.success) {
                            try {
                                if (typeof persistAgencySession === 'function') {
                                    persistAgencySession({ id: data.uid || data.id, ...data }, document.getElementById('email').value.trim());
                                }
                                if (window.FarmEZEmailNotifications) {
                                    FarmEZEmailNotifications.notifyApplicationStatusChange({
                                        email: document.getElementById('email').value.trim(),
                                        name: document.getElementById('agencyName').value.trim(),
                                        accountType: 'agency',
                                        status: 'pending_review',
                                    });
                                }
                            } catch (e) { /* non-blocking */ }
                            showToast('Registration submitted. Waiting for admin verification...');
                            setTimeout(() => {
                                window.location.href = 'pending.html';
                            }, 800);
                        } else {
                            showToast(data.message || 'Registration failed', true);
                            resetRegisterBtn();
                        }
                    })
                    .catch(error => {
                        const msg = (error && error.message) ? error.message : 'An error occurred during registration. Please try again.';
                        showToast(msg, true);
                        resetRegisterBtn();
                    });
            }
        }

        if (registerBtn) registerBtn.addEventListener('click', handleAgencyRegister);
        if (registrationForm) registrationForm.addEventListener('submit', handleAgencyRegister);

        // Login link switches right column in-place when split layout is active
        const loginLink = document.getElementById('loginLink');
        if (loginLink) {
            loginLink.addEventListener('click', (e) => {
                e.preventDefault();
                if (window.FarmEZAuthSplit && typeof window.FarmEZAuthSplit.setMode === 'function') {
                    window.FarmEZAuthSplit.setMode('login', { focus: true });
                    return;
                }
                window.location.href = 'login.html';
            });
        }

        document.getElementById('termsCheckbox')?.addEventListener('change', () => {
            document.getElementById('termsError')?.classList.remove('show');
            if (registerBtn) registerBtn.disabled = !document.getElementById('termsCheckbox').checked;
        });

const agencyOtpFlow = FarmEZOtpVerification.create({
            stepInfo: document.getElementById('regStep1'),
            stepOtp: document.getElementById('regStepOtp'),
            stepDocuments: document.getElementById('regStep2'),
            continueBtn: document.getElementById('continueBtn'),
            emailInput: document.getElementById('email'),
            passwordInput: document.getElementById('password'),
            role: 'agency',
            recipientName: function () {
                var name = document.getElementById('agencyName');
                return name ? name.value.trim() : '';
            },
            validateStep1: validateStep1,
            defaultSubtitle: 'Complete the form below to join the FarmEZ labor network',
            documentsSubtitle: 'Upload your business permit to complete your application',
            onVerified: function () {
                try { sessionStorage.setItem('farmez_agency_otp_verified', '1'); } catch (e) {}
            },
            onShowInfo: function () {
                if (placeMap && placeMap.invalidate) {
                    setTimeout(function () { placeMap.invalidate(); }, 150);
                }
            }
        });

initRegistrationTerms('agency');

let placeMap = null;
        FarmEZPlaceMap.mount({ elementId: 'map', addressInputId: 'exactLocation', labelId: 'exactLocationLabel', gpsButtonId: 'gpsBtn' })
          .then((api) => { placeMap = api; });
