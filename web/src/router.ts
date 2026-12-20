import { createElement, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

export type RouteMatch =
  | { name: 'overview' } | { name: 'live' } | { name: 'alerts' } | { name: 'patients' } | { name: 'callnow' } | { name: 'try' } | { name: 'schedule-home' }
  | { name: 'journal'; id: string } | { name: 'trends'; id: string } | { name: 'schedule'; id: string } | { name: 'call'; id: string }
  | { name: 'notfound' };

const segment = (s: string | undefined) => {
  try {
    return decodeURIComponent(s ?? '');
  } catch {
    return '';
  }
};

export function matchRoute(pathname: string): RouteMatch {
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  const [a, b, c, ...rest] = parts;
  if (rest.length > 0) return { name: 'notfound' };
  if (!a) return { name: 'overview' };
  if (!b) {
    const simple: Record<string, RouteMatch> = {
      live: { name: 'live' }, alerts: { name: 'alerts' }, patients: { name: 'patients' }, 'call-now': { name: 'callnow' }, try: { name: 'try' }, schedule: { name: 'schedule-home' },
    };
    return simple[a] ?? { name: 'notfound' };
  }
  if (a === 'patients' && !c) return { name: 'journal', id: segment(b) };
  if (a === 'patients' && c === 'trends') return { name: 'trends', id: segment(b) };
  if (a === 'patients' && c === 'schedule') return { name: 'schedule', id: segment(b) };
  if (a === 'calls' && !c) return { name: 'call', id: segment(b) };
  return { name: 'notfound' };
}

const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener('popstate', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('popstate', fn);
  };
}

export function navigate(path: string, replace = false): void {
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.scrollTo(0, 0);
  for (const fn of listeners) fn();
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => '/');
}

export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  return createElement('a', {
    ...rest,
    href: to,
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || to.startsWith('tel:') || to.startsWith('http')) return;
      e.preventDefault();
      navigate(to);
    },
  });
}
