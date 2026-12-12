import { useEffect, useMemo, useRef, useState } from 'react';

// Animation d'ouverture façon console : anneau lumineux, logo tracé, éclat, particules, puis fondu.
const DURATION = 3100;

export default function Intro({ onDone, ready }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(false);
  const started = useRef(performance.now());

  const finish = () => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    setTimeout(onDone, 650);
  };

  useEffect(() => {
    // on attend que la bibliothèque soit chargée, avec une durée minimale pour l'animation
    if (!ready) return undefined;
    const left = Math.max(0, DURATION - (performance.now() - started.current));
    const t = setTimeout(finish, left);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    const skip = () => ready && finish();
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const particles = useMemo(() => Array.from({ length: 42 }, (_, i) => {
    const a = (i / 42) * Math.PI * 2 + Math.random() * 0.3;
    const d = 160 + Math.random() * 340;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: 2 + Math.random() * 3.5, delay: 1.12 + Math.random() * 0.25, dur: 1.1 + Math.random() * 0.9 };
  }), []);

  return (
    <div className={`intro ${leaving ? 'leaving' : ''}`} onPointerDown={() => ready && finish()}>
      <div className="intro-grid" />
      <div className="intro-sweep" />
      <div className="intro-center">
        <div className="intro-flash" />
        {particles.map((p, i) => (
          <i key={i} className="intro-p" style={{ '--x': `${p.x}px`, '--y': `${p.y}px`, '--s': `${p.s}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }} />
        ))}
        <svg className="intro-logo" viewBox="0 0 200 200" width="190" height="190" aria-hidden="true">
          <defs>
            <linearGradient id="ig" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8ab4ff" />
              <stop offset="1" stopColor="#c58cff" />
            </linearGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <circle className="ring" cx="100" cy="100" r="92" fill="none" stroke="url(#ig)" strokeWidth="1.5" />
          <rect className="frame" x="40" y="40" width="120" height="120" rx="34" fill="none" stroke="url(#ig)" strokeWidth="6" filter="url(#glow)" />
          <path className="glyph" d="M74 128V72l52 56V72" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" filter="url(#glow)" />
        </svg>
        <div className="intro-word">{'NEXUS'.split('').map((c, i) => <span key={i} style={{ animationDelay: `${1.25 + i * 0.07}s` }}>{c}</span>)}</div>
        <div className="intro-sub">UNIVERSAL GAME LAUNCHER</div>
      </div>
      <div className="intro-skip">{ready ? 'Appuyez sur une touche pour passer' : 'Chargement de la bibliothèque…'}</div>
    </div>
  );
}
