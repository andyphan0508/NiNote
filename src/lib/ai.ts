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

/** the note's text without frontmatter, cut to what a small model can take: its start to summarize, its end to go on from */
export function notePrompt(task: AiTask, content: string): string {
  const body = content.slice(headOf(content).length).trim();
  return task === 'summary' ? body.slice(0, MAX) : body.slice(-MAX);
}

export function runAi(task: AiTask, content: string): Promise<string> {
  const s = getTheme();
  return api.aiChat(s.aiUrl, s.aiModel, SYSTEM[task], notePrompt(task, content));
}

/** the note with `text` added as a new paragraph at its end */
export const appendText = (content: string, text: string) => `${content.replace(/\s*$/, '')}\n\n${text.trim()}\n`;
