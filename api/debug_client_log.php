<?php
header('Content-Type: application/json');
$logFile = dirname(__DIR__) . '/debug-f2624d.log';
$body = file_get_contents('php://input');
if ($body !== false && $body !== '') {
    file_put_contents($logFile, $body . "\n", FILE_APPEND);
}
echo json_encode(['ok' => true]);
