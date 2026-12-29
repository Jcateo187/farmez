/**
 * Extracted controller for client/register.html
 */
// DOM elements
    const fullNameInput = document.getElementById('fullName');
    const contactInput = document.getElementById('contactNumber');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const termsCheck = document.getElementById('termsCheckbox');
    const fileInput = document.getElementById('idUpload');
    const uploadArea = document.getElementById('uploadArea');
    const fileNameDisplay = document.getElementById('fileNameDisplay');
    const phoneCounter = document.getElementById('phoneCounter');
    
    // Error spans
    const nameError = document.getElementById('nameError');
    const phoneError = document.getElementById('phoneError');
    const emailError = document.getElementById('emailError');
    const passwordError = document.getElementById('passwordError');
    const fileError = document.getElementById('fileError');
    const termsError = document.getElementById('termsError');

    // Show toast notification
    function showToast(message, isError = false) {
        const existingToast = document.querySelector('.toast-notification');
        if (existingToast) existingToast.remove();
        
        const toast = document.createElement('div');
        toast.className = 'toast-notification';
        if (isError) toast.classList.add('error');
        toast.innerHTML = isError ? `<i class="fas fa-exclamation-circle"></i> ${message}` : `<i class="fas fa-check-circle"></i> ${message}`;
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 3500);
    }

    // Validate Philippine mobile number (10 digits, starts with 9)
    function validatePhilippineNumber(number) {
        const digitsOnly = number.replace(/\D/g, '');
        return digitsOnly.length === 10 && /^9[0-9]{9}$/.test(digitsOnly);
    }

    // Phone input validation and counter
    contactInput.addEventListener('input', (e) => {
        let value = e.target.value.replace(/\D/g, '');
        if (value.length > 10) {
            value = value.slice(0, 10);
        }
        e.target.value = value;
        
        const length = value.length;
        phoneCounter.textContent = `${length} / 10 digits`;
        if (length === 10 && validatePhilippineNumber(value)) {
            phoneCounter.style.color = '#1f7b3e';
        } else if (length > 0) {
            phoneCounter.style.color = '#f5a623';
        } else {
            phoneCounter.style.color = '#8aa79a';
        }
    });

    function hideAllErrors() {
        const errors = [nameError, phoneError, emailError, passwordError, fileError, termsError, document.getElementById('selfieError'), document.getElementById('addressError'), document.getElementById('titleError')];
        errors.forEach(err => err?.classList.remove('show'));
    }

    const ALLOWED_UPLOAD_EXT = ['pdf', 'png', 'jpg', 'jpeg', 'webp'];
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

    function applySelectedFile(file) {
        if (isAllowedUploadFile(file)) {
            fileNameDisplay.innerText = `✅ ${file.name}`;
            fileNameDisplay.style.color = '#1f7b3e';
            fileError.classList.remove('show');
            return true;
        }
        fileNameDisplay.innerText = '❌ Invalid file (use PDF, PNG, JPG, max 5MB)';
        fileNameDisplay.style.color = '#d9534f';
        fileInput.value = '';
        fileError.classList.add('show');
        return false;
    }

    function validateStep1() {
        let isValid = true;
        hideAllErrors();

        if (!fullNameInput.value.trim()) {
            nameError.classList.add('show');
            isValid = false;
        }

        const phoneValue = contactInput.value.trim();
        if (!phoneValue || !validatePhilippineNumber(phoneValue)) {
            phoneError.classList.add('show');
            isValid = false;
        }

        const email = emailInput.value.trim();
        const emailPattern = /^[^\s@]+@([^\s@]+\.)+[^\s@]+$/;
        if (!email || !emailPattern.test(email)) {
            emailError.classList.add('show');
            isValid = false;
        }

        if (!passwordInput.value || passwordInput.value.length < 6) {
            passwordError.classList.add('show');
            isValid = false;
        }

        const address = document.getElementById('residentialAddress')?.value?.trim() || '';
        if (!address) {
            document.getElementById('addressError')?.classList.add('show');
            isValid = false;
        }

        return isValid;
    }

    function validateStep2() {
        let isValid = true;
        hideAllErrors();

        if (!fileInput.files || fileInput.files.length === 0) {
            fileError.classList.add('show');
            isValid = false;
        } else if (!isAllowedUploadFile(fileInput.files[0])) {
            fileError.classList.add('show');
            isValid = false;
        }
        const selfieInput = document.getElementById('selfieUpload');
        const selfieError = document.getElementById('selfieError');
        if (!selfieInput?.files?.length) {
            selfieError?.classList.add('show');
            isValid = false;
        }

        const titleInput = document.getElementById('titleUpload');
        const titleError = document.getElementById('titleError');
        if (!titleInput?.files?.length) {
            titleError?.classList.add('show');
            isValid = false;
        } else if (!isAllowedUploadFile(titleInput.files[0])) {
            titleError?.classList.add('show');
            isValid = false;
        }

        if (!termsCheck.checked) {
            termsError.classList.add('show');
            isValid = false;
        }

        return isValid;
    }

    function validateForm() {
        return validateStep1() && validateStep2();
    }

    // File upload handler
    fileInput.addEventListener('change', () => {
        if (fileInput.files.length > 0) {
            applySelectedFile(fileInput.files[0]);
        } else {
            fileNameDisplay.innerText = 'No file chosen';
            fileNameDisplay.style.color = '#6b8c7a';
        }
    });

    // Drag and drop
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#1f7b3e';
        uploadArea.style.background = '#eef6ea';
    });
    uploadArea.addEventListener('dragleave', () => {
        uploadArea.style.borderColor = '#c2dbc8';
        uploadArea.style.background = '#fbfef9';
    });
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#c2dbc8';
        uploadArea.style.background = '#fbfef9';
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            const file = files[0];
            assignFileToInput(fileInput, file);
            applySelectedFile(file);
        }
    });

    // Submit registration - redirect to pending.html
    const registerBtn = document.getElementById('registerBtn');

    registerBtn.addEventListener('click', (e) => {
        e.preventDefault();

        if (!clientOtpFlow.isVerified()) {
            showToast('Please review your details and verify your email first.', true);
            clientOtpFlow.showReviewStep();
            return;
        }
        
        if (validateStep2()) {
            registerBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Creating account...';
            registerBtn.disabled = true;

            farmezAPI.registerClient({
                fullName: fullNameInput.value.trim(),
                contact: `+63${contactInput.value.trim()}`,
                email: emailInput.value.trim(),
                password: passwordInput.value,
                residentialAddress: document.getElementById('residentialAddress')?.value?.trim() || '',
                idDocument: fileInput.files[0],
                selfieDocument: document.getElementById('selfieUpload')?.files?.[0],
                titleDocument: document.getElementById('titleUpload')?.files?.[0]
            })
            .then(data => {
                if(data.success) {
                    if (typeof persistClientSession === 'function') {
                        persistClientSession({ id: data.uid || data.id, ...data }, data.email || emailInput.value.trim());
                    }
                    if (window.FarmEZEmailNotifications) {
                        FarmEZEmailNotifications.notifyApplicationStatusChange({
                            email: emailInput.value.trim(),
                            name: fullNameInput.value.trim(),
                            accountType: 'client',
                            status: 'pending_review',
                        });
                    }
                    showToast('Registration submitted. Waiting for admin verification...');
                    setTimeout(() => {
                        window.location.href = 'pending.html';
                    }, 1200);
                } else {
                    showToast(data.message, true);
                    registerBtn.innerHTML = '<i class="fas fa-user-check"></i> Create Account';
                    registerBtn.disabled = !termsCheck.checked;
                }
            })
            .catch(error => {
                showToast((error && error.message) ? error.message : 'An error occurred during registration', true);
                registerBtn.innerHTML = '<i class="fas fa-user-check"></i> Create Account';
                registerBtn.disabled = !termsCheck.checked;
            });
        } else {
            const firstError = document.querySelector('.error-msg.show');
            if (firstError) {
                firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
    });

    // Back to Login button (switches right column in-place when split layout is active)
    const backBtn = document.getElementById('backToLogin');
    if (backBtn) {
        backBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (window.FarmEZAuthSplit && typeof window.FarmEZAuthSplit.setMode === 'function') {
                window.FarmEZAuthSplit.setMode('login', { focus: true });
                return;
            }
            window.location.href = 'login.html';
        });
    }
    // Social sign-up handlers (removed)

    // Real-time validation cleanup
    fullNameInput.addEventListener('input', () => nameError.classList.remove('show'));
    contactInput.addEventListener('input', () => phoneError.classList.remove('show'));
    emailInput.addEventListener('input', () => emailError.classList.remove('show'));
    passwordInput.addEventListener('input', () => passwordError.classList.remove('show'));
    termsCheck.addEventListener('change', () => {
        termsError.classList.remove('show');
        registerBtn.disabled = !termsCheck.checked;
    });

    document.getElementById('registrationForm').addEventListener('submit', (e) => {
        e.preventDefault();
        if (!document.getElementById('regStep1').hidden) {
            document.getElementById('continueBtn').click();
        }
    });

