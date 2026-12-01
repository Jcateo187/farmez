<?php
/**
 * FarmEZ SMS relay for password-reset codes (Semaphore gateway).
 *
 * Only used when js/farmez-otp-config.js sets smsMode to 'semaphore'. It exists
 * as an alternative to Firebase phone auth, which needs the Blaze plan and a
 * billing account.
 *
 * Setup:
 *   1. Register at https://semaphore.co and get your API key.
 *   2. Add it to db.local.php (not committed), which overrides the default:
 *          define('SEMAPHORE_API_KEY', 'your-key-here');
 *   3. Load prepaid credits in the Semaphore dashboard.
 *
 * Until a key is present this returns not_configured, and the browser quietly
 * falls back to showing the code on screen so the demo still works.
 *
 * The message text is composed by the browser; this endpoint only relays it so
 * the API key never reaches the client.
 */

header('Content-Type: application/json');
http_response_code(403);
echo json_encode(['ok' => false, 'error' => 'SMS relay is disabled for beta. Password reset uses email.']);
exit;

// db.local.php is gitignored, so the key never lands in the repo.
if (file_exists(__DIR__ . '/../db.local.php')) {
    require __DIR__ . '/../db.local.php';
}

if (!defined('SEMAPHORE_API_KEY')) {
    define('SEMAPHORE_API_KEY', 'YOUR_SEMAPHORE_API_KEY');
}
if (!defined('SEMAPHORE_SENDER')) {
    // Must be an alphanumeric sender name approved in your Semaphore account.
    // 'SEMAPHORE' is the shared default that works without approval.
    define('SEMAPHORE_SENDER', 'SEMAPHORE');
}

const SEMAPHORE_ENDPOINT = 'https://api.semaphore.co/api/v4/messages';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'POST required.']);
    exit;
}

$input   = json_decode(file_get_contents('php://input'), true) ?: [];
$number  = trim($input['number']  ?? '');
$message = trim($input['message'] ?? '');

if ($number === '' || $message === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Number and message are required.']);
    exit;
}

if (SEMAPHORE_API_KEY === 'YOUR_SEMAPHORE_API_KEY' || SEMAPHORE_API_KEY === '') {
    // Not an error: the caller treats this as "fall back to demo mode".
    echo json_encode([
        'success'        => false,
        'not_configured' => true,
        'message'        => "SMS gateway is not configured yet. Add define('SEMAPHORE_API_KEY', '...') to db.local.php.",
    ]);
    exit;
}

$ch = curl_init(SEMAPHORE_ENDPOINT);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST           => true,
    CURLOPT_TIMEOUT        => 20,
    CURLOPT_POSTFIELDS     => http_build_query([
        'apikey'     => SEMAPHORE_API_KEY,
        'number'     => $number,
        'message'    => $message,
        'sendername' => SEMAPHORE_SENDER,
    ]),
]);

$response = curl_exec($ch);
$status   = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$error    = curl_error($ch);
curl_close($ch);

if ($response === false) {
    http_response_code(502);
    echo json_encode(['success' => false, 'message' => 'Could not reach the SMS gateway: ' . $error]);
    exit;
}

$decoded = json_decode($response, true);

if ($status < 200 || $status >= 300) {
    // Semaphore reports validation problems as { field: ["reason", ...] }.
    $reason = '';
    if (is_array($decoded)) {
        foreach ($decoded as $field => $messages) {
            $text = is_array($messages) ? implode(' ', $messages) : (string) $messages;
            $reason .= (is_string($field) ? $field . ': ' : '') . $text . ' ';
        }
    }
    $reason = trim($reason);

    http_response_code(502);
    echo json_encode([
        'success' => false,
        'message' => $reason !== ''
            ? 'SMS gateway rejected the request. ' . $reason
            : 'SMS gateway returned HTTP ' . $status,
    ]);
    exit;
}

echo json_encode(['success' => true]);
