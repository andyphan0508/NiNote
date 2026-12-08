import { mockIPC } from '@tauri-apps/api/mocks';
import type { CommandName } from '../lib/types';

/** Mock `invoke`: undeclared commands throw. Handlers receive the args object. */
export function mockCommands(handlers: Partial<Record<CommandName, (args: any) => unknown>>): void {
  mockIPC((cmd, args) => {
    const h = handlers[cmd as CommandName];
    if (!h) throw new Error(`unmocked command: ${cmd}`);
    return h(args);
  });
}
