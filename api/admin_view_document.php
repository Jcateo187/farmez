<?php
/**
 * Serve uploaded registration documents to the admin UI (uploads/ only).
 */
ini_set('display_errors', 0);

$file = isset($_GET['file']) ? str_replace('\\', '/', (string) $_GET['file']) : '';
$file = ltrim($file, '/');

if ($file === '' || strpos($file, '..') !== false || stripos($file, 'uploads/') !== 0) {
    http_response_code(400);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Invalid file path';
    exit;
}

$baseDir = realpath(__DIR__ . '/../uploads');
$fullPath = realpath(__DIR__ . '/../' . $file);

if (!$baseDir || !$fullPath || !is_file($fullPath) || strpos($fullPath, $baseDir) !== 0) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'File not found';
    exit;
}

$ext = strtolower(pathinfo($fullPath, PATHINFO_EXTENSION));
$mimeMap = [
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'png' => 'image/png',
    'gif' => 'image/gif',
    'webp' => 'image/webp',
    'pdf' => 'application/pdf',
];
$mime = $mimeMap[$ext] ?? 'application/octet-stream';

header('Content-Type: ' . $mime);
header('Content-Length: ' . filesize($fullPath));
header('Cache-Control: private, max-age=3600');
readfile($fullPath);
