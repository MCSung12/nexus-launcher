import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { View } from '@react-three/drei';
import * as THREE from 'three';
import TopBar from './components/TopBar.jsx';
import GameCard from './components/GameCard.jsx';
import VideoBackdrop from './components/VideoBackdrop.jsx';
import Settings from './components/Settings.jsx';
import Intro from './components/Intro.jsx';
import CoverInspector from './components/CoverInspector.jsx';
import { formatPlaytime, formatDate } from './lib/format.js';
import { sound } from './lib/audio.js';

const api = window.nexus;
window.__nexusSound = sound; // utilisé par l'auto-test

export default function App() {
  const [lib, setLib] = useState(null);
  const [tab, setTab] = useState(() => localStorage.getItem('nexus.tab') || 'all');
  const [query, setQuery] = useState('');
  const [previewId, setPreviewId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [toast, setToast] = useState(null);
  const [running, setRunning] = useState(new Set());
  const [launching, setLaunching] = useState(new Set());
  const [menu, setMenu] = useState(null);
  const [inspectId, setInspectId] = useState(null);
  const [intro, setIntro] = useState(() => localStorage.getItem('nexus.intro') !== '0');
  const [track, setTrack] = useState(null);
  const hoverTimer = useRef(null);
  const leaveTimer = useRef(null);
  const toastTimer = useRef(null);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // jingle d'ouverture dès le démarrage ; la musique attend la fin de l'animation
  useEffect(() => {
    sound.hold('intro', true);
    sound.resume().then(() => { if (intro) sound.intro(); });
    if (!intro) setTimeout(() => sound.hold('intro', false), 200);
    sound.onTrack = (t) => setTrack(t.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.getLibrary().then((l) => { setLib(l); setRunning(new Set(l.running)); });
    const offMedia = api.onMedia(({ id, media }) => {
      setLib((l) => (l ? { ...l, games: l.games.map((g) => (g.id === id ? { ...g, media } : g)) } : l));
    });
    const offSession = api.onSession((ev) => {
      setLaunching((s) => { const n = new Set(s); if (ev.state === 'launching') n.add(ev.id); else n.delete(ev.id); return n; });
      setRunning((s) => { const n = new Set(s); if (ev.state === 'running') n.add(ev.id); else n.delete(ev.id); return n; });
      if (ev.playtime) setLib((l) => (l ? { ...l, games: l.games.map((g) => (g.id === ev.id ? { ...g, playtime: ev.playtime } : g)) } : l));
      if (ev.state === 'stopped' && ev.added > 0) notify(`Session terminée : +${formatPlaytime(ev.added)}`);
    });
    const offTools = api.onTools((tools) => setLib((l) => (l ? { ...l, tools } : l)));
    return () => { offMedia(); offSession(); offTools(); };
  }, [notify]);

  useEffect(() => { localStorage.setItem('nexus.tab', tab); }, [tab]);

  // ---- réglages audio ----
  const s = lib ? lib.settings : null;
  useEffect(() => {
    if (!s) return undefined;
    localStorage.setItem('nexus.intro', s.introAnimation === false ? '0' : '1');
    let cancelled = false;
    const apply = (tracks) => {
      if (cancelled) return;
      sound.configure({ enabled: s.music !== false, volume: s.musicVolume ?? 0.35, source: s.musicSource || 'ambient', tracks, sfx: s.uiSounds !== false });
    };
    if (s.musicSource === 'folder' && s.musicFolder) api.musicList().then(apply);
    else apply([]);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s && s.music, s && s.musicVolume, s && s.musicSource, s && s.musicFolder, s && s.uiSounds, s && s.introAnimation]);

  useEffect(() => {
    if (!s) return;
    sound.configureOst({ enabled: s.ostOnHover !== false, volume: s.ostVolume ?? 0.55 });
  }, [s && s.ostOnHover, s && s.ostVolume]);

  const pauseOnBlur = !s || s.musicPauseOnBlur !== false;
  useEffect(() => {
    const blur = () => sound.hold('blur', pauseOnBlur);
    const focus = () => { sound.hold('blur', false); sound.resume(); };
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    if (!pauseOnBlur) sound.hold('blur', false);
    return () => { window.removeEventListener('blur', blur); window.removeEventListener('focus', focus); };
  }, [pauseOnBlur]);
  useEffect(() => { sound.hold('game', pauseOnBlur && running.size > 0); }, [running, pauseOnBlur]);

  const endIntro = useCallback(() => { setIntro(false); sound.hold('intro', false); }, []);

  const tabs = useMemo(() => {
    if (!lib) return [];
    const counts = {};
    for (const g of lib.games) counts[g.platform] = (counts[g.platform] || 0) + 1;
    const list = [{ id: 'all', label: 'All', count: lib.games.length }];
    for (const [id, p] of Object.entries(lib.platforms)) if (counts[id]) list.push({ id, label: p.label, count: counts[id], accent: p.accent });
    return list;
  }, [lib]);

  useEffect(() => {
    if (lib && tab !== 'all' && !tabs.some((t) => t.id === tab)) setTab('all');
  }, [lib, tabs, tab]);

  const visible = useMemo(() => {
    if (!lib) return [];
    const q = query.trim().toLowerCase();
    return lib.games.filter((g) => (tab === 'all' || g.platform === tab) && (!q || g.title.toLowerCase().includes(q)));
  }, [lib, tab, query]);

  const delay = (lib && lib.settings.hoverDelay) || 300;
  const onHoverStart = useCallback((game) => {
    sound.hover();
    // l'OST est téléchargée en priorité dès qu'on approche la souris
    if (!game.media.ost && game.media.ostPending) api.wantOst(game.id);
    clearTimeout(leaveTimer.current);
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setPreviewId(game.id), delay);
  }, [delay]);
  const onHoverEnd = useCallback(() => {
    clearTimeout(hoverTimer.current);
    leaveTimer.current = setTimeout(() => setPreviewId(null), 700);
  }, []);

  const onLaunch = useCallback(async (game) => {
    sound.launch();
    notify(`Lancement de ${game.title}…`);
    setLaunching((x) => new Set(x).add(game.id));
    const r = await api.launch(game.id);
    if (!r.ok) {
      setLaunching((x) => { const n = new Set(x); n.delete(game.id); return n; });
      notify(r.error || 'Lancement impossible');
    } else if (game.source === 'rom') {
      setLaunching((x) => { const n = new Set(x); n.delete(game.id); return n; });
    }
  }, [notify]);

  const onContext = useCallback((game, e) => {
    sound.hover();
    setMenu({ game, x: Math.min(e.clientX, window.innerWidth - 260), y: Math.max(50, Math.min(e.clientY, window.innerHeight - 420)) });
  }, []);

  const openInspector = useCallback((game) => { sound.open(); setInspectId(game.id); setPreviewId(game.id); }, []);
  const closeInspector = useCallback(() => { sound.close(); setInspectId(null); setPreviewId(null); }, []);
  const setCover = useCallback(async (game) => { if (await api.setCover(game.id)) notify('Jaquette personnalisée appliquée.'); }, [notify]);
  const clearCover = useCallback(async (game) => { await api.clearCover(game.id); notify('Retour à la jaquette automatique…'); }, [notify]);

  const changeTab = (id) => { if (id !== tab) sound.tab(); setTab(id); };

  const toggleMusic = async () => {
    const on = !(lib.settings.music !== false);
    await sound.resume();
    setLib(await api.setSettings({ music: on }));
    notify(on ? 'Musique activée' : 'Musique coupée');
  };

  const rescan = async () => {
    setScanning(true);
    const l = await api.scan();
    setLib(l);
    setScanning(false);
    notify(`${l.games.length} jeux dans la bibliothèque.`);
  };

  const preview = lib && previewId ? lib.games.find((g) => g.id === previewId) : null;

  // OST du jeu survolé (même délai que le trailer), fondu avec la musique de fond
  const previewOst = preview ? preview.media.ost : null;
  useEffect(() => {
    sound.setOst(preview ? preview.id : null, previewOst);
    if (preview && !previewOst && preview.media.ostPending) api.wantOst(preview.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview && preview.id, previewOst]);
  const inspected = lib && inspectId ? lib.games.find((g) => g.id === inspectId) : null;
  const totalSecs = lib ? lib.games.reduce((a, g) => a + (g.playtime.seconds || 0), 0) : 0;

  // l'intro reste montée au même endroit pendant le chargement (pas de redémarrage de l'animation)
  const introEl = intro ? <Intro ready={!!lib} onDone={endIntro} /> : null;
  if (!lib) return <>{intro ? null : <div className="boot"><div className="boot-ring" /></div>}{introEl}</>;

  return (
    <>
    <div className={`app ${intro ? 'intro-on' : ''}`} onPointerDown={() => menu && setMenu(null)}>
      <VideoBackdrop game={preview} opacity={lib.settings.videoOpacity ?? 0.25} />
      <Canvas
        className="gl"
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 3 }}
        dpr={[1, 1.75]}
        frameloop={inspected ? 'never' : 'always'}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.0; }}
      >
        <View.Port />
      </Canvas>

      <TopBar
        tabs={tabs} active={tab} onChange={changeTab} query={query} onQuery={setQuery} onScan={rescan} scanning={scanning}
        onSettings={() => { sound.open(); setShowSettings(true); }}
        musicOn={lib.settings.music !== false} onMusic={toggleMusic} track={lib.settings.musicSource === 'folder' ? track : null}
      />

      <main className="content">
        <section className={`hero ${preview ? 'has' : ''}`}>
          {preview ? (
            <div className="hero-inner" key={preview.id}>
              <div className="hero-kicker" style={{ '--c': lib.platforms[preview.platform].accent }}>{lib.platforms[preview.platform].label}{preview.media.year ? ` · ${preview.media.year}` : ''}{preview.media.developer ? ` · ${preview.media.developer}` : ''}</div>
              <h1>{preview.title}</h1>
              <p className="hero-desc">{preview.media.description}</p>
              <div className="hero-stats">
                <span><b>{formatPlaytime(preview.playtime.seconds)}</b> de jeu</span>
                <span>Dernière session : <b>{formatDate(preview.playtime.lastPlayed)}</b></span>
                {lib.settings.ostOnHover !== false && preview.media.ost && <span className="ost-now"><span className="eq mini" aria-hidden="true"><i /><i /><i /></span>{preview.media.ostName || 'OST'}</span>}
                {lib.settings.ostOnHover !== false && !preview.media.ost && preview.media.ostPending && <span className="dim">♪ Recherche de l’OST…</span>}
                {!preview.media.video && preview.media.videoPending && <span className="dim">Trailer en cours de récupération…</span>}
              </div>
            </div>
          ) : (
            <div className="hero-inner idle">
              <div className="hero-kicker">Bibliothèque</div>
              <h1>{tab === 'all' ? 'Tous les jeux' : lib.platforms[tab]?.label}</h1>
              <div className="hero-stats">
                <span><b>{visible.length}</b> jeu{visible.length > 1 ? 'x' : ''}</span>
                <span><b>{formatPlaytime(totalSecs)}</b> de jeu au total</span>
                <span className="dim">Survol : trailer · clic : jouer · glisser : tourner · clic droit : voir la jaquette</span>
              </div>
            </div>
          )}
        </section>

        {visible.length === 0 ? (
          <div className="empty">
            <h2>{lib.games.length ? 'Aucun résultat' : 'Bibliothèque vide'}</h2>
            <p>{lib.games.length ? 'Essayez un autre filtre.' : 'Aucun jeu détecté. Ajoutez vos jeux PC, vos dossiers de ROMs et vos émulateurs.'}</p>
            {!lib.games.length && <button className="primary" onClick={() => setShowSettings(true)}>Configurer</button>}
          </div>
        ) : (
          <div className="grid" key={tab}>
            {visible.map((g, i) => (
              <GameCard
                key={g.id}
                game={g}
                platform={lib.platforms[g.platform]}
                index={i}
                running={running.has(g.id)}
                launching={launching.has(g.id)}
                onHoverStart={onHoverStart}
                onHoverEnd={onHoverEnd}
                onLaunch={onLaunch}
                onContext={onContext}
              />
            ))}
          </div>
        )}
      </main>

      {menu && (
        <div className="ctx" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
          <div className="ctx-title">{menu.game.title}</div>
          <button onClick={() => { onLaunch(menu.game); setMenu(null); }}>▶ Jouer</button>
          <button onClick={() => { openInspector(menu.game); setMenu(null); }}>◈ Voir la jaquette en 3D</button>
          <button onClick={() => { setCover(menu.game); setMenu(null); }}>Changer la jaquette…</button>
          {menu.game.media.coverCustom && <button onClick={() => { clearCover(menu.game); setMenu(null); }}>Revenir à la jaquette auto</button>}
          <div className="ctx-sep" />
          <button onClick={async () => { setMenu(null); if (await api.setOst(menu.game.id)) notify('OST personnalisée enregistrée.'); }}>♪ Choisir l’OST…</button>
          <button onClick={() => { api.refreshOst(menu.game.id); notify(menu.game.media.ostCustom ? 'Retour à l’OST automatique…' : 'Recherche d’une autre OST…'); setMenu(null); }}>{menu.game.media.ostCustom ? '♪ Revenir à l’OST auto' : '♪ Chercher une autre OST'}</button>
          <div className="ctx-sep" />
          <button onClick={() => { api.showFolder(menu.game.id); setMenu(null); }}>Ouvrir l’emplacement</button>
          <button onClick={() => { api.refreshMedia(menu.game.id); notify('Médias en cours de rafraîchissement…'); setMenu(null); }}>Rafraîchir jaquette & trailer</button>
          <button className="danger" onClick={async () => { setLib(await api.hide(menu.game.id)); setMenu(null); }}>Masquer de la bibliothèque</button>
        </div>
      )}

      {inspected && (
        <CoverInspector
          game={inspected}
          platform={lib.platforms[inspected.platform]}
          onClose={closeInspector}
          onLaunch={(g) => { closeInspector(); onLaunch(g); }}
          onSetCover={setCover}
          onClearCover={clearCover}
        />
      )}
      {showSettings && <Settings lib={lib} onClose={() => { sound.close(); setShowSettings(false); }} onLibrary={setLib} notify={notify} />}
      {toast && <div className="toast" key={toast}>{toast}</div>}
    </div>
    {introEl}
    </>
  );
}
