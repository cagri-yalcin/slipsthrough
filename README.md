# SlipsThrough

[![tests](https://github.com/cagri-yalcin/slipsthrough/actions/workflows/tests.yml/badge.svg)](https://github.com/cagri-yalcin/slipsthrough/actions/workflows/tests.yml)

**`^[a-z]+$` lets more in than letters.**

Many forms check their input with a pattern like this one. In Python, PHP, Perl and Java it also takes `abc` with a line break behind it. In Ruby it takes `abc` with any other lines around it. SlipsThrough takes your pattern, shows the texts that get past it in seven languages, says why, and writes a stricter check.

**[Try it in your browser](https://cagri-yalcin.github.io/slipsthrough/)**. Nothing you type is sent anywhere.

![A red door with the pattern on it, and a slip of paper coming through underneath](docs/demo.png)

## On the command line

You need Node.js 20 or newer. There is nothing else to install.

```console
$ npx github:cagri-yalcin/slipsthrough '^cat|dog$' --in php
^cat|dog$

  PHP preg_match()      LETS IN "cat anything"  anything behind it
                        LETS IN "anything dog"  anything in front of it
                        better  preg_match('/\A(?:cat|dog)\z/', $text)
```

Without `--in` it looks at all seven. `--file patterns.txt` reads one pattern per line, `--flags` takes the flags you use, and the exit code is 1 when something slips through. On Windows, put patterns with `^` or `|` in a file, because the Command Prompt changes them on the way.

## What it looks for

| Slip | Example | Gets in |
|---|---|---|
| `$` in front of the last line break | `^[a-z]+$` | `abc↵` in Python, PHP, Perl and Java's `find()` |
| `^` and `$` for each line | `^[a-z]+$` in Ruby, or with the `m` flag | `anything↵abc` |
| a `\|` that splits the whole pattern | `^cat\|dog$` | `cat anything` |
| no `^` or no `$` | `[0-9]{4}` | `anything 1230` |
| a dot that means any character | `^www.example.com$` | `wwwxexample.com` |
| `[A-z]`, which holds six other signs | `^[A-z]+$` | `^bc` |
| `\d` for the digits of every alphabet | `^\d{4}$` in Python and Perl | `٣230` |

It also tells you when a pattern does not mean what it says: `\A` is only the letter A in JavaScript, and `{,5}` is plain text in JavaScript and Go. In PHP it depends on the version: plain text with PCRE2 10.42, a repeat with 10.46. An update can change what such a check lets in.

## How it is checked

The answers come from a small regular expression engine in [`site/regex.js`](site/regex.js) that follows the rules of each language.

- `bench/engine.mjs` makes random patterns and texts and asks the real languages the same questions. In the largest run that was 3,000,000 questions, 300,000 for each of ten calls. JavaScript, Python, PHP and Go never gave a different answer. Eleven questions had no answer after 2 seconds, because Python, PHP, Ruby and Perl try one way after another. This engine does not.
- 21 questions got a different answer. In 16 of them Perl changes its own answer when a part that adds nothing is put in front. Four are Ruby's: `" bbb_k".match?(/\b.{2,}_k\z/)` is false in Ruby 3.3. One is Java's, about a group that can be empty and is repeated with `{2}?`.
- `bench/fixes.mjs` takes 1,500 patterns that look like real ones. All 36,949 texts it listed got past the original checks, and the rewritten code, run exactly as it is printed, gave the right answer for 23,202 of 23,202 texts.

Every push does both again with new patterns.

## Limits

- “Nothing found” is not a proof. It tries the slips in the table and no others.
- A pattern only checks how a text looks. The text still has to be escaped, or passed as a parameter, where it is used in SQL, a shell or HTML.
- An open end can be on purpose, for example when you only check that a link starts with `https://`. The tool cannot know that.
- It does not read lookbehind, backreferences, possessive repeats, `\p{…}`, the `x` flag or letters outside a-z in the pattern. It says so instead of guessing.
- It does not tell you if a pattern is slow.
- Measured with Node.js 22, Python 3.13, PHP 8.3 (PCRE2 10.42), Ruby 3.3, Perl 5.38, Go 1.24 and Java 21, with text and not bytes. The run on every push uses newer ones, such as PHP 8.5 and Java 25. Python 3.14 also knows `\z`.

## Before this

[OpenSSF's guide](https://best.openssf.org/Correctly-Using-Regular-Expressions) explains the anchors of each language, and [CodeQL](https://codeql.github.com/codeql-query-help/ruby/rb-regex-badly-anchored-regexp) and SonarQube look for missing ones in a code base. This tool is for one pattern at a time: it shows the text that gets in and tries out the repair.

The fonts are Onest and Commit Mono (OFL).

## Türkçe özet

Birçok form girdiyi `^[a-z]+$` gibi bir kalıpla denetler ve “yalnızca harf geçer” diye düşünülür. Oysa Python, PHP, Perl ve Java'da sonuna satır sonu eklenmiş metin de geçer; Ruby'de başka satırlar da geçer. `^cat|dog$` kalıbında ise `^` yalnızca ilk seçeneği, `$` yalnızca sonuncuyu tutar. SlipsThrough yazdığınız kalıptan yedi dilde nelerin sızdığını gösterir, nedenini söyler ve daha sıkı bir denetim yazar. Sonuçlar gerçek dillere sorulan 3 milyon rastgele soruyla karşılaştırıldı, yazdığı onarımlar da gerçek dillerde çalıştırılarak denendi.

## Licence

MIT. Developed with Claude (AI) by İbrahim Çağrı Yalçın.
