<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

try {
    adminEnsureUserColumns($pdo);

    $agencyCols = $pdo->query('SHOW COLUMNS FROM agencies')->fetchAll(PDO::FETCH_COLUMN);
    $hasReasonAgency = in_array('rejection_reason', $agencyCols, true);
    $reasonAgency = $hasReasonAgency ? 'rejection_reason' : 'NULL AS rejection_reason';

    $hasDeclineAgency = in_array('decline_count', $agencyCols, true);
    $declineAgency = $hasDeclineAgency ? 'decline_count' : '0 AS decline_count';

    $stmt = $pdo->query(
        "SELECT id, agency_name AS name, email, contact_number AS phone,
                is_verified, status, created_at, {$reasonAgency}, {$declineAgency}, 'agency' AS type
         FROM agencies ORDER BY created_at DESC"
    );
    $agencies = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $clientCols = $pdo->query('SHOW COLUMNS FROM clients')->fetchAll(PDO::FETCH_COLUMN);
    $hasReasonClient = in_array('rejection_reason', $clientCols, true);
    $reasonClient = $hasReasonClient ? 'rejection_reason' : 'NULL AS rejection_reason';

    $hasDeclineClient = in_array('decline_count', $clientCols, true);
    $declineClient = $hasDeclineClient ? 'decline_count' : '0 AS decline_count';

    $stmt = $pdo->query(
        "SELECT id, full_name AS name, email, contact AS phone,
                is_verified, status, created_at, {$reasonClient}, {$declineClient}, 'client' AS type
         FROM clients ORDER BY created_at DESC"
    );
    $clients = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $users = array_merge($agencies, $clients);

    foreach ($users as &$row) {
        $row['is_verified'] = (int) $row['is_verified'];
        $status = strtolower($row['status'] ?? 'pending');
        if ($status === 'rejected') {
            $status = 'needs_resubmission';
        }
        $row['status'] = $status ?: 'pending';
        $row['phone'] = $row['phone'] ?? '';
        $row['rejection_reason'] = $row['rejection_reason'] ?? null;
        $row['decline_count'] = (int) ($row['decline_count'] ?? 0);
    }
    unset($row);

    usort($users, function ($a, $b) {
        return strtotime($b['created_at']) - strtotime($a['created_at']);
    });

    echo json_encode([
        'status' => 'success',
        'data' => $users,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
