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
    $baseReason = adminNormalizeRejectReason($_POST['reason'] ?? '');
    $notes = trim((string) ($_POST['notes'] ?? $_POST['rejection_notes'] ?? ''));
    $reason = adminFormatRejectReason($baseReason, $notes);

    if (!$id || !$type) {
        throw new Exception('Missing user ID or type');
    }

    $table = ($type === 'agency') ? 'agencies' : (($type === 'client') ? 'clients' : null);
    if (!$table) {
        throw new Exception('Invalid user type');
    }

    adminEnsureUserColumns($pdo);

    $stmt = $pdo->prepare("SELECT id, status, decline_count FROM {$table} WHERE id = :id");
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        throw new Exception('No account found to decline with that ID');
    }

    $currentStatus = strtolower($row['status'] ?? 'pending');
    if ($currentStatus === 'rejected') {
        $currentStatus = 'needs_resubmission';
    }
    if ($currentStatus === 'application_failed') {
        throw new Exception('This application has already failed and cannot be declined again. You may still approve it manually.');
    }

    $declineCount = (int) ($row['decline_count'] ?? 0) + 1;
    $newStatus = adminStatusAfterDecline($declineCount);

    $sql = "UPDATE {$table} SET is_verified = 0, status = :status, rejection_reason = :reason, rejection_notes = :notes, decline_count = :decline_count
            WHERE id = :id";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':id' => $id,
        ':status' => $newStatus,
        ':reason' => $reason,
        ':notes' => $notes !== '' ? $notes : null,
        ':decline_count' => $declineCount,
    ]);

    echo json_encode([
        'status' => 'success',
        'message' => $newStatus === 'application_failed'
            ? 'Application declined — no further attempts remaining'
            : 'Application declined — applicant may re-submit documents',
        'reason' => $reason,
        'notes' => $notes !== '' ? $notes : null,
        'application_status' => $newStatus,
        'decline_count' => $declineCount,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
