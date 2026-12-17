/*  FarmEZ — Supabase Storage Service
 *  Uploads IDs, clearances, notarized contracts, and payment proofs to
 *  Supabase Storage (bucket: farmez-uploads) so large files never fill up
 *  Firebase Storage or exceed Firestore's 1 MB document limit.
 */

import { auth } from "./firebase-config.js?v=20261217s";
import { supabase, SUPABASE_BUCKET, formatSupabaseError } from "./supabase-config.js?v=20261217s";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

function sanitizeSegment(raw, fallback = "file") {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._\-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || fallback;
}

function validateFile(file) {
  if (!file) throw new Error("No file selected.");
  const type = String(file.type || "").toLowerCase();
  if (type && !/^image\/(jpeg|jpg|png|webp|gif)$/.test(type) && type !== "application/pdf") {
    throw new Error("Upload a JPG, PNG, WebP, GIF photo or PDF. Other file types are not accepted.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("That file is larger than 5 MB. Choose a smaller photo or PDF.");
  }
}

function currentUid(explicitUid) {
  const uid = explicitUid || (auth && auth.currentUser && auth.currentUser.uid) || "";
  if (uid) return sanitizeSegment(uid, "user");
  try {
    const raw =
      localStorage.getItem("farmez_user") ||
      localStorage.getItem("farmez_agency") ||
      localStorage.getItem("farmez_current_agency") ||
      "";
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.id || parsed.uid)) {
        return sanitizeSegment(parsed.id || parsed.uid, "user");
      }
    }
  } catch (e) { /* ignore */ }
  return "shared";
}

function dataUrlToBlob(dataUrl) {
  const str = String(dataUrl || "");
  const match = str.match(/^data:([^;,]+)?;base64,(.*)$/s);
  if (!match) return null;
  const mime = (match[1] || "application/octet-stream").toLowerCase();
  const base64 = match[2] || "";
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), mime };
}

/**
 * Upload a browser File or Blob to Supabase Storage and return its public HTTPS URL.
 */
async function uploadToSupabaseStorage(file, folder = "documents", uid = "") {
  validateFile(file);
  const safeFolder = String(folder || "documents")
    .split("/")
    .map((part) => sanitizeSegment(part, "docs"))
    .filter(Boolean)
    .join("/");
  const owner = currentUid(uid);
  const extFromMime = MIME_EXTENSIONS[String(file.type || "").toLowerCase()] || "";
  let safeName = sanitizeSegment(file.name || "document", "document");
  if (extFromMime && !/\.[a-z0-9]{2,5}$/i.test(safeName)) {
    safeName = `${safeName}.${extFromMime}`;
  }
  const rand = Math.random().toString(36).slice(2, 8);
  const objectPath = `${safeFolder}/${owner}/${Date.now()}_${rand}_${safeName}`;

  const { error } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type || "application/octet-stream",
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    throw new Error(formatSupabaseError(error, "Could not upload file to Supabase Storage."));
  }

  const { data: pub } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(objectPath);
  if (!pub || !pub.publicUrl) {
    throw new Error("Upload succeeded, but could not build public URL.");
  }
  return pub.publicUrl;
}

/**
 * Convert a base64 data: URL (e.g., contract scan or payment proof) to a Blob
 * and upload it to Supabase Storage, returning a lightweight HTTPS URL.
 */
async function uploadDataUrlToSupabaseStorage(dataUrl, fileName = "attachment", folder = "job_files", uid = "") {
  const str = String(dataUrl || "");
  if (!str) return "";
  if (/^https?:\/\//i.test(str)) return str;
  if (!str.startsWith("data:")) return str;

  const decoded = dataUrlToBlob(str);
  if (!decoded) return str;
  const { blob, mime } = decoded;
  const ext = MIME_EXTENSIONS[mime] || "bin";
  let finalName = sanitizeSegment(fileName || `attachment.${ext}`, `attachment.${ext}`);
  if (!/\.[a-z0-9]{2,5}$/i.test(finalName)) {
    finalName = `${finalName}.${ext}`;
  }
  const fileLike = typeof File === "function"
    ? new File([blob], finalName, { type: mime })
    : Object.assign(blob, { name: finalName });

  return uploadToSupabaseStorage(fileLike, folder, uid);
}

/**
 * Offload any embedded base64 files inside a job_flows object (contract scans,
 * contract history, payment receipt proofs) to Supabase Storage before saving
 * the JSONB row in PostgreSQL.
 */
async function offloadFlowFilesToSupabase(flow) {
  if (!flow || typeof flow !== "object") return flow;
  const copy = JSON.parse(JSON.stringify(flow));
  const flowFolderId = sanitizeSegment(copy.id || copy.jobId || "flow", "flow");
  const ownerUid = currentUid(copy.clientId || copy.agencyId || "");

  // 1. Active notarized contract file
  if (copy.contract && typeof copy.contract.fileData === "string" && copy.contract.fileData.startsWith("data:")) {
    try {
      const url = await uploadDataUrlToSupabaseStorage(
        copy.contract.fileData,
        copy.contract.fileName || "contract",
        `contracts/${flowFolderId}`,
        ownerUid
      );
      copy.contract.fileData = url;
      copy.contract.storageProvider = "supabase";
      delete copy.contract.fileOmitted;
      delete copy.contract.omitReason;
    } catch (err) {
      console.warn("Supabase contract upload fallback:", err.message || err);
    }
  }

  // 2. Prior contract uploads history
  if (copy.contract && Array.isArray(copy.contract.uploads)) {
    for (let i = 0; i < copy.contract.uploads.length; i += 1) {
      const item = copy.contract.uploads[i];
      if (item && typeof item.fileData === "string" && item.fileData.startsWith("data:")) {
        try {
          item.fileData = await uploadDataUrlToSupabaseStorage(
            item.fileData,
            item.fileName || `contract_${i + 1}`,
            `contracts/${flowFolderId}`,
            ownerUid
          );
          item.storageProvider = "supabase";
        } catch (err) {
          console.warn("Supabase contract history upload fallback:", err.message || err);
        }
      }
    }
  }

  // 3. Settlement payment receipt proof
  if (copy.settlement && copy.settlement.proof && typeof copy.settlement.proof.fileData === "string" && copy.settlement.proof.fileData.startsWith("data:")) {
    try {
      const url = await uploadDataUrlToSupabaseStorage(
        copy.settlement.proof.fileData,
        copy.settlement.proof.fileName || "payment_proof",
        `payment_proofs/${flowFolderId}`,
        ownerUid
      );
      copy.settlement.proof.fileData = url;
      copy.settlement.proof.storageProvider = "supabase";
    } catch (err) {
      console.warn("Supabase payment proof upload fallback:", err.message || err);
    }
  }

  return copy;
}

export {
  MAX_UPLOAD_BYTES,
  uploadToSupabaseStorage,
  uploadDataUrlToSupabaseStorage,
  offloadFlowFilesToSupabase,
};
