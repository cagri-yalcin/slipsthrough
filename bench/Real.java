import java.io.*;
import java.util.*;
import java.util.regex.*;

public class Real {
    static String text(String s) throws IOException { return new String(Base64.getDecoder().decode(s), "UTF-8"); }

    // a text that stops answering after 2 seconds
    record Slow(String s, long until) implements CharSequence {
        public char charAt(int i) {
            if (System.nanoTime() > until) throw new IllegalStateException();
            return s.charAt(i);
        }
        public int length() { return s.length(); }
        public CharSequence subSequence(int a, int b) { return s.subSequence(a, b); }
        public String toString() { return s; }
    }

    public static void main(String[] a) throws IOException {
        var in = new BufferedReader(new InputStreamReader(System.in));
        var out = new StringBuilder();
        for (String line; (line = in.readLine()) != null; ) {
            String[] f = line.split("\t", -1);
            int flags = (f[1].contains("i") ? Pattern.CASE_INSENSITIVE : 0) | (f[1].contains("m") ? Pattern.MULTILINE : 0)
                | (f[1].contains("s") ? Pattern.DOTALL : 0);
            try {
                Matcher m = Pattern.compile(text(f[2]), flags).matcher(new Slow(text(f[3]), System.nanoTime() + 2_000_000_000L));
                out.append((f[0].equals("java-matches") ? m.matches() : m.find()) ? "1\n" : "0\n");
            } catch (IllegalStateException e) {
                out.append("T\n");
            } catch (PatternSyntaxException e) {
                out.append("E\n");
            }
        }
        System.out.print(out);
    }
}
