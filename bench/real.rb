Regexp.timeout = 2 # some patterns keep it busy for much longer; the answer is T then
STDIN.each_line do |line|
  _, flags, p, t = line.chomp.split("\t", -1)
  p, t = [p, t].map { |x| x.unpack1("m").force_encoding("UTF-8") }
  opt = (flags.include?("i") ? Regexp::IGNORECASE : 0) | (flags.include?("m") ? Regexp::MULTILINE : 0)
  begin
    puts Regexp.new(p, opt).match?(t) ? 1 : 0
  rescue Regexp::TimeoutError
    puts "T"
  rescue RegexpError
    puts "E"
  end
end
