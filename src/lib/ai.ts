import { api } from './ipc';
import { headOf } from './props';
import { getTheme } from './theme';

export type AiTask = 'summary' | 'continue';

/** Small local models do better with short, English instructions; the reply follows the note's own language. */
const SYSTEM: Record<AiTask, string> = {
  summary:
    'You summarize a personal note. Reply in the same language as the note. Give 3 to 6 short Markdown bullet points with the key points, decisions and open tasks. No preamble.',
  continue:
    "You continue writing the user's note. Reply in the same language as the note and match its style. Write only the next one or two paragraphs. No preamble, do not repeat the note.",
};

// ponytail: a fixed character budget fits 4k-token models; count tokens if bigger notes need it
const MAX = 12_000;

/** The ask goes after the note: small models follow a task stated last far better (no echoed sentences). */
const ASK: Record<AiTask, string> = {
  summary: 'Summarize the note above.',
  continue: 'Write the next paragraph that follows the note above. Do not repeat any sentence of it.',
};
/** letters only Vietnamese uses; naming the language keeps a 3B model from drifting into English */
const VIETNAMESE = /[ăâđêôơưĂÂĐÊÔƠƯạ-ỹẠ-Ỹ]/; // i18n-ignore: a character class, not UI text

/** the note without frontmatter, cut to what a small model can take (its start to summarize, its end to go on from), then the ask */
export function notePrompt(task: AiTask, content: string): string {
  const body = content.slice(headOf(content).length).trim();
  const note = task === 'summary' ? body.slice(0, MAX) : body.slice(-MAX);
  const lang = VIETNAMESE.test(note) ? 'Reply in Vietnamese.' : 'Reply in the same language as the note.';
  return `${note}\n\n---\n${ASK[task]} ${lang}`;
}

export function runAi(task: AiTask, content: string): Promise<string> {
  const s = getTheme();
  return api.aiChat(s.aiUrl, s.aiModel, SYSTEM[task], notePrompt(task, content));
}

/** the note with `text` added as a new paragraph at its end */
export const appendText = (content: string, text: string) => `${content.replace(/\s*$/, '')}\n\n${text.trim()}\n`;
