import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Load } from '../src/screens/common.js';

describe('Load', () => {
  const render = (view: { data: string | null; error: Error | null; loading: boolean }) =>
    renderToStaticMarkup(<Load view={view}>{(data) => <p>{data ?? 'nothing running'}</p>}</Load>);

  it('shows the loading state before the first answer', () => {
    expect(render({ data: null, error: null, loading: true })).toContain('Loading');
  });

  it('passes a loaded null answer to the screen, so it can show its empty state', () => {
    expect(render({ data: null, error: null, loading: false })).toContain('nothing running');
  });

  it('shows the error when nothing loaded', () => {
    expect(render({ data: null, error: new Error('offline'), loading: false })).toContain('offline');
  });
});
