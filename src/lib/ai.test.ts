import { describe, expect, it } from 'vitest';
import { appendText, notePrompt } from './ai';

describe('local AI helpers', () => {
  const note = '---\nrepo: /x\n---\n# Kế hoạch\n\nĐoạn một.\n';

  it('sends the note without its frontmatter', () => {
    expect(notePrompt('summary', note)).toBe('# Kế hoạch\n\nĐoạn một.');
  });

  it('keeps the start to summarize and the end to keep writing', () => {
    const long = 'a'.repeat(12_000) + 'END';
    expect(notePrompt('summary', long).endsWith('END')).toBe(false);
    expect(notePrompt('continue', long).endsWith('END')).toBe(true);
  });

  it('adds the reply as a new paragraph at the end', () => {
    expect(appendText(note, '  Đoạn hai. ')).toBe('---\nrepo: /x\n---\n# Kế hoạch\n\nĐoạn một.\n\nĐoạn hai.\n');
  });
});
