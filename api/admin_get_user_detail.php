<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

function fetchAgencyWorkers(PDO $pdo, int $agencyId): array
{
    if (!adminTableExists($pdo, 'workers')) {
        return [];
    }
    $cols = $pdo->query('SHOW COLUMNS FROM workers')->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('agency_id', $cols, true)) {
        return [];
    }
    $nameExpr = in_array('first_name', $cols, true) && in_array('last_name', $cols, true)
        ? "TRIM(CONCAT(COALESCE(first_name,''), ' ', COALESCE(last_name,''))) AS name"
        : (in_array('username', $cols, true) ? 'username AS name' : "'Worker' AS name");
    $skills = in_array('skills', $cols, true) ? 'skills' : "'' AS skills";
    $statusCol = in_array('status', $cols, true) ? 'status' : "'active' AS status";
    $availCol = in_array('is_available', $cols, true) ? 'is_available' : '1 AS is_available';

    $stmt = $pdo->prepare(
        "SELECT id, {$nameExpr}, {$skills}, {$statusCol}, {$availCol}
         FROM workers WHERE agency_id = :aid ORDER BY id DESC LIMIT 50"
    );
    $stmt->execute([':aid' => $agencyId]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$r) {
        $r['active_status'] = ((int) ($r['is_available'] ?? 1) === 1 && strtolower($r['status'] ?? 'active') !== 'rejected')
            ? 'Active' : 'Inactive';
    }
    unset($r);
    return $rows;
}

function fetchClientRequests(PDO $pdo, int $clientId): array
{
    if (!adminTableExists($pdo, 'labor_requests')) {
        return [];
    }
    $cols = $pdo->query('SHOW COLUMNS FROM labor_requests')->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('client_id', $cols, true)) {
        return [];
    }
    $titleCol = in_array('title', $cols, true) ? 'title' : (in_array('job_title', $cols, true) ? 'job_title AS title' : "'Labor request' AS title");
    $statusCol = in_array('status', $cols, true) ? 'status' : "'pending' AS status";
    $createdCol = in_array('created_at', $cols, true) ? 'created_at' : 'NULL AS created_at';

    $stmt = $pdo->prepare(
        "SELECT id, {$titleCol}, {$statusCol}, {$createdCol}
         FROM labor_requests WHERE client_id = :cid ORDER BY id DESC LIMIT 30"
    );
    $stmt->execute([':cid' => $clientId]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$r) {
        $s = strtolower($r['status'] ?? 'pending');
        $r['active_status'] = in_array($s, ['active', 'approved', 'in_progress', 'ongoing'], true) ? 'Active' : ucfirst($s);
    }
    unset($r);
    return $rows;
}

try {
    adminEnsureUserColumns($pdo);

    $id = isset($_GET['id']) ? (int) $_GET['id'] : (int) ($_POST['id'] ?? 0);
    $type = strtolower(trim($_GET['type'] ?? $_POST['type'] ?? ''));

    if ($id <= 0 || !in_array($type, ['agency', 'client'], true)) {
        throw new Exception('Invalid id or type');
    }

    if ($type === 'agency') {
        $stmt = $pdo->prepare(
            'SELECT id, agency_name AS name, email, contact_number AS phone, service_areas, job_types,
                    id_document, clearance_document, latitude, longitude, is_verified, status,
                    rejection_reason, created_at
             FROM agencies WHERE id = :id LIMIT 1'
        );
    } else {
        $stmt = $pdo->prepare(
            'SELECT c.id, c.full_name AS name, c.email, c.contact AS phone, c.farm_location,
                    c.residential_address, c.id_document, c.selfie_document, c.title_document,
                    c.agency_id, c.latitude, c.longitude, c.is_verified, c.status,
                    c.rejection_reason, c.rejection_notes, c.created_at, a.agency_name AS linked_agency_name
             FROM clients c
             LEFT JOIN agencies a ON a.id = c.agency_id
             WHERE c.id = :id LIMIT 1'
        );
    }

    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        throw new Exception('Record not found');
    }

    $row['type'] = $type;
    $row['is_verified'] = (int) ($row['is_verified'] ?? 0);
    $row['status'] = $row['status'] ?? 'pending';
    if (strtolower($row['status']) === 'rejected') {
        $row['status'] = 'needs_resubmission';
    }
    $row['rejection_reason'] = $row['rejection_reason'] ?? null;
    $row['rejection_notes'] = $row['rejection_notes'] ?? null;
    $row['id_document'] = adminNormalizeUploadPath($row['id_document'] ?? null);
    if ($type === 'agency') {
        $row['clearance_document'] = adminNormalizeUploadPath($row['clearance_document'] ?? null);
    } else {
        $row['residential_address'] = $row['residential_address'] ?? null;
        $row['selfie_document'] = adminNormalizeUploadPath($row['selfie_document'] ?? null);
        $row['title_document'] = adminNormalizeUploadPath($row['title_document'] ?? null);
    }

    if ($type === 'agency') {
        $areas = json_decode($row['service_areas'] ?? '[]', true);
        $jobs = json_decode($row['job_types'] ?? '[]', true);
        if (!is_array($areas)) {
            $areas = [];
        }
        if (!is_array($jobs)) {
            $jobs = [];
        }
        $row['agency_description'] = trim(
            'Labor agency serving ' . (count($areas) ? implode(', ', $areas) : 'Negros Occidental')
            . '. Specializes in: ' . (count($jobs) ? implode(', ', $jobs) : 'general farm labor') . '.'
        );
        $row['laborer_profiles'] = fetchAgencyWorkers($pdo, $id);
    } else {
        $row['submitted_requests'] = fetchClientRequests($pdo, $id);
    }

    echo json_encode([
        'status' => 'success',
        'data' => $row,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
