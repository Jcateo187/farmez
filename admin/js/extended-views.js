/**
 * FarmEZ Admin Extended Views — Modular Entry Point
 * Feature modules live in ./extended/
 */

import {
  EXTENDED_VIEW_META,
  P,
  bindContractActions,
  bindContractFilter,
  bindJobRequestFilter,
  renderJobRequests,
} from './extended/01-jobs-contracts.js';
import {
  bindServiceManagement,
  renderReports,
  renderServiceManagement,
} from './extended/02-services-reports.js';
import {
  _set_currentExtendedView,
  bindAuditFilter,
  bindNotificationsActions,
  bindTicketFilter,
  closeCreateAnnouncementModal,
  currentExtendedView,
  refreshCurrentExtendedView,
  renderAgencyComplaints,
  renderAuditLogs,
  renderClientComplaints,
  renderNotificationsList,
  renderSettings,
  submitCreateAnnouncement,
} from './extended/03-complaints-notifications-settings.js';

window.refreshAdminExtendedView = refreshCurrentExtendedView;





window.AdminExtendedViews = {

  meta: EXTENDED_VIEW_META,

  isExtendedView(view) {

    return Object.prototype.hasOwnProperty.call(EXTENDED_VIEW_META, view);

  },

  isTicketView(view) {

    return view === 'agency-complaints' || view === 'client-complaints';

  },

  render(view, users, session) {

    _set_currentExtendedView(view);

    switch (view) {

      case 'job-requests': return renderJobRequests();

      case 'contracts': return renderJobRequests();

      case 'reports': return renderReports(users);

      case 'service-management': return renderServiceManagement();

      case 'agency-complaints': return renderAgencyComplaints();

      case 'client-complaints': return renderClientComplaints();

      case 'audit-logs': return renderAuditLogs();

      case 'notifications': return renderNotificationsList();

      case 'settings': return renderSettings(session);

      default: return '';

    }

  },

  afterRender(view) {

    if (view === 'job-requests') bindJobRequestFilter();

    if (view === 'contracts') {
      bindContractFilter();
      bindContractActions();
    }

    if (view === 'audit-logs') bindAuditFilter();

    if (view === 'agency-complaints') bindTicketFilter('agencyTicketFilter', () => P()?.getAgencyTickets() || []);

    if (view === 'client-complaints') bindTicketFilter('clientTicketFilter', () => P()?.getClientTickets() || []);

    if (view === 'notifications') bindNotificationsActions();

    if (view === 'reports') {
      const platformEl = document.getElementById('platformView');
      const users = window.users || [];
      if (window.AdminAnalytics?.mount) {
        window.AdminAnalytics.mount(platformEl, users);
      }
    }

    if (view === 'service-management') {
      bindServiceManagement();
    }

  },

  closeCreateAnnouncementModal,

  submitCreateAnnouncement,

};
