/**
 * FarmEZ registration Terms & Agreement — shared modal for client and agency signup.
 */
(function () {
  const TERMS_SECTIONS = [
    {
      title: '1. Eligibility',
      items: [
        'Registration is open to agencies, clients, and workers who meet the system\'s requirements.',
        'Agencies must provide valid business or organizational details.',
        'Workers must provide accurate information about skills, availability, and work history.',
      ],
    },
    {
      title: '2. Accuracy of Information',
      items: [
        'All registrants agree to provide truthful, complete, and updated information.',
        'Misrepresentation may result in suspension or termination of access.',
      ],
    },
    {
      title: '3. Data Privacy',
      items: [
        'This is a beta. Accounts and job records may be reset while the service is being tested.',
        'Personal data collected during registration is used for verification and job matching.',
        'To report a problem, use Help on your dashboard or email the FarmEZ admin who invited you.',
        'The system complies with applicable data protection laws (e.g., Philippine Data Privacy Act of 2012).',
        'Users consent to the storage and processing of their information for system operations.',
      ],
    },
    {
      title: '4. User Responsibilities',
      items: [
        'Agencies are responsible for managing worker profiles and ensuring accuracy.',
        'Clients must use the system ethically and respect contractual agreements.',
        'Workers must honor commitments to assigned jobs and maintain professional conduct.',
      ],
    },
    {
      title: '5. Contracts and Governance',
      items: [
        'The system provides contract templates between agencies, clients, and workers.',
        'All parties agree to abide by the terms stated in signed contracts, including payment and working conditions.',
        'The system is not liable for disputes but provides documentation to support transparency.',
      ],
    },
    {
      title: '6. System Usage',
      items: [
        'Registrants agree to use the platform only for lawful purposes related to job matching and personnel management.',
        'Unauthorized use, exploitation, or attempts to bypass system rules are prohibited.',
      ],
    },
    {
      title: '7. Termination of Access',
      items: [
        'The system reserves the right to suspend or terminate accounts that violate these terms.',
        'Users may request account deletion, subject to verification.',
      ],
    },
    {
      title: '8. Acceptance',
      items: [
        'By registering, users acknowledge that they have read, understood, and agreed to these terms.',
        'Continued use of the system constitutes ongoing acceptance of updated terms.',
      ],
    },
  ];

  const ROLE_INTROS = {
    client: 'As a <strong>Farm Client</strong> registering on FarmEZ, you agree to the following Terms and Agreement. Please read each section carefully before creating your account.',
    agency: 'As a <strong>Labor Agency</strong> registering on FarmEZ, you agree to the following Terms and Agreement. Please read each section carefully before creating your account.',
  };

  function buildTermsHtml(role) {
    const intro = ROLE_INTROS[role] || ROLE_INTROS.client;
    const sections = TERMS_SECTIONS.map((section) => {
      const list = section.items.map((item) => `<li>${item}</li>`).join('');
      return `<section class="terms-section"><h4>${section.title}</h4><ul>${list}</ul></section>`;
    }).join('');

    return `<p class="terms-intro">${intro}</p>${sections}`;
  }

  function ensureModal() {
    let modal = document.getElementById('farmezTermsModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'farmezTermsModal';
    modal.className = 'terms-modal-overlay';
    modal.innerHTML = `
      <div class="terms-modal" role="dialog" aria-labelledby="termsModalTitle" aria-modal="true">
        <div class="terms-modal-header">
          <h3 id="termsModalTitle">Terms and Agreement</h3>
          <button type="button" class="terms-modal-close" aria-label="Close">&times;</button>
        </div>
        <div class="terms-modal-body" id="termsModalBody"></div>
        <div class="terms-modal-footer">
          <button type="button" class="terms-modal-accept" id="termsModalAcceptBtn">I Understand</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('.terms-modal-close').addEventListener('click', closeTermsModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeTermsModal();
    });
    document.getElementById('termsModalAcceptBtn').addEventListener('click', () => {
      const checkbox = document.getElementById('termsCheckbox');
      if (checkbox) {
        checkbox.checked = true;
        checkbox.dispatchEvent(new Event('change'));
        const termsError = document.getElementById('termsError');
        if (termsError) termsError.classList.remove('show');
      }
      closeTermsModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('active')) closeTermsModal();
    });

    return modal;
  }

  function openTermsModal(role) {
    const modal = ensureModal();
    document.getElementById('termsModalBody').innerHTML = buildTermsHtml(role);
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeTermsModal() {
    const modal = document.getElementById('farmezTermsModal');
    if (!modal) return;
    modal.classList.remove('active');
    document.body.style.overflow = '';
  }

  window.initRegistrationTerms = function initRegistrationTerms(role) {
    const link = document.getElementById('termsLink');
    if (link) {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openTermsModal(role);
      });
    }
  };

  window.openFarmezTerms = openTermsModal;
})();
