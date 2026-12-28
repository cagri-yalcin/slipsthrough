use strict; use feature 'unicode_strings'; use MIME::Base64; use Encode;
no warnings;
use POSIX ();
$| = 1;
# Perl can be busy for a very long time with some patterns. After 2 seconds the answer is T.
POSIX::sigaction(POSIX::SIGALRM(), POSIX::SigAction->new(sub { die "T\n" }, POSIX::SigSet->new(), 0));
while (my $line = <STDIN>) {
    chomp $line;
    my ($way, $flags, $p, $t) = split /\t/, $line, -1;
    $_ = decode('UTF-8', decode_base64($_)) for $p, $t;
    alarm 2;
    my $re = eval { qr/(?$flags:$p)/ };
    if ($@ eq "T\n") { print "T\n"; next }
    if (!defined $re) { alarm 0; print "E\n"; next }
    my $r = eval { $t =~ $re ? 1 : 0 };
    alarm 0;
    print defined $r ? $r : 'T', "\n";
}
