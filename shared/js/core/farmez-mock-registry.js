/**
 * FarmEZ — shared mock profiles, job requests, and support tickets (localStorage-backed).
 * Keeps client portal, agency portal, and admin monitoring in sync for demo/defense.
 */
(function (global) {
  'use strict';

  const STORAGE_JOBS = 'farmez_admin_job_requests';
  const STORAGE_TICKETS = 'farmez_support_tickets';
  const STORAGE_ALERTS = 'farmez_platform_alerts';

  const MOCK_CLIENTS = [
    {
      id: 'cl1',
      name: 'Ethan Clarke',
      role: 'Client / Farm Owner',
      email: 'ethan.clarke@farmez.com',
      phone: '+63 912 345 6789',
      location: 'Bacolod City, Negros Occidental',
      description: 'Sugarcane and mixed-crop farm owner operating seasonal harvest blocks across Bacolod and nearby municipalities.',
      status: 'Approved',
      registered: '2026-04-01',
    },
    {
      id: 'cl2',
      name: 'Maria Santos',
      role: 'Client / Farm Owner',
      email: 'maria.santos@farmez.com',
      phone: '+63 917 234 5678',
      location: 'Bago City, Negros Occidental',
      description: 'Rice farm operator coordinating transplanting and land preparation crews during peak planting windows.',
      status: 'Approved',
      registered: '2026-04-08',
    },
    {
      id: 'cl3',
      name: 'Pedro Reyes',
      role: 'Client / Farm Owner',
      email: 'pedro.reyes@farmez.com',
      phone: '+63 918 876 5432',
      location: 'Murcia, Negros Occidental',
      description: 'Irrigation-focused farm estate managing canal maintenance and field water distribution systems.',
      status: 'Approved',
      registered: '2026-04-12',
    },
    {
      id: 'cl4',
      name: 'Ana Villanueva',
      role: 'Client / Farm Owner',
      email: 'ana.villanueva@farmez.com',
      phone: '+63 919 111 2233',
      location: 'Silay City, Negros Occidental',
      description: 'Post-harvest and rice processing coordinator working with seasonal labor teams.',
      status: 'Approved',
      registered: '2026-04-15',
    },
    {
      id: 'cl5',
      name: 'Luis Fernandez',
      role: 'Client / Farm Owner',
      email: 'luis.fernandez@farmez.com',
      phone: '+63 920 444 5566',
      location: 'Talisay City, Negros Occidental',
      description: 'Corn logistics operator managing hauling crews and field-to-warehouse transport.',
      status: 'Approved',
      registered: '2026-04-18',
    },
    {
      id: 'cl6',
      name: 'Elena Cruz',
      role: 'Client / Farm Owner',
      email: 'elena.cruz@farmez.com',
      phone: '+63 921 777 8899',
      location: 'Murcia, Negros Occidental',
      description: 'Organic vegetable farm owner running seasonal harvest and weeding operations.',
      status: 'Approved',
      registered: '2026-04-20',
    },
    {
      id: 'cl7',
      name: 'Roberto Tan',
      role: 'Client / Farm Owner',
      email: 'roberto.tan@farmez.com',
      phone: '+63 922 333 4455',
      location: 'La Carlota City, Negros Occidental',
      description: 'Mixed agriculture client posting general farm labor and maintenance requests.',
      status: 'Approved',
      registered: '2026-04-22',
    },
    {
      id: 'cl8',
      name: 'Grace Lim',
      role: 'Client / Farm Owner',
      email: 'grace.lim@farmez.com',
      phone: '+63 923 666 7788',
      location: 'Victorias City, Negros Occidental',
      description: 'Processing and warehouse sorting operations for regional vegetable suppliers.',
      status: 'Approved',
      registered: '2026-04-25',
    },
  ];

  const MOCK_AGENCIES = [
    {
      id: 'ag1',
      name: 'GreenHarvest Labor Solutions',
      role: 'Labor Agency',
      email: 'contact@greenharvest.farmez.com',
      phone: '+63 934 100 2001',
      location: 'Bacolod City, Negros Occidental',
      description: 'Verified agricultural labor agency known for reliable sugarcane harvesting and seasonal farm workforce coordination.',
      status: 'Approved',
      registered: '2026-03-15',
      serviceArea: 'Bacolod City, Negros Occidental',
      yearsInBusiness: 8,
      rating: 4.8,
    },
    {
      id: 'ag2',
      name: 'AgriForce Staffing Co.',
      role: 'Labor Agency',
      email: 'ops@agriforce.farmez.com',
      phone: '+63 934 100 2002',
      location: 'Hinigaran, Negros Occidental',
      description: 'Negros-based agency specializing in rice and corn planting teams with trained seasonal labor for grain farms.',
      status: 'Approved',
      registered: '2026-03-18',
      serviceArea: 'Hinigaran, Negros Occidental',
      yearsInBusiness: 5,
      rating: 4.6,
    },
    {
      id: 'ag3',
      name: 'FarmLink Workforce Agency',
      role: 'Labor Agency',
      email: 'support@farmlink.farmez.com',
      phone: '+63 934 100 2003',
      location: 'Bago City, Negros Occidental',
      description: 'Full-service farm labor partner offering livestock support, land preparation, and post-harvest handling.',
      status: 'Approved',
      registered: '2026-03-20',
      serviceArea: 'Bago City, Negros Occidental',
      yearsInBusiness: 12,
      rating: 4.9,
    },
    {
      id: 'ag4',
      name: 'HarvestPro Agri Services',
      role: 'Labor Agency',
      email: 'hello@harvestpro.farmez.com',
      phone: '+63 934 100 2004',
      location: 'Talisay, Negros Occidental',
      description: 'Regional agency focused on harvesting, cropping, and loading operations for medium to large farm estates.',
      status: 'Approved',
      registered: '2026-03-22',
      serviceArea: 'Talisay, Negros Occidental',
      yearsInBusiness: 6,
      rating: 4.5,
    },
    {
      id: 'ag5',
      name: 'Visayas Farm Crew Network',
      role: 'Labor Agency',
      email: 'crew@visayasfarm.farmez.com',
      phone: '+63 934 100 2005',
      location: 'Silay, Negros Occidental',
      description: 'Coordinates verified worker teams for weeding, fertilizing, and pesticide assistance across sugar and vegetable farms.',
      status: 'Approved',
      registered: '2026-03-25',
      serviceArea: 'Silay, Negros Occidental',
      yearsInBusiness: 4,
      rating: 4.4,
    },
  ];

  const SEED_JOB_REQUESTS = [
    {
      id: 'JR-1042',
      jobId: 'job_seed_1',
      title: 'Sugarcane Harvest — Block A',
      clientId: 'cl1',
      agencyId: 'ag1',
      category: 'Harvesting',
      location: 'Bacolod City, Negros Occidental',
      skills: 'Sugarcane Harvesting, Loading and Hauling',
      posted: '2026-05-20',
      status: 'in progress',
      workersNeeded: 24,
      dailyRate: 450,
      adminNote: null,
      terminatedReason: null,
    },
    {
      id: 'JR-1041',
      jobId: 'job_irrigation_1',
      title: 'Irrigation System Maintenance',
      clientId: 'cl3',
      agencyId: 'ag2',
      category: 'Irrigation',
      location: 'Murcia, Negros Occidental',
      skills: 'Irrigation Support, Land Preparation',
      posted: '2026-05-19',
      status: 'accepted',
      workersNeeded: 6,
      dailyRate: 475,
      adminNote: null,
      terminatedReason: null,
    },
    {
      id: 'JR-1040',
      jobId: 'job_rice_1',
      title: 'Rice Processing Support',
      clientId: 'cl4',
      agencyId: 'ag1',
      category: 'Processing',
      location: 'Silay City, Negros Occidental',
      skills: 'Post-Harvest Handling, Crop Maintenance',
      posted: '2026-05-18',
      status: 'request sent',
      workersNeeded: 10,
      dailyRate: 450,
      adminNote: null,
      terminatedReason: null,
    },
    {
      id: 'JR-1039',
      jobId: 'job_corn_1',
      title: 'Corn Logistics & Hauling',
      clientId: 'cl5',
      agencyId: 'ag3',
      category: 'Logistics',
      location: 'Talisay City, Negros Occidental',
      skills: 'Loading and Hauling, Logistics',
      posted: '2026-05-17',
      status: 'matched',
      workersNeeded: 14,
      dailyRate: 500,
      adminNote: null,
      terminatedReason: null,
    },
    {
      id: 'JR-1038',
      jobId: 'job_seed_2',
      title: 'Rice Transplanting — Sector 2',
      clientId: 'cl2',
      agencyId: 'ag2',
      category: 'Planting',
      location: 'Bago City, Negros Occidental',
      skills: 'Rice Planting, Land Preparation',
      posted: '2026-05-16',
      status: 'completed',
      workersNeeded: 18,
      dailyRate: 475,
      adminNote: null,
      terminatedReason: null,
    },
    {
      id: 'JR-1037',
      jobId: 'job_organic_1',
      title: 'Organic Farm Weeding Crew',
      clientId: 'cl7',
      agencyId: null,
      category: 'Weeding',
      location: 'La Carlota City, Negros Occidental',
      skills: 'Weeding, Crop Maintenance',
      posted: '2026-05-15',
      status: 'posted',
      workersNeeded: 8,
      dailyRate: 450,
      adminNote: null,
      terminatedReason: null,
    },
    {
      id: 'JR-1036',
      jobId: 'job_cancel_1',
      title: 'Warehouse Sorting — Cancelled',
      clientId: 'cl8',
      agencyId: 'ag3',
      category: 'Processing',
      location: 'Victorias City, Negros Occidental',
      skills: 'Processing, Quality control',
      posted: '2026-05-14',
      status: 'cancelled',
      workersNeeded: 12,
      dailyRate: 450,
      adminNote: null,
      terminatedReason: null,
    },
  ];

  const SEED_TICKETS = [
    {
      id: 'TKT-A301',
      ticketType: 'Complaint',
      reporterType: 'agency',
      reporterId: 'ag4',
      reportedBy: 'HarvestPro Agri Services',
      reportedParty: 'Pedro Reyes',
      reportedPartyId: 'cl3',
      issueType: 'Payment/agreement concern',
      subject: 'Delayed payment confirmation for irrigation job',
      description: 'The client has not confirmed the agreed daily rate in chat. We will follow up with the client directly rather than asking admin to end the job.',
      relatedJobId: 'JR-1041',
      submitted: '2026-05-21',
      status: 'under review',
    },
    {
      id: 'TKT-A300',
      ticketType: 'Help Ticket',
      reporterType: 'agency',
      reporterId: 'ag1',
      reportedBy: 'GreenHarvest Labor Solutions',
      reportedParty: 'Platform support',
      reportedPartyId: null,
      issueType: 'Contract vault upload issue',
      subject: 'Cannot upload signed agreement PDF',
      description: 'The contract upload button returns a success message but the file does not appear in the vault list. Browser: Chrome, file size 1.2MB PDF.',
      relatedJobId: 'JR-1042',
      submitted: '2026-05-19',
      status: 'open',
    },
    {
      id: 'TKT-A297',
      ticketType: 'Complaint',
      reporterType: 'agency',
      reporterId: 'ag2',
      reportedBy: 'AgriForce Staffing Co.',
      reportedParty: 'Maria Santos',
      reportedPartyId: 'cl2',
      issueType: 'Agency/client behavior concern',
      subject: 'Client changed worker count after acceptance',
      description: 'Client accepted our rice transplanting quote then reduced workers from 18 to 10 without updating the formal request. Requesting mediation.',
      relatedJobId: 'JR-1038',
      submitted: '2026-05-17',
      status: 'under review',
    },
    {
      id: 'TKT-C301',
      ticketType: 'Complaint',
      reporterType: 'client',
      reporterId: 'cl8',
      reportedBy: 'Grace Lim',
      reportedParty: 'FarmLink Workforce Agency',
      reportedPartyId: 'ag3',
      issueType: 'Job completion issue',
      subject: 'Workers left before shift completion',
      description: 'On May 20, only 6 of 12 assigned workers completed the full sorting shift. The agency supervisor was unreachable after 3 PM.',
      relatedJobId: 'JR-1036',
      submitted: '2026-05-22',
      status: 'open',
    },
    {
      id: 'TKT-C299',
      ticketType: 'Complaint',
      reporterType: 'client',
      reporterId: 'cl4',
      reportedBy: 'Ana Villanueva',
      reportedParty: 'GreenHarvest Labor Solutions',
      reportedPartyId: 'ag1',
      issueType: 'Contract issue',
      subject: 'Contract terms differ from chat agreement',
      description: 'The uploaded contract lists a different start date than what we agreed in chat. We will request a revision from the agency in Contract Vault rather than asking admin to read the full agreement.',
      relatedJobId: 'JR-1040',
      submitted: '2026-05-20',
      status: 'resolved',
    },
    {
      id: 'TKT-C298',
      ticketType: 'Help Ticket',
      reporterType: 'client',
      reporterId: 'cl7',
      reportedBy: 'Roberto Tan',
      reportedParty: 'Platform support',
      reportedPartyId: null,
      issueType: 'Platform guidance',
      subject: 'How to re-post a cancelled job request',
      description: 'I cancelled a request by mistake and need to know whether I should edit the existing request or create a new one with the same details.',
      relatedJobId: 'JR-1037',
      submitted: '2026-05-18',
      status: 'dismissed',
    },
  ];

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
  }

  function initJobs() {
    return [];
  }

  function initTickets() {
    const stored = loadJson(STORAGE_TICKETS, null);
    return Array.isArray(stored) ? stored : [];
  }

  function getClient(id) {
    return MOCK_CLIENTS.find((c) => c.id === id) || null;
  }

  function getAgency(id) {
    return MOCK_AGENCIES.find((a) => a.id === id) || null;
  }

  function getClientByName(name) {
    if (!name) return null;
    return MOCK_CLIENTS.find((c) => c.name.toLowerCase() === String(name).toLowerCase()) || null;
  }

  function getAgencyByName(name) {
    if (!name) return null;
    return MOCK_AGENCIES.find((a) => a.name.toLowerCase() === String(name).toLowerCase()) || null;
  }

  function enrichJob(job) {
    const client = getClient(job.clientId);
    const agency = job.agencyId ? getAgency(job.agencyId) : null;
    return {
      ...job,
      client: client?.name || '—',
      matchedAgency: agency?.name || '—',
    };
  }

  function getJobRequests() {
    return initJobs().map(enrichJob);
  }

  function getJobRequest(id) {
    const job = initJobs().find((j) => j.id === id || j.jobId === id);
    return job ? enrichJob(job) : null;
  }

  function saveJobRequests(jobs) {
    saveJson(STORAGE_JOBS, jobs);
  }

  function updateJobRequest(id, patch) {
    const jobs = initJobs();
    const idx = jobs.findIndex((j) => j.id === id);
    if (idx < 0) return null;
    jobs[idx] = { ...jobs[idx], ...patch };
    saveJobRequests(jobs);
    return enrichJob(jobs[idx]);
  }

  function adminTerminateJob(id, reason, action) {
    const status = action === 'cancel' ? 'cancelled' : 'terminated';
    const job = updateJobRequest(id, {
      status,
      terminatedReason: reason,
      adminNote: `Admin ${status}: ${reason}`,
      terminatedAt: new Date().toISOString(),
    });
    if (!job) return null;

    const client = getClient(job.clientId);
    const agency = job.agencyId ? getAgency(job.agencyId) : null;
    const msg = `Job request "${job.title}" (${job.id}) was ${status} by FarmEZ admin. Reason: ${reason}`;

    addAlert({ targetType: 'client', targetId: job.clientId, targetName: client?.name, jobId: job.id, message: msg });
    if (agency) {
      addAlert({ targetType: 'agency', targetId: job.agencyId, targetName: agency.name, jobId: job.id, message: msg });
    }

    const N = global.FarmEZNotifications;
    if (N) {
      N.notifyJob('client', job.clientId, `Job ${status}`, msg, job.id);
      if (job.agencyId) N.notifyJob('agency', job.agencyId, `Job ${status}`, msg, job.id);
    }

    const Flow = global.JobRequestFlow;
    if (Flow && job.jobId && job.agencyId) {
      const flow = Flow.getFlow(job.jobId, job.agencyId);
      if (flow) {
        flow.flowStatus = Flow.FLOW.REJECTED;
        flow.adminTerminated = true;
        flow.terminationReason = reason;
        Flow.upsertFlow(flow);
      }
    }

    return job;
  }

  function getTickets(filterType) {
    const all = initTickets();
    if (filterType === 'agency') return all.filter((t) => t.reporterType === 'agency');
    if (filterType === 'client') return all.filter((t) => t.reporterType === 'client');
    return all;
  }

  function getTicket(id) {
    return initTickets().find((t) => t.id === id) || null;
  }

  function saveTickets(tickets) {
    saveJson(STORAGE_TICKETS, tickets);
  }

  function submitTicket(payload) {
    const tickets = initTickets();
    const seq = Date.now().toString().slice(-5);
    const id = payload.reporterType === 'agency' ? `TKT-A${seq}` : `TKT-C${seq}`;
    const ticket = {
      id,
      ticketType: payload.ticketType || 'Help Ticket',
      reporterType: payload.reporterType,
      reporterId: payload.reporterId,
      reportedBy: payload.reportedBy,
      reportedParty: payload.reportedParty || 'Platform support',
      reportedPartyId: payload.reportedPartyId || null,
      issueType: payload.issueType,
      subject: payload.subject,
      description: payload.description,
      relatedJobId: payload.relatedJobId || null,
      submitted: new Date().toISOString().slice(0, 10),
      status: 'open',
    };
    tickets.unshift(ticket);
    saveTickets(tickets);

    const N = global.FarmEZNotifications;
    if (N) {
      N.notifyTicket(
        payload.reporterType,
        payload.reporterId,
        `${ticket.ticketType} submitted`,
        `Your ${ticket.ticketType.toLowerCase()} (${ticket.id}) was sent to FarmEZ admin.`,
        ticket.id,
      );
    }

    return ticket;
  }

  function updateTicketStatus(id, status, adminNote) {
    const tickets = initTickets();
    const idx = tickets.findIndex((t) => t.id === id);
    if (idx < 0) return null;
    tickets[idx].status = status;
    if (adminNote) tickets[idx].adminNote = adminNote;
    saveTickets(tickets);
    return tickets[idx];
  }

  function getJobsForProfile(type, id) {
    const jobs = initJobs();
    if (type === 'client') return jobs.filter((j) => j.clientId === id).map(enrichJob);
    if (type === 'agency') return jobs.filter((j) => j.agencyId === id).map(enrichJob);
    return [];
  }

  function addAlert(alert) {
    const alerts = loadJson(STORAGE_ALERTS, []);
    alerts.unshift({
      id: `alert_${Date.now()}`,
      read: false,
      createdAt: new Date().toISOString(),
      ...alert,
    });
    saveJson(STORAGE_ALERTS, alerts.slice(0, 100));
  }

  function getAlertsFor(targetType, targetId) {
    return loadJson(STORAGE_ALERTS, []).filter(
      (a) => a.targetType === targetType && a.targetId === targetId && !a.read
    );
  }

  function markAlertsRead(targetType, targetId) {
    const alerts = loadJson(STORAGE_ALERTS, []);
    alerts.forEach((a) => {
      if (a.targetType === targetType && a.targetId === targetId) a.read = true;
    });
    saveJson(STORAGE_ALERTS, alerts);
  }

  function resolveReporterId(reporterType, reporterName) {
    if (reporterType === 'client') return getClientByName(reporterName)?.id || null;
    return getAgencyByName(reporterName)?.id || null;
  }

  global.FarmEZMockRegistry = {
    MOCK_CLIENTS,
    MOCK_AGENCIES,
    getClient,
    getAgency,
    getClientByName,
    getAgencyByName,
    getJobRequests,
    getJobRequest,
    saveJobRequests,
    updateJobRequest,
    adminTerminateJob,
    getTickets,
    getTicket,
    submitTicket,
    updateTicketStatus,
    getJobsForProfile,
    addAlert,
    getAlertsFor,
    markAlertsRead,
    resolveReporterId,
    enrichJob,
  };
})(typeof window !== 'undefined' ? window : globalThis);
