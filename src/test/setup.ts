// tests assert Vietnamese UI strings, so the "system language" is pinned to vi
Object.defineProperty(globalThis.navigator ?? {}, 'language', { value: 'vi-VN', configurable: true });

import { clearMocks } from '@tauri-apps/api/mocks';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  clearMocks();
  cleanup();
});
