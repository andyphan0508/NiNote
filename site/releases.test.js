import { describe, expect, it } from 'vitest';
import { installers, renderNotes } from './releases.js';

describe('release site', () => {
  it('picks one installer per platform', () => {
    const assets = ['a.dmg', 'a-setup.exe', 'a.deb', 'a.rpm', 'a.app.tar.gz'].map((name) => ({ name, size: 1048576, browser_download_url: name }));
    expect(installers({ assets }).map((i) => i.url)).toEqual(['a.dmg', 'a-setup.exe', 'a.deb', 'a.rpm']);
  });

  it('renders notes without executing markup or non-https links', () => {
    const el = renderNotes('## Title\n- **bold** `code` [x](https://e.com)\n<img src=x onerror=alert(1)> [y](javascript:alert(1))');
    expect(el.querySelector('img')).toBeNull();
    expect([...el.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://e.com']);
    expect(el.querySelector('li strong').textContent).toBe('bold');
  });
});
