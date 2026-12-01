<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/posting_db_helpers.php';

try {
    postingEnsureTables($pdo);

    $agencyId = isset($_GET['agency_id']) ? (int) $_GET['agency_id'] : 0;
    $status = trim($_GET['status'] ?? 'active');

    $sql = 'SELECT al.*, a.agency_name, a.is_verified
            FROM agency_listings al
            INNER JOIN agencies a ON a.id = al.agency_id
            WHERE 1=1';
    $params = [];

    if ($agencyId > 0) {
        $sql .= ' AND al.agency_id = :agency_id';
        $params[':agency_id'] = $agencyId;
    }
    if ($status !== '' && $status !== 'all') {
        $sql .= ' AND al.status = :status';
        $params[':status'] = $status;
    }

    $sql .= ' ORDER BY al.created_at DESC LIMIT 100';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $listings = array_map(function ($row) {
        return [
            'id' => (int) $row['id'],
            'agency_id' => (int) $row['agency_id'],
            'agency_name' => $row['agency_name'],
            'title' => $row['title'],
            'description' => $row['description'],
            'service_types' => postingJsonArray($row['service_types'] ?? '[]'),
            'workers_available' => (int) $row['workers_available'],
            'hourly_rate_min' => $row['hourly_rate_min'],
            'hourly_rate_max' => $row['hourly_rate_max'],
            'service_area' => $row['service_area'],
            'latitude' => $row['latitude'],
            'longitude' => $row['longitude'],
            'status' => $row['status'],
            'verified' => (int) ($row['is_verified'] ?? 0) === 1,
            'created_at' => $row['created_at'],
        ];
    }, $rows);

    echo json_encode([
        'status' => 'success',
        'data' => $listings,
    ]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
