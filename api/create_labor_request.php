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

    $clientId = (int) ($data['client_id'] ?? 0);
    if ($clientId <= 0) {
        throw new Exception('client_id is required');
    }

    $stmt = $pdo->prepare('SELECT id, is_verified, status FROM clients WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $clientId]);
    $client = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$client) {
        throw new Exception('Client not found');
    }
    if ((int) ($client['is_verified'] ?? 0) !== 1 || strtolower($client['status'] ?? '') !== 'approved') {
        throw new Exception('Only verified clients can post job requests');
    }

    $title = trim($data['title'] ?? '');
    if ($title === '') {
        throw new Exception('Job title is required');
    }

    $skills = $data['skills'] ?? [];
    if (is_string($skills)) {
        $skills = postingJsonArray($skills);
    }
    if (!is_array($skills) || !count($skills)) {
        throw new Exception('Select at least one labor service tag');
    }

    $workersNeeded = max(1, (int) ($data['workers_needed'] ?? $data['workersNeeded'] ?? 1));
    $hourlyRate = isset($data['hourly_rate']) ? (float) $data['hourly_rate'] : (float) ($data['hourlyRate'] ?? 0);
    $durationWeeks = (int) ($data['duration_weeks'] ?? $data['durationWeeks'] ?? 0);
    $startDate = $data['start_date'] ?? $data['startDate'] ?? null;
    if ($startDate === '') {
        $startDate = null;
    }

    $endDate = $data['end_date'] ?? $data['endDate'] ?? null;
    if ($endDate === '') {
        $endDate = null;
    }
    $startTime = $data['start_time'] ?? $data['startTime'] ?? null;
    $endTime = $data['end_time'] ?? $data['endTime'] ?? null;
    if ($startTime === '') {
        $startTime = null;
    }
    if ($endTime === '') {
        $endTime = null;
    }

    $lat = $data['latitude'] ?? $data['lat'] ?? null;
    $lng = $data['longitude'] ?? $data['lng'] ?? null;
    $location = trim($data['location'] ?? $data['workLocation'] ?? '');
    if ($location === '' && $lat && $lng) {
        $location = round((float) $lat, 4) . ', ' . round((float) $lng, 4);
    }

    $insert = $pdo->prepare(
        'INSERT INTO labor_requests
         (client_id, title, work_type, skills, farm_category, workers_needed, location,
          latitude, longitude, start_date, end_date, start_time, end_time, duration_weeks, hourly_rate, notes, status)
         VALUES
         (:client_id, :title, :work_type, :skills, :farm_category, :workers_needed, :location,
          :latitude, :longitude, :start_date, :end_date, :start_time, :end_time, :duration_weeks, :hourly_rate, :notes, :status)'
    );
    $insert->execute([
        ':client_id' => $clientId,
        ':title' => $title,
        ':work_type' => trim($data['work_type'] ?? $data['workType'] ?? $skills[0]),
        ':skills' => json_encode(array_values($skills)),
        ':farm_category' => trim($data['farm_category'] ?? $data['farmCategory'] ?? 'General Agriculture'),
        ':workers_needed' => $workersNeeded,
        ':location' => $location,
        ':latitude' => $lat !== null && $lat !== '' ? $lat : null,
        ':longitude' => $lng !== null && $lng !== '' ? $lng : null,
        ':start_date' => $startDate,
        ':end_date' => $endDate,
        ':start_time' => $startTime,
        ':end_time' => $endTime,
        ':duration_weeks' => $durationWeeks > 0 ? $durationWeeks : null,
        ':hourly_rate' => $hourlyRate > 0 ? $hourlyRate : null,
        ':notes' => trim($data['notes'] ?? ''),
        ':status' => 'Matching Agencies',
    ]);

    $requestId = (int) $pdo->lastInsertId();

    $jobForMatch = [
        'location' => $location,
        'hourlyRate' => $hourlyRate,
        'skills' => $skills,
    ];
    $agencies = postingFetchVerifiedAgencies($pdo);
    $ranked = [];
    foreach ($agencies as $agency) {
        $agency['compatibility'] = postingComputeCompatibility($jobForMatch, $agency);
        $ranked[] = $agency;
    }
    usort($ranked, fn ($a, $b) => $b['compatibility'] <=> $a['compatibility']);
    $top3 = array_slice($ranked, 0, 3);
    postingSaveMatches($pdo, $requestId, $top3);

    $fetch = $pdo->prepare(
        'SELECT lr.*, a.agency_name AS selected_agency_name
         FROM labor_requests lr
         LEFT JOIN agencies a ON a.id = lr.selected_agency_id
         WHERE lr.id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $requestId]);
    $row = $fetch->fetch(PDO::FETCH_ASSOC);

    echo json_encode([
        'status' => 'success',
        'message' => 'Job request posted successfully',
        'data' => [
            'job' => postingLaborRequestRowToJob($row),
            'matches' => $top3,
        ],
    ]);
} catch (PDOException $e) {
    error_log('create_labor_request PDO: ' . $e->getMessage());
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => 'Database error: ' . $e->getMessage()]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
