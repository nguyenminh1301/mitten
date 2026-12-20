import type { ReactNode } from 'react';
import { FACES, ICONS, LEVEL_SHAPES } from './art.js';
import { Link } from '../router.js';

export type LevelName = 'urgent' | 'watch' | 'okay';
const LEVEL_WORD: Record<LevelName, string> = { urgent: 'Urgent', watch: 'Watch', okay: 'OK' };

/** Inline SVG from our own generated constants (never user content). */
function Svg({ html }: { html: string }) {
  return <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Icon({ name, size = 20, stroke = 2, className }: { name: string; size?: number; stroke?: number; className?: string }) {
  return (
    <svg className={`ic${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }} />
  );
}

export function LevelShape({ level, size = 16 }: { level: LevelName; size?: number }) {
  return <Svg html={(LEVEL_SHAPES[level] ?? '').replace(/width="16" height="16"/, `width="${size}" height="${size}"`)} />;
}

export function Level({ level, text, big = false }: { level: LevelName; text?: string; big?: boolean }) {
  return (
    <span className={`mt-lv mt-lv-${level}${big ? ' mt-lv-lg' : ''}`}>
      <LevelShape level={level} size={big ? 18 : 16} />
      <span>{text ?? LEVEL_WORD[level]}</span>
    </span>
  );
}

export function Blob({ level, icon, small = false }: { level: LevelName | 'sand' | 'blue' | 'ember'; icon?: string; small?: boolean }) {
  const inner = icon ? <Icon name={icon} size={small ? 18 : 20} stroke={2.2} /> : <LevelShape level={level as LevelName} size={22} />;
  return <span className={`mt-blob${small ? ' mt-blob-sm' : ''} mt-blob-${level}`}>{inner}</span>;
}

export function Face({ name, size = 40 }: { name: string; size?: number }) {
  const key = name.split(' ')[0]?.toLowerCase() ?? '';
  const svg = FACES[key];
  if (!svg) {
    const initials = name.split(' ').map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase();
    return <span className="mt-face mt-face-initials" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">{initials}</span>;
  }
  return <Svg html={svg.replace(/width="64" height="64"/, `width="${size}" height="${size}"`)} />;
}

export function Agent({ size = 32 }: { size?: number }) {
  return (
    <span className="mt-agent" style={{ width: size, height: size }}>
      <img src="/logos/mitten-mark.svg" alt="" width={Math.round(size * 0.8)} height={Math.round(size * 0.8)} />
    </span>
  );
}

export type PillState = 'ringing' | 'answered' | 'none' | 'live' | 'next';
export function Pill({ state, children }: { state: PillState; children: ReactNode }) {
  if (state === 'ringing' || state === 'live') return <span className="mt-pill mt-pill-live"><span className="mt-live-dot" />{children}</span>;
  if (state === 'answered') return <span className="mt-pill mt-pill-done"><Icon name="phone-in" size={14} stroke={2.4} />{children}</span>;
  if (state === 'next') return <span className="mt-pill mt-pill-next">{children}</span>;
  return <span className="mt-pill mt-pill-none"><Icon name="phone-miss" size={14} stroke={2.4} />{children}</span>;
}

export function Panel({ title, link, className, children }: { title?: string; link?: { to: string; label: string }; className?: string; children: ReactNode }) {
  return (
    <section className={`mt-panel${className ? ` ${className}` : ''}`}>
      {title && (
        <div className="mt-panel-head">
          <h3>{title}</h3>
          {link && <Link className="mt-link" to={link.to}>{link.label}<Icon name="arrow-right" size={16} stroke={2.4} /></Link>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHead({ title, eyebrow, eyebrowIcon = 'sun', actions, crumb }: {
  title: string; eyebrow?: string; eyebrowIcon?: string; actions?: ReactNode; crumb?: { to: string; label: string };
}) {
  return (
    <div className="mt-head">
      <div className="mt-head-text">
        {crumb && <Link className="mt-crumb" to={crumb.to}><Icon name="left" size={16} stroke={2.4} />{crumb.label}</Link>}
        {eyebrow && <p className="mt-eyebrow"><Icon name={eyebrowIcon} size={16} stroke={2.2} />{eyebrow}</p>}
        <h1 className="mt-h1">{title}</h1>
      </div>
      {actions && <div className="mt-actions">{actions}</div>}
    </div>
  );
}

type BtnKind = 'primary' | 'ghost' | 'white' | 'glass' | 'danger';
function btnClass(kind: BtnKind, small?: boolean, block?: boolean, large?: boolean): string {
  return `mt-btn mt-btn-${kind}${small ? ' mt-btn-sm' : ''}${block ? ' mt-btn-block' : ''}${large ? ' mt-btn-lg' : ''}`;
}

export function LinkButton({ to, kind = 'primary', icon, small, block, large, children }: {
  to: string; kind?: BtnKind; icon?: string; small?: boolean; block?: boolean; large?: boolean; children: ReactNode;
}) {
  return <Link className={btnClass(kind, small, block, large)} to={to}>{icon && <Icon name={icon} size={18} stroke={2.2} />}{children}</Link>;
}

export function Button({ onClick, kind = 'primary', icon, small, block, disabled, type = 'button', children }: {
  onClick?: () => void; kind?: BtnKind; icon?: string; small?: boolean; block?: boolean; disabled?: boolean; type?: 'button' | 'submit'; children: ReactNode;
}) {
  return (
    <button type={type} className={btnClass(kind, small, block)} onClick={onClick} disabled={disabled}>
      {icon && <Icon name={icon} size={18} stroke={2.2} />}{children}
    </button>
  );
}

export function Chips({ items }: { items: Array<{ icon: string; label: string }> }) {
  return <div className="mt-chips">{items.map((c) => <span key={c.label} className="mt-chip"><Icon name={c.icon} size={14} stroke={2.2} />{c.label}</span>)}</div>;
}

export function EmptyState({ art, title, text, children }: { art?: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="mt-empty">
      {art && <Svg html={art} />}
      <p className="mt-h3">{title}</p>
      <p className="mt-small">{text}</p>
      {children}
    </div>
  );
}

/** Icon for a check-in topic chip. */
export function topicIcon(topic: string): string {
  const t = topic.toLowerCase();
  if (t.startsWith('temp')) return 'thermometer';
  if (t.startsWith('medic')) return 'pill';
  if (t.startsWith('mouth')) return 'mouth';
  if (t.startsWith('nausea') || t.startsWith('diarr')) return 'stomach';
  if (t.startsWith('tingl') || t.startsWith('cold')) return 'snowflake';
  return 'activity';
}
