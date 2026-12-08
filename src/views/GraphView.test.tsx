import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getState } from '../lib/store';
import { mockCommands } from '../test/ipc';
import GraphView, { layout } from './GraphView';

const meta = (id: number, path: string, title: string) => ({ id, path, title, size: 1, mtimeMs: 0 });

describe('GraphView', () => {
  it('layout is finite and pulls linked notes together', () => {
    const ids = [1, 2, 3, 4, 5, 6];
    const pos = layout(ids, [[1, 2]]);
    for (const p of pos.values()) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    const d = (a: number, b: number) => Math.hypot(pos.get(a)!.x - pos.get(b)!.x, pos.get(a)!.y - pos.get(b)!.y);
    expect(d(1, 2)).toBeLessThan(d(3, 4));
  });

  it('renders notes + links, hides orphans on demand, opens a note', async () => {
    mockCommands({
      doc_graph: () => ({ nodes: [meta(1, 'A/x.md', 'Xin chào'), meta(2, 'b.md', 'Bê'), meta(3, 'c.md', 'Lẻ loi')], edges: [[1, 2]] }),
    });
    render(<GraphView route={{ name: 'graph' }} />);
    expect(await screen.findByRole('group', { name: '3 ghi chú, 1 liên kết' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Chú thích màu' }).textContent).toContain('A');
    fireEvent.click(screen.getByLabelText('Hiện ghi chú chưa liên kết'));
    expect(screen.queryByRole('link', { name: 'Lẻ loi' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Xin chào' }));
    expect(getState().route).toEqual({ name: 'doc', id: 1 });
  });

  it('explains how links are made when there are none', async () => {
    mockCommands({ doc_graph: () => ({ nodes: [meta(1, 'a.md', 'A')], edges: [] }) });
    render(<GraphView route={{ name: 'graph' }} />);
    expect(await screen.findByText(/Chưa có liên kết giữa các ghi chú/)).toBeTruthy();
  });
});
