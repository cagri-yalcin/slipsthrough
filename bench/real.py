"""Asks the real languages. Reads way, flags, pattern and text (both base64) per line.

The answers: 1 accepted, 0 turned down, E pattern refused, T no answer after 2 seconds.
"""

import base64
import os
import re
import signal
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FLAGS = {"i": re.I, "m": re.M, "s": re.S}


class Late(Exception):
    pass


def late(*_):
    raise Late


def python(rows):
    signal.signal(signal.SIGALRM, late)
    for way, flags, p, t in rows:
        p, t = (base64.b64decode(x).decode() for x in (p, t))
        try:
            signal.alarm(2)
            call = {"py-match": re.match, "py-search": re.search, "py-full": re.fullmatch}[way]
            answer = "1" if call(p, t, sum(FLAGS[f] for f in flags)) else "0"
        except re.error:
            answer = "E"
        except Late:
            answer = "T"
        signal.alarm(0)
        yield answer


def outside(cmd, rows):
    text = "".join("\t".join(r) + "\n" for r in rows)
    run = subprocess.run(cmd, input=text, capture_output=True, text=True, cwd=HERE)
    got = run.stdout.split()
    if len(got) != len(rows):
        sys.exit(f"{cmd}: {len(got)} answers for {len(rows)} questions\n{run.stderr[-800:]}")
    return got


CMDS = {
    "js": ["node", "real.mjs"],
    "php": ["php", "-d", "pcre.jit=0", "-d", "pcre.backtrack_limit=5000000", "real.php"],
    "ruby": ["ruby", "-W0", "real.rb"],
    "perl": ["perl", "real.pl"],
    "go": ["go", "run", "real.go"],
    "java": ["java", "Real.java"],
}

rows = [line.rstrip("\n").split("\t") for line in sys.stdin]
answers = [None] * len(rows)
for fam in ["py", *CMDS]:
    mine = [i for i, r in enumerate(rows) if r[0].split("-")[0] == fam]
    if mine:
        part = [rows[i] for i in mine]
        got = list(python(part)) if fam == "py" else outside(CMDS[fam], part)
        for i, g in zip(mine, got, strict=True):
            answers[i] = g
print("\n".join(answers))
