<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $id = $_POST['id'] ?? null;
    $action = $_POST['action'] ?? '';

    if (!$id) {
        throw new Exception('Missing worker ID');
    }

    $cols = $pdo->query('SHOW COLUMNS FROM workers')->fetchAll(PDO::FETCH_COLUMN);
    $hasStatus = in_array('status', $cols, true);
    $hasAvailable = in_array('is_available', $cols, true);

    if ($action === 'approve') {
        $sets = [];
        if ($hasStatus) {
            $sets[] = "status = 'approved'";
        }
        if ($hasAvailable) {
            $sets[] = 'is_available = 1';
        }
        if (!$sets) {
            throw new Exception('Workers table has no status columns to update');
        }
        $sql = 'UPDATE workers SET ' . implode(', ', $sets) . ' WHERE id = :id';
    } elseif ($action === 'reject') {
        $sets = [];
        if ($hasStatus) {
            $sets[] = "status = 'rejected'";
        }
        if ($hasAvailable) {
            $sets[] = 'is_available = 0';
        }
        if (!$sets) {
            throw new Exception('Workers table has no status columns to update');
        }
        $sql = 'UPDATE workers SET ' . implode(', ', $sets) . ' WHERE id = :id';
    } else {
        throw new Exception('Invalid action');
    }

    $stmt = $pdo->prepare($sql);
    $stmt->execute([':id' => $id]);

    if ($stmt->rowCount() === 0) {
        throw new Exception('Worker not found or no change made');
    }

    echo json_encode(['status' => 'success', 'message' => 'Worker updated']);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
