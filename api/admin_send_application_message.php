<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/admin_db_helpers.php';

adminEnsureMessagesTable($pdo);

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $id = $_POST['id'] ?? null;
    $type = $_POST['type'] ?? null;
    $message = trim($_POST['message'] ?? '');

    if (!$id || !$type) {
        throw new Exception('Missing user ID or type');
    }

    if (!in_array($type, ['agency', 'client'], true)) {
        throw new Exception('Invalid user type');
    }

    if ($message === '') {
        throw new Exception('Message cannot be empty');
    }

    if (strlen($message) > 2000) {
        throw new Exception('Message is too long (max 2000 characters)');
    }

    $stmt = $pdo->prepare(
        "INSERT INTO application_messages (user_type, user_id, sender_role, message)
         VALUES (:user_type, :user_id, 'admin', :message)"
    );
    $stmt->execute([
        ':user_type' => $type,
        ':user_id' => $id,
        ':message' => $message,
    ]);

    echo json_encode([
        'status' => 'success',
        'message' => 'Reply sent',
        'data' => [
            'id' => (int) $pdo->lastInsertId(),
            'sender_role' => 'admin',
            'message' => $message,
            'created_at' => date('Y-m-d H:i:s'),
        ],
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'status' => 'error',
        'message' => $e->getMessage(),
    ]);
}
