<?php
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit('Method not allowed');
}

// --- Collect inputs ---
$name     = trim($_POST['name']     ?? '');
$email    = strtolower(trim($_POST['email'] ?? ''));
$phone    = trim($_POST['phone']    ?? '');
$message  = trim($_POST['message']  ?? '');
$artwork  = trim($_POST['art']      ?? '');
$honeypot = trim($_POST['info']     ?? '');
$token    = trim($_POST['form_token'] ?? '');
$formTs   = trim($_POST['form_ts']  ?? '');

// --- Return-page allowlist ---
$returnPage = $_POST['return_to'] ?? 'index.html';
if (!in_array($returnPage, ['index.html', 'contact.html', 'gallery.html'], true)) {
    $returnPage = 'index.html';
}

$artParam = ctype_digit($artwork) ? $artwork : '';
$redirect = static function (string $status) use ($returnPage, $artParam): void {
    $query = ['status' => $status];
    if (in_array($returnPage, ['contact.html', 'gallery.html'], true) && $artParam !== '') {
        $query['art'] = $artParam;
    }
    header('Location: ' . $returnPage . '?' . http_build_query($query), true, 303);
    exit;
};

// --- Spam protection 1: honeypot (must be empty) ---
if ($honeypot !== '') {
    $redirect('error');
}

// --- Spam protection 2: JS token (empty = no JS = likely bot) ---
// Token is btoa(reversed host + UTC date), set by JS at page load.
// We rebuild the expected value server-side and compare.
$expectedRaw = strrev($_SERVER['HTTP_HOST'] ?? 'sqkz.art') . gmdate('D M j Y');
$expectedToken = base64_encode($expectedRaw);
if ($token === '' || !hash_equals($expectedToken, $token)) {
    $redirect('error');
}

// --- Spam protection 3: submit time check (reject if < 3 seconds after page load) ---
if ($formTs === '' || !ctype_digit($formTs)) {
    $redirect('error');
}
$elapsedMs = (int) round(microtime(true) * 1000) - (int) $formTs;
if ($elapsedMs < 3000) {   // submitted in under 3 seconds — almost certainly a bot
    $redirect('error');
}

// --- Spam protection 4: IP rate limiting (max 3 submissions per hour) ---
$rateDir  = sys_get_temp_dir() . '/sqkz_rate';
$ip       = preg_replace('/[^a-f0-9:.]/', '', $_SERVER['REMOTE_ADDR'] ?? '');
$rateFile = $rateDir . '/' . hash('sha256', $ip) . '.json';

if (!is_dir($rateDir)) {
    @mkdir($rateDir, 0700, true);
}

$now      = time();
$window   = 3600;   // 1 hour
$maxHits  = 3;

$hits = [];
if (file_exists($rateFile)) {
    $hits = json_decode(file_get_contents($rateFile), true) ?? [];
}
// Drop entries outside the rolling window
$hits = array_values(array_filter($hits, fn($t) => ($now - $t) < $window));

if (count($hits) >= $maxHits) {
    $redirect('error');
}

$hits[] = $now;
file_put_contents($rateFile, json_encode($hits), LOCK_EX);

// --- Basic field validation ---
$name    = str_replace(["\r", "\n"], '', $name);
$phone   = str_replace(["\r", "\n"], '', $phone);

if ($name === '' || $message === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $redirect('error');
}

$phoneDigits = preg_replace('/\D/', '', $phone);
if ($phone !== '' && (
    !preg_match('/^\+?[0-9().\s-]+$/', $phone) ||
    strlen($phoneDigits) < 7 ||
    strlen($phoneDigits) > 15
)) {
    $redirect('error');
}

$artworkName = $artParam === '' ? 'Not specified' : 'Unknown';
if ($artParam !== '') {
    $artworkDataPath = __DIR__ . '/data/Artwork_data_js.csv';
    $artworkData = fopen($artworkDataPath, 'r');
    if ($artworkData === false) {
        error_log('Unable to open artwork data for contact email.');
        $artworkName = 'Unavailable';
    } else {
        $columns = fgetcsv($artworkData);
        $idColumn = $columns === false ? false : array_search('id', $columns, true);
        $titleColumn = $columns === false ? false : array_search('title', $columns, true);

        if ($idColumn === false || $titleColumn === false) {
            error_log('Artwork data CSV is missing ID or title columns.');
            $artworkName = 'Unavailable';
        } else {
            while (($row = fgetcsv($artworkData)) !== false) {
                if (isset($row[$idColumn], $row[$titleColumn]) && trim($row[$idColumn]) === $artParam) {
                    $artworkName = trim($row[$titleColumn]) ?: 'Unknown';
                    break;
                }
            }
        }

        fclose($artworkData);
    }
}

// --- Send email ---
$emailBody  = $message . "\n\n";
$emailBody .= "---\n" . $name . "\n";
$emailBody .= "Email: "      . $email   . "\n";
$emailBody .= "Phone: "      . $phone   . "\n";
$emailBody .= "Artwork id: " . $artwork . "\n";
$emailBody .= "Artwork name: " . $artworkName . "\n";

$headers = "From: inquiry@sqkz.art\r\n";
$subject = 'SQKZ - Art inquiry from ' . $name . '!';

if (mail('rileyhoff@outlook.com', $subject, $emailBody, $headers)) {
    $redirect('sent');
}

$redirect('error');
