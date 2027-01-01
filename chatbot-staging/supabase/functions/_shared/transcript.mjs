/** Plain-text transcript for the clipboard. Times should already be Philippine time. */
export function formatTranscript({ reference, validUntil, messages }) {
  const lines = ["GABI 30-Day Chatbot Pass"];
  if (reference) lines.push(`Reference: ${reference}`);
  if (validUntil) lines.push(`Valid until: ${validUntil}`);
  lines.push("");
  for (const message of messages || []) {
    const who = message.role === "user" ? "You" : "GABI";
    lines.push(message.at ? `${who} — ${message.at}` : who);
    lines.push(message.content || "");
    lines.push("");
  }
  return `${lines.join("\n").trim()}\n`;
}
