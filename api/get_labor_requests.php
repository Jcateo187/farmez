<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/posting_db_helpers.php';

try {
    postingEnsureTables($pdo);

    $clientId = (int) ($_GET['client_id'] ?? $_POST['client_id'] ?? 0);
    if ($clientId <= 0) {
        throw new Exception('client_id is required');
    }

    $stmt = $pdo->prepare(
        'SELECT lr.*, a.agency_name AS selected_agency_name
         FROM labor_requests lr
         LEFT JOIN agencies a ON a.id = lr.selected_agency_id
         WHERE lr.client_id = :cid
         ORDER BY lr.date_posted DESC, lr.id DESC'
    );
    $stmt->execute([':cid' => $clientId]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $jobs = array_map('postingLaborRequestRowToJob', $rows);

    $matches = [];
    if (count($rows)) {
        $ids = array_column($rows, 'id');
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $mStmt = $pdo->prepare(
            "SELECT jm.labor_request_id, jm.agency_id, jm.compatibility_score, jm.match_rank,
                    a.agency_name, a.service_areas, a.job_types, a.latitude, a.longitude,
                    a.is_verified, a.status, a.created_at
             FROM job_matches jm
             INNER JOIN agencies a ON a.id = jm.agency_id
             WHERE jm.labor_request_id IN ($placeholders)
             ORDER BY jm.labor_request_id, jm.match_rank ASC"
        );
        $mStmt->execute($ids);
        foreach ($mStmt->fetchAll(PDO::FETCH_ASSOC) as $m) {
            $rid = 'lr_' . $m['labor_request_id'];
            if (!isset($matches[$rid])) {
                $matches[$rid] = [];
            }
            $card = postingAgencyToCard($m);
            $card['compatibility'] = (float) $m['compatibility_score'];
            $matches[$rid][] = $card;
        }
    }

    echo json_encode([
        'status' => 'success',
        'data' => [
            'jobs' => $jobs,
            'matches' => $matches,
        ],
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
