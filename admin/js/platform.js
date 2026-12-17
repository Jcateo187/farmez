/**
 * FarmEZ Admin Platform UI — Modular Entry Point
 * Feature modules live in ./platform/
 */

import {
  NOTIF,
  bindFilterBar,
  escapeHtml,
  filterRecords,
  filterToolbarHtml,
  pillStatus,
  ticketTypePill,
} from './platform/01-filters-helpers.js';
import {
  closePlatformProfile,
  closeTicketReview,
  openPlatformProfile,
  openTicketReview,
  profileLink,
  profileLinkById,
  updateTicket,
} from './platform/02-profile-ticket-modals.js';
import {
  closeContractPreview,
  closeTerminateModal,
  confirmTerminateJob,
  contractPreviewHtml,
  getAgencyTickets,
  getClientTickets,
  openContractPreview,
  openTerminateModal,
  spinRefreshBtn,
} from './platform/03-terminate-contract-modals.js';

window.AdminPlatform = {

  getAgencyTickets,

  getClientTickets,

  getAnnouncements: () => NOTIF()?.getAnnouncements() || [],

  setAnnouncements: (list) => { NOTIF()?.saveAnnouncements(list); },

  filterToolbarHtml,

  filterRecords,

  bindFilterBar,

  profileLink,

  profileLinkById,

  pillStatus,

  ticketTypePill,

  escapeHtml,

  openPlatformProfile,

  closePlatformProfile,

  openTicketReview,

  closeTicketReview,

  updateTicket,

  openTerminateModal,

  closeTerminateModal,

  confirmTerminateJob,

  openContractPreview,

  closeContractPreview,

  contractPreviewHtml,

  spinRefreshBtn,

};
