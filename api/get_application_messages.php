<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

adminEnsureMessagesTable($pdo);

try {
    $id = $_GET['id'] ?? $_POST['id'] ?? null;
    $role = $_GET['role'] ?? $_POST['role'] ?? null;

    if (!$id || !$role) {
        throw new Exception('Missing user ID or role');
    }

    if (!in_array($role, ['agency', 'client'], true)) {
        throw new Exception('Invalid role');
    }

    $stmt = $pdo->prepare(
        "SELECT id, sender_role, message, created_at
         FROM application_messages
         WHERE user_type = :role AND user_id = :id
         ORDER BY created_at ASC"
    );
    $stmt->execute([':role' => $role, ':id' => $id]);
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
