/*  FarmEZ — Cloud API Bridge (Firebase + Supabase)
 *  Exposes window.farmezAPI for all portals, combining:
 *    • Firebase Auth, Firestore user/worker profiles, and DSS rules
 *    • Supabase PostgreSQL high-volume tables, Realtime sync, and Storage
 */

import {
  registerAgency, registerClient, sendRegistrationVerification, confirmRegistrationEmail, applyRegistrationActionCode, login, adminLogin, logout,
  getSession, clearSession, uploadFile, resumeAuthSession, issueAuthToken, verifyAuthToken, clearAuthToken
} from "./firebase-auth-service.js?v=20261217s";
import {
  waitForAuthReady,
  resetFirestoreCircuit,
  getAgency, updateAgency, getVerifiedAgencies, getAgenciesWithLocation, getAllAgencies,
  getClient, updateClient, getAllClients,
  addWorker, getWorker, updateWorker, getWorkersByAgency, getAllWorkers,
  getAdmin, getAllAdmins, createAdmin,
  addNotification, subscribeNotifications,
  queryDocuments
} from "./firebase-db-service.js?v=20261217s";
import {
  createLaborRequest, getLaborRequest, updateLaborRequest,
  getLaborRequestsByClient, getAllLaborRequests, subscribeLaborRequests,
  createAgencyListing, getAgencyListing, updateAgencyListing,
  getListingsByAgency, getActiveListings,
  getMatchesForRequest, getMatchesForClient, getMatchesForAgency, getAllJobMatches,
  saveJobFlow, patchWorkerAvailability, listJobFlows, subscribeJobFlows,
  saveAgencyRating, listAgencyRatings
} from "./firebase-posting-service.js?v=20261217s";
import {
  ensureLaborServicesSeeded, getLaborServices, addLaborService,
  updateLaborService, deactivateLaborService,
  recordUnrecognizedServices, getUnrecognizedServices,
  approveUnrecognizedService, dismissUnrecognizedService,
} from "./firebase-services-catalog.js?v=20261217s";
import {
  sendMessage, getMessages, subscribeMessages
} from "./firebase-messages-service.js?v=20261217s";
import {
  adminGetUsers, subscribeAdminUsers, adminGetUserDetail, adminVerifyUser, adminRejectUser,
  adminGetWorkers, adminUpdateWorker, resubmitDocuments, checkStatus,
  superAdminCreateAdmin, superAdminListAdmins, superAdminListUsers
} from "./firebase-admin-service.js?v=20261217s";
import {
  matchRequestToAgencies, rematchAllOpenRequests, DEFAULT_WEIGHTS
} from "./firebase-matching-engine.js?v=20261217s";
import {
  resetPasswordDirect, resetPasswordVerified, sendResetPasswordEmail
} from "./firebase-password-service.js?v=20261217s";
import { supabase, SUPABASE_URL, SUPABASE_BUCKET, resetSupabaseCircuit } from "./supabase-config.js?v=20261217s";
import { uploadToSupabaseStorage } from "./supabase-storage-service.js?v=20261217s";

/* ═══════════════════════════════════════════
   Expose everything on window.farmezAPI
   ═══════════════════════════════════════════ */

window.farmezAPI = {
  __isRealBridge: true,
  waitForAuthReady,

  /* Auth */
  registerAgency,
  registerClient,
  sendRegistrationVerification,
  confirmRegistrationEmail,
  applyRegistrationActionCode,
  login,
  adminLogin,
  logout,
  getSession,
  clearSession,
  issueAuthToken,
  verifyAuthToken,
  clearAuthToken,

  /* Agencies */
  getAgency,
  updateAgency,
  getVerifiedAgencies,
  getAgenciesWithLocation,
  getAllAgencies,

  /* Clients */
  getClient,
  updateClient,
  getAllClients,

  /* Workers */
  addWorker,
  getWorker,
  updateWorker,
  getWorkersByAgency,
  getAllWorkers,

  /* Admins */
  getAdmin,
  getAllAdmins,
  createAdmin,

  /* Labor Requests */
  createLaborRequest,
  getLaborRequest,
  updateLaborRequest,
  getLaborRequestsByClient,
  getAllLaborRequests,
  subscribeLaborRequests,

  /* Agency Listings */
  createAgencyListing,
  getAgencyListing,
  updateAgencyListing,
  getListingsByAgency,
  getActiveListings,

  /* Job Matches */
  getMatchesForRequest,
  getMatchesForClient,
  getMatchesForAgency,
  getAllJobMatches,
  saveJobFlow,
  patchWorkerAvailability,
  listJobFlows,
  subscribeJobFlows,
  saveAgencyRating,
  listAgencyRatings,
  addNotification,
  subscribeNotifications,

  /* Labor service catalog (Admin + client autocomplete) */
  ensureLaborServicesSeeded,
  getLaborServices,
  addLaborService,
  updateLaborService,
  deactivateLaborService,
  recordUnrecognizedServices,
  getUnrecognizedServices,
  approveUnrecognizedService,
  dismissUnrecognizedService,

  /* Matching Engine */
  matchRequestToAgencies,
  rematchAllOpenRequests,
  DEFAULT_WEIGHTS,

  /* Password reset */
  resetPasswordDirect,
  resetPasswordVerified,
  sendResetPasswordEmail,

  /* Messages */
  sendMessage,
  getMessages,
  subscribeMessages,

  /* Admin Operations */
  adminGetUsers,
  subscribeAdminUsers,
  adminGetUserDetail,
  adminVerifyUser,
  adminRejectUser,
  adminGetWorkers,
  adminUpdateWorker,
  resubmitDocuments,
  checkStatus,

  /* Super Admin */
  superAdminCreateAdmin,
  superAdminListAdmins,
  superAdminListUsers,

  /* Upload */
  uploadFile,
  uploadToSupabaseStorage,

  /* Supabase client metadata */
  supabase,
  supabaseUrl: SUPABASE_URL,
  supabaseBucket: SUPABASE_BUCKET,

  /* Circuit reset helper (Retry button on cloud quota/offline banner) */
  resetCloudCircuits() {
    resetSupabaseCircuit();
    resetFirestoreCircuit();
  },

  /* Generic query */
  queryDocuments
};

console.log("🔥⚡ FarmEZ API Bridge loaded — Firebase Auth & DSS rules + Supabase Data & Storage");

/* Wait briefly for Firebase Auth persistence before dispatching farmezAPIReady.
 * Dashboard panels then run strictly 1-by-1 via FarmEZLoadQueue instead of blasting all at once. */
Promise.resolve(waitForAuthReady(800))
  .catch(() => null)
  .finally(function () {
    window.dispatchEvent(new Event('farmezAPIReady'));
    resumeAuthSession().finally(function () {
      window.dispatchEvent(new Event('farmez-auth-resume'));
    });
  });

/* Helper: wraps a callback to run when farmezAPI is available */
window.whenFarmezReady = function(callback) {
  if (window.farmezAPI && window.farmezAPI.__isRealBridge) { callback(); return; }
  window.addEventListener('farmezAPIReady', callback, { once: true });
};
