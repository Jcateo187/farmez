<?php
// One-off CLI test for register_agency.php — run: php test_register_api.php
$testId = time();
$email = "test{$testId}@farmez.local";
$boundary = '----FarmEZTest' . $testId;
$lat = '10.6765';
$lng = '122.9509';

$fields = [
    'agencyName' => 'Debug Test Agency',
    'contactNumber' => '+639171234567',
    'email' => $email,
    'password' => 'testpass123',
    'serviceAreas' => '["Bacolod City"]',
    'jobTypes' => '["Harvesting"]',
    'latitude' => $lat,
    'longitude' => $lng,
];

$png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
$tmpId = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "farmez_id_{$testId}.png";
$tmpClr = sys_get_temp_dir() . DIRECTORY_SEPARATOR . "farmez_clr_{$testId}.png";
file_put_contents($tmpId, $png);
file_put_contents($tmpClr, $png);

$body = '';
foreach ($fields as $name => $value) {
    $body .= "--{$boundary}\r\nContent-Disposition: form-data; name=\"{$name}\"\r\n\r\n{$value}\r\n";
}
foreach ([['idUpload', $tmpId], ['clearanceUpload', $tmpClr]] as [$name, $path]) {
    $filename = basename($path);
    $content = file_get_contents($path);
    $body .= "--{$boundary}\r\nContent-Disposition: form-data; name=\"{$name}\"; filename=\"{$filename}\"\r\nContent-Type: image/png\r\n\r\n{$content}\r\n";
}
$body .= "--{$boundary}--\r\n";

$ch = curl_init('http://localhost/farmez-main/farmez/api/register_agency.php');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $body,
    CURLOPT_HTTPHEADER => ["Content-Type: multipart/form-data; boundary={$boundary}"],
    CURLOPT_RETURNTRANSFER => true,
]);
$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

@unlink($tmpId);
@unlink($tmpClr);

$result = [
    'httpCode' => $httpCode,
    'response' => $response,
    'email' => $email,
];
file_put_contents(__DIR__ . '/test_register_result.json', json_encode($result, JSON_PRETTY_PRINT));
echo json_encode($result, JSON_PRETTY_PRINT);
