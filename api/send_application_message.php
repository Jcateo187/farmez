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
    $role = $_POST['role'] ?? null;
    $message = trim($_POST['message'] ?? '');

    if (!$id || !$role) {
        throw new Exception('Missing user ID or role');
    }

    if (!in_array($role, ['agency', 'client'], true)) {
        throw new Exception('Invalid role');
    }

    if ($message === '') {
        throw new Exception('Message cannot be empty');
    }

    if (strlen($message) > 2000) {
        throw new Exception('Message is too long (max 2000 characters)');
    }

    adminEnsureUserColumns($pdo);
    $table = $role === 'agency' ? 'agencies' : 'clients';
    $stmt = $pdo->prepare("SELECT status FROM {$table} WHERE id = :id");
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        throw new Exception('Account not found');
    }

    $status = strtolower($row['status'] ?? '');
    if (!adminCanChat($status)) {
        throw new Exception('Chat is only available after your final application attempt has failed');
    }

    $senderRole = $role;
    $stmt = $pdo->prepare(
        "INSERT INTO application_messages (user_type, user_id, sender_role, message)
         VALUES (:user_type, :user_id, :sender_role, :message)"
    );
    $stmt->execute([
        ':user_type' => $role,
        ':user_id' => $id,
        ':sender_role' => $senderRole,
        ':message' => $message,
    ]);

    echo json_encode([
        'status' => 'success',
        'message' => 'Message sent',
        'data' => [
            'id' => (int) $pdo->lastInsertId(),
            'sender_role' => $senderRole,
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
