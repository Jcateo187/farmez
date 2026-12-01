<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';

try {
    $cols = $pdo->query('SHOW COLUMNS FROM workers')->fetchAll(PDO::FETCH_COLUMN);
    $hasStatus = in_array('status', $cols, true);
    $hasAvailable = in_array('is_available', $cols, true);

    $statusSelect = $hasStatus ? 'status' : "'active' AS status";
    $verifiedSelect = $hasAvailable ? 'is_available AS is_verified' : '1 AS is_verified';

    $sql = "SELECT id, first_name, last_name, username, email, phone, age, skills, agency_id,
            created_at, {$statusSelect}, {$verifiedSelect}
            FROM workers ORDER BY created_at DESC";
    $workers = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);

    foreach ($workers as &$row) {
        $row['name'] = trim($row['first_name'] . ' ' . $row['last_name']);
        $row['is_verified'] = (int) ($row['is_verified'] ?? 1);
        $status = strtolower($row['status'] ?? 'active');
        if ($status === 'active' || ((int) $row['is_verified'] === 1 && $status !== 'rejected' && $status !== 'pending')) {
            $row['status'] = 'approved';
        } elseif ($status === 'rejected' || $status === 'suspended') {
            $row['status'] = 'rejected';
        } elseif ($status === 'pending' || (int) $row['is_verified'] === 0) {
            $row['status'] = 'pending';
        } else {
            $row['status'] = 'pending';
        }
        $row['type'] = 'worker';
    }
    unset($row);

    echo json_encode(['status' => 'success', 'data' => $workers]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