const clientOtpFlow = FarmEZOtpVerification.create({
        stepInfo: document.getElementById('regStep1'),
        stepReview: document.getElementById('regStepReview'),
        stepOtp: document.getElementById('regStepOtp'),
        stepDocuments: document.getElementById('regStep2'),
        continueBtn: document.getElementById('continueBtn'),
        emailInput: emailInput,
        passwordInput: passwordInput,
        role: 'client',
        recipientName: function () { return fullNameInput.value.trim(); },
        validateStep1: validateStep1,
        fillReview: function () {
            const nameEl = document.getElementById('reviewName');
            const phoneEl = document.getElementById('reviewPhone');
            const emailEl = document.getElementById('reviewEmail');
            const locationEl = document.getElementById('reviewLocation');
            const address = document.getElementById('residentialAddress')?.value?.trim() || '';
            if (nameEl) nameEl.textContent = fullNameInput.value.trim();
            if (phoneEl) phoneEl.textContent = '+63 ' + contactInput.value.trim();
            if (emailEl) emailEl.textContent = emailInput.value.trim();
            if (locationEl) locationEl.textContent = address || '—';
        },
        defaultSubtitle: 'Complete the form below to join the FarmEZ labor network',
        documentsSubtitle: 'Upload your ID and farm supporting documents to complete registration',
        onVerified: function () {
            try { sessionStorage.setItem('farmez_client_otp_verified', '1'); } catch (e) {}
        }
    });

