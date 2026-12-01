<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $id = $_POST['id'] ?? null;
    $type = $_POST['type'] ?? null;

    if (!$id || !$type) {
        throw new Exception('Missing user ID or type');
    }

    $table = ($type === 'agency') ? 'agencies' : (($type === 'client') ? 'clients' : null);
    if (!$table) {
        throw new Exception('Invalid user type');
    }

    adminEnsureUserColumns($pdo);

    $sql = "UPDATE {$table} SET is_verified = 1, status = 'approved', rejection_reason = NULL, rejection_notes = NULL, decline_count = 0
            WHERE id = :id AND status IN ('pending', 'needs_resubmission', 'rejected', 'application_failed')";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);

    if ($stmt->rowCount() === 0) {
        throw new Exception('Only pending or declined applications can be approved');
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'User verified successfully',
        'application_status' => 'approved',
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
