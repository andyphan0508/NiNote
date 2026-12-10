import { describe, expect, it } from 'vitest';
import { appendText, notePrompt } from './ai';

describe('local AI helpers', () => {
  const note = '---\nrepo: /x\n---\n# Kế hoạch\n\nĐoạn một.\n';

  it('sends the note without its frontmatter, then the ask in the note\'s language', () => {
    expect(notePrompt('summary', note)).toBe('# Kế hoạch\n\nĐoạn một.\n\n---\nSummarize the note above. Reply in Vietnamese.');
    expect(notePrompt('continue', 'Plan for Q1.')).toMatch(/^Plan for Q1\.\n\n---\nWrite the next paragraph.*Reply in the same language as the note\.$/);
  });

  it('keeps the start to summarize and the end to keep writing', () => {
    const long = 'a'.repeat(12_000) + 'END';
    expect(notePrompt('summary', long)).not.toContain('END');
    expect(notePrompt('continue', long)).toContain('END\n\n---');
  });

  it('adds the reply as a new paragraph at the end', () => {
    expect(appendText(note, '  Đoạn hai. ')).toBe('---\nrepo: /x\n---\n# Kế hoạch\n\nĐoạn một.\n\nĐoạn hai.\n');
  });
});
