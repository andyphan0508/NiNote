import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import App from '../App';
import { setState } from '../lib/store';

vi.mock('../lib/workspace', () => ({ enterWorkspace: () => Promise.reject(new Error('broken')) }));

it('leaves the loading screen when the current workspace fails to open', async () => {
  mockWindows('main');
  mockIPC((cmd) => (cmd === 'workspace_current' ? { root: '/w', name: 'w' } : []), { shouldMockEvents: true });
  setState({ workspace: null, route: { name: 'welcome' } });
  const view = render(<App />);
  expect(await screen.findByRole('button', { name: 'Tạo sổ ghi chú' })).toBeTruthy();
  // unmount while the mocks are still installed, so the event unlisten has something to call
  view.unmount();
  await new Promise((r) => setTimeout(r));
});
