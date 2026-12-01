<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    adminEnsureUserColumns($pdo);

    $data = json_decode(file_get_contents("php://input"), true);

    $id = $data['id'] ?? $_POST['id'] ?? null;
    $role = $data['role'] ?? $_POST['role'] ?? null;

    if (!$id || !$role) {
        throw new Exception('Missing user ID or role');
    }

    $table = '';
    if ($role === 'agency') {
        $table = 'agencies';
    } else if ($role === 'client') {
        $table = 'clients';
    } else if ($role === 'worker') {
        $table = 'workers';
    }

    if (empty($table)) {
        throw new Exception('Invalid role');
    }

    $stmt = $pdo->prepare("SELECT status, is_verified, rejection_reason, decline_count FROM $table WHERE id = :id");
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($row) {
        $status = $row['status'] ?? 'pending';
        if (strtolower($status) === 'rejected') {
            $status = 'needs_resubmission';
        }

        echo json_encode([
            "status" => "success",
            "data" => [
                "status" => $status,
                "is_verified" => (int) ($row['is_verified'] ?? 0),
                "rejection_reason" => $row['rejection_reason'] ?? null,
                "decline_count" => (int) ($row['decline_count'] ?? 0),
                "can_resubmit" => adminCanResubmit($status),
                "can_chat" => adminCanChat($status),
            ]
        ]);
    } else {
        throw new Exception('User not found');
    }

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        "status" => "error",
        "message" => $e->getMessage()
    ]);
}
?>
