import { useMemo, useState } from 'react';
import './holidays.css';

/**
 * Seasonal greetings on the sign-in screen and the dashboard.
 * Purely decorative: it turns itself on and off from the visitor's own calendar date, and nothing is stored on the server.
 * To try a season outside its dates, open the page with ?holiday=christmas or ?holiday=newyear.
 */

export interface Holiday {
  /** Unique per season and year, so a banner closed this Christmas shows again next Christmas. */
  id: string;
  kind: 'christmas' | 'newyear';
  /** Short line for labels and captions. */
  headline: string;
  /** Main greeting on the login card. */
  title: string;
  icon: string;
  emojis: string[];
  kinyarwanda: string;
}

export function holidayFor(now: Date): Holiday | null {
  const m = now.getMonth(); // 0 = January
  const d = now.getDate();
  const y = now.getFullYear();
  if (m === 11 && d >= 15 && d <= 26) {
    return {
      id: `christmas-${y}`, kind: 'christmas', icon: '🎅',
      headline: `Merry Christmas · Happy New Year ${y + 1}`,
      title: 'Merry Christmas & Happy New Year!',
      emojis: ['🔔', '⭐', '🎀'],
      kinyarwanda: "Noheli Nziza n'Umwaka Mushya Muhire!",
    };
  }
  if ((m === 11 && d >= 27) || (m === 0 && d <= 3)) {
    const year = m === 11 ? y + 1 : y;
    return {
      id: `newyear-${year}`, kind: 'newyear', icon: '🥂',
      headline: `Happy New Year ${year}`,
      title: `Happy New Year ${year}!`,
      emojis: ['🎆', '✨', '🎉'],
      kinyarwanda: 'Umwaka Mushya Muhire!',
    };
  }
  return null;
}

/** Today's holiday, or the one asked for with ?holiday=… (for previewing the design). */
export function useHoliday(): Holiday | null {
  return useMemo(() => {
    const asked = new URLSearchParams(window.location.search).get('holiday');
    const y = new Date().getFullYear();
    if (asked === 'christmas') return holidayFor(new Date(y, 11, 20));
    if (asked === 'newyear') return holidayFor(new Date(y, 11, 30));
    if (asked === 'off') return null;
    return holidayFor(new Date());
  }, []);
}

/** A stable pseudo-random number in [0, 1) so the decorations look the same on every render. */
const rand = (i: number, k: number) => {
  const x = Math.sin((i + 1) * (k + 3) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

/** Falling snow (Christmas) or confetti (New Year). `brief` stops it after a few passes. */
export function Snow({ holiday, count = 24, brief = false, className = '' }: { holiday: Holiday; count?: number; brief?: boolean; className?: string }) {
  const confetti = holiday.kind === 'newyear';
  const colors = ['#f6c860', '#ff6b6b', '#2fd3b0', '#7fb0ff', '#b59cff'];
  const pieces = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: `${(rand(i, 1) * 100).toFixed(1)}%`,
    size: confetti ? 6 + rand(i, 2) * 5 : 8 + rand(i, 2) * 12,
    opacity: 0.45 + rand(i, 3) * 0.5,
    duration: (brief ? 5 : 9) + rand(i, 4) * (brief ? 4 : 10),
    delay: rand(i, 5) * (brief ? 4 : 18),
    color: colors[i % colors.length],
  })), [count, brief, confetti]);
  return (
    <div className={`hol-snow no-print ${brief ? 'brief' : ''} ${className}`} aria-hidden="true">
      {pieces.map((p, i) => (
        <span key={i} className={confetti ? 'hol-confetti' : 'hol-flake'} style={{
          left: p.left, opacity: p.opacity, animationDuration: `${p.duration.toFixed(1)}s`,
          // Endless snow starts mid-fall so the screen is not empty at first; brief snow starts from the top.
          animationDelay: `${brief ? '' : '-'}${p.delay.toFixed(1)}s`,
          ...(confetti ? { width: p.size, height: p.size * 0.5, background: p.color } : { fontSize: p.size }),
        }}>{confetti ? '' : '❄'}</span>
      ))}
    </div>
  );
}

/** A string of twinkling coloured lights along the top edge of its parent. */
export function Lights({ count = 14 }: { count?: number }) {
  const colors = ['#ff5a5f', '#f6c860', '#2fd3b0', '#6fa2ff'];
  return (
    <div className="hol-lights no-print" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const c = colors[i % colors.length];
        return <span key={i} style={{ background: c, boxShadow: `0 0 10px 2px ${c}`, marginTop: i % 2 ? 8 : 0, animationDelay: `${(i * 0.18).toFixed(2)}s` }} />;
      })}
    </div>
  );
}

/** Sign-in screen: the greeting card above the login form. */
export function LoginGreeting({ holiday }: { holiday: Holiday }) {
  return (
    <section className={`hol-card ${holiday.kind} no-print`} aria-label="Holiday greeting">
      <div className="hol-card-bg" aria-hidden="true">{holiday.kind === 'christmas' ? '🎄' : '🎆'}</div>
      <div className="hol-card-icon" aria-hidden="true">{holiday.icon}</div>
      <div className="hol-card-text">
        <p className="hol-card-title">{holiday.title} 🎉</p>
        <p className="hol-card-sub">Wishing all our tenants and team a joyful, peaceful holiday season. Thank you for being part of the UBUMWE HOUSE family. ✨</p>
        <p className="hol-card-rw">{holiday.kinyarwanda} 🎁</p>
      </div>
    </section>
  );
}

/** Dashboard: a banner greeting the signed-in person by name. Closing it hides it for this season on this device. */
export function DashboardGreeting({ holiday, name }: { holiday: Holiday; name?: string }) {
  const key = `holiday-closed-${holiday.id}`;
  const [closed, setClosed] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  if (closed) return null;
  const first = (name ?? '').trim().split(/\s+/)[0];
  const close = () => {
    try { localStorage.setItem(key, '1'); } catch { /* private mode: closes for this visit only */ }
    setClosed(true);
  };
  const message = holiday.kind === 'christmas'
    ? `Merry Christmas and a Happy New Year from all of us at UBUMWE HOUSE. Thank you for your hard work this year, and to all our tenants for being part of our family. 🎁`
    : `Wishing you a bright, healthy and successful year ahead. Thank you for everything you did last year, and to all our tenants for being part of our family. 🥂`;
  return (
    <section className={`hol-banner ${holiday.kind} no-print`} aria-label="Holiday greeting">
      <Lights count={18} />
      <Snow holiday={holiday} count={14} brief />
      <div className="hol-banner-body">
        <div className="hol-banner-icon" aria-hidden="true">{holiday.icon}</div>
        <div className="hol-banner-text">
          <p className="hol-banner-title">Happy Holidays{first ? `, ${first}` : ''}! {holiday.kind === 'christmas' ? '🎄✨' : '🎉✨'}</p>
          <p className="hol-banner-sub">{message}</p>
        </div>
        <div className="hol-banner-emojis" aria-hidden="true">
          {holiday.emojis.map((e, i) => <span key={e} className="hol-sway" style={{ animationDelay: `${i * 0.7}s` }}>{e}</span>)}
        </div>
      </div>
      <button type="button" className="hol-close" onClick={close} aria-label="Close holiday greeting">✕</button>
    </section>
  );
}
