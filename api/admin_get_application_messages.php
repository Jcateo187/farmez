<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

adminEnsureMessagesTable($pdo);

try {
    $id = $_GET['id'] ?? $_POST['id'] ?? null;
    $type = $_GET['type'] ?? $_POST['type'] ?? null;

    if (!$id || !$type) {
        throw new Exception('Missing user ID or type');
    }

    if (!in_array($type, ['agency', 'client'], true)) {
        throw new Exception('Invalid user type');
    }

    $stmt = $pdo->prepare(
        "SELECT id, sender_role, message, created_at
         FROM application_messages
         WHERE user_type = :type AND user_id = :id
         ORDER BY created_at ASC"
    );
    $stmt->execute([':type' => $type, ':id' => $id]);
    $messages = $stmt->fetchAll(PDO::FETCH_ASSOC);

    echo json_encode([
        'status' => 'success',
        'data' => $messages,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
