export default function predictionText(text) {
  if (typeof text !== 'string') return null;
  const line = text.trim();
  if (!line || line.length > 100000 || /[\r\n\u2028\u2029]/u.test(line)) return null;
  if (/^(?:[/{\[]|```|~~~|[-*+#•]\s|\d+[.)、]|"(?:[^"\\]|\\.)*"$)/u.test(line)) return null;
  return line;
}