initRegistrationTerms('client');

document.getElementById('residentialAddress')?.addEventListener('input', () => {
        document.getElementById('addressError')?.classList.remove('show');
    });
    document.getElementById('selfieUpload')?.addEventListener('change', () => {
        const file = document.getElementById('selfieUpload').files[0];
        const name = document.getElementById('selfieFileName');
        if (name) name.textContent = file ? file.name : 'No file chosen';
    });
    (function setupTitleUpload() {
        const titleInput = document.getElementById('titleUpload');
        const titleArea = document.getElementById('titleUploadArea');
        const titleName = document.getElementById('titleFileName');
        const titleError = document.getElementById('titleError');
        if (!titleInput || !titleArea) return;

        function applyTitleFile(file) {
            if (isAllowedUploadFile(file)) {
                if (titleName) {
                    titleName.innerText = `✅ ${file.name}`;
                    titleName.style.color = '#1f7b3e';
                }
                titleError?.classList.remove('show');
                return true;
            }
            if (titleName) {
                titleName.innerText = '❌ Invalid file (use PDF, PNG, JPG, max 5MB)';
                titleName.style.color = '#d9534f';
            }
            titleInput.value = '';
            titleError?.classList.add('show');
            return false;
        }

        titleInput.addEventListener('change', () => {
            if (titleInput.files.length > 0) applyTitleFile(titleInput.files[0]);
            else if (titleName) {
                titleName.innerText = 'No file chosen';
                titleName.style.color = '#6b8c7a';
            }
        });
        titleArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            titleArea.style.borderColor = '#1f7b3e';
            titleArea.style.background = '#eef6ea';
        });
        titleArea.addEventListener('dragleave', () => {
            titleArea.style.borderColor = '#c2dbc8';
            titleArea.style.background = '#fbfef9';
        });
        titleArea.addEventListener('drop', (e) => {
            e.preventDefault();
            titleArea.style.borderColor = '#c2dbc8';
            titleArea.style.background = '#fbfef9';
            const files = e.dataTransfer.files;
            if (files.length > 0) {
                assignFileToInput(titleInput, files[0]);
                applyTitleFile(files[0]);
            }
        });
    })();
