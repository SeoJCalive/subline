export function mask(text) {
  // Blank captions for non-speech without moving the original UTF-16 offsets.
  return text.replace(/\[[^\]\r\n]*\]|[♩♪♫♬]|\p{Extended_Pictographic}/gu, match => ' '.repeat(match.length))
    .replace(/(^|\r?\n)([ \t]*)[-–—](?=\s|\p{L})/gu,
      (_, line, indent) => (line ? ' '.repeat(line.length - 1) + '\u2029' : '') + indent + ' ');
}
