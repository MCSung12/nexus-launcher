export default function TopBar({ tabs, active, onChange, query, onQuery, onScan, scanning, onSettings, musicOn, onMusic, track }) {
  return (
    <header className="topbar">
      <div className="brand" title="Nexus Launcher">
        <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
          <defs>
            <linearGradient id="nx" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8ab4ff" />
              <stop offset="1" stopColor="#c58cff" />
            </linearGradient>
          </defs>
          <rect x="3" y="3" width="26" height="26" rx="8" fill="none" stroke="url(#nx)" strokeWidth="2.4" />
          <path d="M10 22V10l12 12V10" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>NEXUS</span>
      </div>
      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            className={`tab ${active === t.id ? 'active' : ''}`}
            style={{ '--c': t.accent || '#fff' }}
            onClick={() => onChange(t.id)}
          >
            {t.label}
            <span className="count">{t.count}</span>
          </button>
        ))}
      </nav>
      <div className="top-actions">
        <input className="search" placeholder="Rechercher…" value={query} onChange={(e) => onQuery(e.target.value)} spellCheck={false} />
        <button className={`icon-btn music-btn ${musicOn ? 'on' : ''}`} onClick={onMusic} title={musicOn ? `Couper la musique${track ? ` — ${track}` : ''}` : 'Activer la musique'}>
          <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>
        </button>
        <button className={`icon-btn ${scanning ? 'spin' : ''}`} onClick={onScan} title="Rescanner la bibliothèque">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <button className="icon-btn settings-btn" onClick={onSettings} title="Plateformes, émulateurs et réglages">
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
        </button>
      </div>
    </header>
  );
}
