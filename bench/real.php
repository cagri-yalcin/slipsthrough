<?php
while (($line = fgets(STDIN)) !== false) {
    [, $flags, $p, $t] = explode("\t", rtrim($line, "\n"));
    $r = @preg_match("\x01" . base64_decode($p) . "\x01" . $flags, base64_decode($t));
    echo preg_last_error() === PREG_BACKTRACK_LIMIT_ERROR ? "T" : ($r === false ? "E" : $r), "\n";
}
