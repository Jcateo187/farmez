<?php
header('Content-Type: application/json');
ini_set('display_errors', 0);
include '../db.php';
require_once __DIR__ . '/posting_db_helpers.php';

try {
    postingEnsureTables($pdo);

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        throw new Exception('Invalid request method');
    }

    $data = json_decode(file_get_contents('php://input'), true);
    if (!$data) {
        $data = $_POST;
    }

    $agencyId = (int) ($data['agency_id'] ?? 0);
    if ($agencyId <= 0) {
        throw new Exception('agency_id is required');
    }

    $stmt = $pdo->prepare('SELECT id, is_verified, status FROM agencies WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $agencyId]);
    $agency = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$agency) {
        throw new Exception('Agency not found');
    }
    if ((int) ($agency['is_verified'] ?? 0) !== 1 || strtolower($agency['status'] ?? '') !== 'approved') {
        throw new Exception('Only verified agencies can post worker listings');
    }

    $title = trim($data['title'] ?? '');
    if ($title === '') {
        throw new Exception('Listing title is required');
    }

    $serviceTypes = $data['service_types'] ?? $data['serviceTypes'] ?? [];
    if (is_string($serviceTypes)) {
        $serviceTypes = postingJsonArray($serviceTypes);
    }
    if (!is_array($serviceTypes)) {
        $serviceTypes = [];
    }

    $workersAvailable = max(0, (int) ($data['workers_available'] ?? $data['workersAvailable'] ?? 0));
    $rateMin = isset($data['hourly_rate_min']) ? (float) $data['hourly_rate_min'] : (float) ($data['hourlyRateMin'] ?? 0);
    $rateMax = isset($data['hourly_rate_max']) ? (float) $data['hourly_rate_max'] : (float) ($data['hourlyRateMax'] ?? 0);

    $insert = $pdo->prepare(
        'INSERT INTO agency_listings
         (agency_id, title, description, service_types, workers_available,
          hourly_rate_min, hourly_rate_max, service_area, latitude, longitude, status)
         VALUES
         (:agency_id, :title, :description, :service_types, :workers_available,
          :hourly_rate_min, :hourly_rate_max, :service_area, :latitude, :longitude, :status)'
    );
    $insert->execute([
        ':agency_id' => $agencyId,
        ':title' => $title,
        ':description' => trim($data['description'] ?? ''),
        ':service_types' => json_encode(array_values($serviceTypes)),
        ':workers_available' => $workersAvailable,
        ':hourly_rate_min' => $rateMin > 0 ? $rateMin : null,
        ':hourly_rate_max' => $rateMax > 0 ? $rateMax : null,
        ':service_area' => trim($data['service_area'] ?? $data['serviceArea'] ?? ''),
        ':latitude' => $data['latitude'] ?? null,
        ':longitude' => $data['longitude'] ?? null,
        ':status' => 'active',
    ]);

    $listingId = (int) $pdo->lastInsertId();
    $fetch = $pdo->prepare(
        'SELECT al.*, a.agency_name FROM agency_listings al
         INNER JOIN agencies a ON a.id = al.agency_id
         WHERE al.id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $listingId]);
    $row = $fetch->fetch(PDO::FETCH_ASSOC);

    echo json_encode([
        'status' => 'success',
        'message' => 'Agency worker listing posted successfully',
        'data' => [
            'id' => $listingId,
            'agency_id' => $agencyId,
            'agency_name' => $row['agency_name'] ?? '',
            'title' => $row['title'],
            'description' => $row['description'],
            'service_types' => postingJsonArray($row['service_types'] ?? '[]'),
            'workers_available' => (int) $row['workers_available'],
            'hourly_rate_min' => $row['hourly_rate_min'],
            'hourly_rate_max' => $row['hourly_rate_max'],
            'service_area' => $row['service_area'],
            'status' => $row['status'],
            'created_at' => $row['created_at'],
        ],
    ]);
} catch (PDOException $e) {
    error_log('create_agency_listing PDO: ' . $e->getMessage());
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Database error: ' . $e->getMessage()]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
