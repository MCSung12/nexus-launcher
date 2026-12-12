import { useState } from 'react';

const api = window.nexus;

function FolderRow({ f, platforms, onChange }) {
  const [args, setArgs] = useState(f.args || '');
  const p = platforms[f.platform];
  const update = async (patch) => { const r = await api.updateFolder({ id: f.id, ...patch }); if (r.ok) onChange(r.library); };
  return (
    <div className="folder-row" style={{ '--c': p ? p.accent : '#fff' }}>
      <div className="folder-head">
        <select value={f.platform} onChange={(e) => update({ platform: e.target.value })}>
          {Object.entries(platforms).filter(([, v]) => v.kind === 'console').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <button className="link" onClick={async () => { const d = await api.pickFolder(); if (d) update({ path: d }); }} title={f.path}>{f.path}</button>
        <button className="danger" onClick={async () => { const r = await api.removeFolder(f.id); if (r.ok) onChange(r.library); }} title="Retirer ce dossier">✕</button>
      </div>
      <div className="folder-emu">
        <button className="link" onClick={async () => {
          const exe = await api.pickExe();
          if (!exe) return;
          const preset = await api.emulatorPreset(exe);
          setArgs(preset);
          update({ emulator: exe, args: preset });
        }}>{f.emulator ? f.emulator.split(/[\\/]/).pop() : 'Choisir l’émulateur (.exe)…'}</button>
        <input value={args} onChange={(e) => setArgs(e.target.value)} onBlur={() => args !== f.args && update({ args })} placeholder='"{rom}"' spellCheck={false} title="Arguments ({rom} = chemin du jeu)" />
      </div>
    </div>
  );
}

function PcRow({ g, onChange }) {
  const [title, setTitle] = useState(g.title);
  const [mt, setMt] = useState(g.mediaTitle || '');
  const [args, setArgs] = useState(g.args || '');
  const [ot, setOt] = useState(g.ostTitle || '');
  const save = async (patch) => { const r = await api.updatePcGame({ id: g.id, ...patch }); if (r.ok) onChange(r.library); };
  return (
    <div className="folder-row pc-row" style={{ '--c': '#7fd8ff' }}>
      <div className="folder-head">
        <input className="pc-title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== g.title && save({ title })} spellCheck={false} />
        {g.auto && <span className="badge">auto</span>}
        {g.missing && <span className="badge warn">introuvable</span>}
        <button className="danger" onClick={async () => { const r = await api.removePcGame(g.id); if (r.ok) onChange(r.library); }} title="Retirer de la bibliothèque">✕</button>
      </div>
      <div className="pc-path" title={g.exe}>{g.exe}</div>
      <div className="folder-emu">
        <input value={mt} onChange={(e) => setMt(e.target.value)} onBlur={() => mt !== (g.mediaTitle || '') && save({ mediaTitle: mt })} placeholder="Nom pour les médias (facultatif)" spellCheck={false} />
        <input value={args} onChange={(e) => setArgs(e.target.value)} onBlur={() => args !== (g.args || '') && save({ args })} placeholder="Arguments (facultatif)" spellCheck={false} />
      </div>
      <div className="folder-emu">
        <input value={ot} onChange={(e) => setOt(e.target.value)} onBlur={() => ot !== (g.ostTitle || '') && save({ ostTitle: ot })} placeholder="Nom pour l’OST (ex. Zelda Twilight Princess)" spellCheck={false} />
      </div>
    </div>
  );
}

export default function Settings({ lib, onClose, onLibrary, notify }) {
  const { platforms, romFolders, settings, keys, tools } = lib;
  const [np, setNp] = useState('gamecube');
  const [ndir, setNdir] = useState('');
  const [nexe, setNexe] = useState('');
  const [sg, setSg] = useState('');
  const [rw, setRw] = useState('');
  const [keyState, setKeyState] = useState(keys);
  const consoles = Object.entries(platforms).filter(([, v]) => v.kind === 'console');

  const add = async () => {
    if (!ndir) return notify('Choisissez d’abord un dossier.');
    const r = await api.addFolder({ platform: np, path: ndir, emulator: nexe });
    if (r.ok) {
      onLibrary(r.library);
      const n = r.library.games.filter((g) => g.platform === np).length;
      notify(`${platforms[np].label} : ${n} jeu(x) détecté(s).`);
      setNdir(''); setNexe('');
    } else notify(r.error);
  };

  const saveKeys = async () => {
    const r = await api.setSecrets({ steamgriddb: sg, rawg: rw });
    setKeyState(r); setSg(''); setRw('');
    notify('Clés enregistrées dans votre dossier privé.');
    api.refetchMissing();
  };

  const setS = async (patch) => onLibrary(await api.setSettings(patch));

  return (
    <div className="drawer-wrap" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer">
        <div className="drawer-head">
          <h2>Réglages</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        <section>
          <h3>Jeux PC (hors Steam / Epic)</h3>
          <p className="hint">Ajoutez n’importe quel jeu installé sur le PC (osu!, Dusklight, jeux portables…) : choisissez son <b>.exe</b> ou un <b>raccourci</b>. Il apparaît dans l’onglet « PC ». « Nom pour les médias » sert à trouver jaquette et trailer.</p>
          {(lib.pcGames || []).length === 0 && <div className="empty-mini">Aucun jeu PC.</div>}
          {(lib.pcGames || []).map((g) => <PcRow key={g.id + g.title + g.mediaTitle + g.ostTitle} g={g} onChange={onLibrary} />)}
          <div className="folder-add">
            <button className="primary" onClick={async () => {
              const f = await api.pickGame();
              if (!f) return;
              const r = await api.addPcGame(f);
              if (r.ok) { onLibrary(r.library); notify('Jeu ajouté à l’onglet PC.'); } else notify(r.error);
            }}>+ Ajouter un jeu PC</button>
          </div>
        </section>

        <section>
          <h3>Ambiance</h3>
          <label className="toggle">
            <input type="checkbox" checked={settings.music !== false} onChange={(e) => setS({ music: e.target.checked })} />
            <span>Musique de fond</span>
          </label>
          <label className="field">
            <span>Volume : {Math.round((settings.musicVolume ?? 0.35) * 100)} %</span>
            <input type="range" min="0" max="1" step="0.05" value={settings.musicVolume ?? 0.35} onChange={(e) => setS({ musicVolume: Number(e.target.value) })} />
          </label>
          <div className="seg">
            <button className={settings.musicSource !== 'folder' ? 'on' : ''} onClick={() => setS({ musicSource: 'ambient' })}>Ambiance Nexus</button>
            <button className={settings.musicSource === 'folder' ? 'on' : ''} onClick={async () => {
              if (!settings.musicFolder) { const d = await api.pickFolder(); if (!d) return; await setS({ musicFolder: d, musicSource: 'folder' }); }
              else setS({ musicSource: 'folder' });
            }}>Mes musiques</button>
          </div>
          <p className="hint small">
            {settings.musicSource === 'folder'
              ? <>Dossier : <button className="link" onClick={async () => { const d = await api.pickFolder(); if (d) setS({ musicFolder: d }); }}>{settings.musicFolder || 'choisir…'}</button> (mp3, ogg, m4a, flac — lecture aléatoire)</>
              : 'Musique d’ambiance générée en direct par l’appli : jamais la même, aucun fichier nécessaire.'}
          </p>
          <label className="toggle">
            <input type="checkbox" checked={settings.ostOnHover !== false} onChange={(e) => setS({ ostOnHover: e.target.checked })} />
            <span>Jouer l’OST du jeu au survol d’une boîte</span>
          </label>
          {settings.ostOnHover !== false && (
            <label className="field">
              <span>Volume des OST : {Math.round((settings.ostVolume ?? 0.55) * 100)} %</span>
              <input type="range" min="0.05" max="1" step="0.05" value={settings.ostVolume ?? 0.55} onChange={(e) => setS({ ostVolume: Number(e.target.value) })} />
            </label>
          )}
          <label className="toggle">
            <input type="checkbox" checked={settings.musicPauseOnBlur !== false} onChange={(e) => setS({ musicPauseOnBlur: e.target.checked })} />
            <span>Couper la musique quand l’appli n’est pas au premier plan (et pendant les parties)</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={settings.uiSounds !== false} onChange={(e) => setS({ uiSounds: e.target.checked })} />
            <span>Sons d’interface</span>
          </label>
          <label className="toggle">
            <input type="checkbox" checked={settings.introAnimation !== false} onChange={(e) => setS({ introAnimation: e.target.checked })} />
            <span>Animation d’ouverture</span>
          </label>
        </section>

        <section>
          <h3>Plateformes & émulateurs</h3>
          <p className="hint">Associez un dossier de jeux à une plateforme et à son émulateur. Les fichiers reconnus (.iso, .rvz, .wbfs, .wua, .nsp, .xci, .pkg, .chd…) sont ajoutés automatiquement.</p>
          {romFolders.length === 0 && <div className="empty-mini">Aucun dossier configuré.</div>}
          {romFolders.map((f) => <FolderRow key={f.id + f.platform + f.path + f.emulator} f={f} platforms={platforms} onChange={onLibrary} />)}
          <div className="folder-add">
            <select value={np} onChange={(e) => setNp(e.target.value)}>
              {consoles.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <button className="ghost" onClick={async () => { const d = await api.pickFolder(); if (d) setNdir(d); }}>{ndir ? ndir.split(/[\\/]/).pop() : 'Dossier des jeux…'}</button>
            <button className="ghost" onClick={async () => { const e = await api.pickExe(); if (e) setNexe(e); }}>{nexe ? nexe.split(/[\\/]/).pop() : 'Émulateur (.exe)…'}</button>
            <button className="primary" onClick={add}>Ajouter</button>
          </div>
          <p className="hint small">Extensions {platforms[np].label} : {(platforms[np].ext || []).map((e) => '.' + e).join(' ')}{platforms[np].folderMarkers ? ' + dossiers contenant eboot.bin' : ''}</p>
        </section>

        <section>
          <h3>Jaquettes & trailers</h3>
          <p className="hint">Sans clé : jaquettes et trailers Steam, miniatures libretro pour les ROMs, recherche YouTube via yt-dlp. Avec clés : SteamGridDB (jaquettes de tous les jeux) et RAWG (trailers, fonds). Les clés restent dans un fichier privé de votre profil et ne sont jamais réaffichées.</p>
          <label className="field">
            <span>SteamGridDB {keyState.steamgriddb && <em className="ok">✓ enregistrée</em>}</span>
            <input type="password" value={sg} onChange={(e) => setSg(e.target.value)} placeholder={keyState.steamgriddb ? '•••••••• (laisser vide pour garder)' : 'Clé API (steamgriddb.com → Préférences → API)'} autoComplete="off" />
          </label>
          <label className="field">
            <span>RAWG {keyState.rawg && <em className="ok">✓ enregistrée</em>}</span>
            <input type="password" value={rw} onChange={(e) => setRw(e.target.value)} placeholder={keyState.rawg ? '•••••••• (laisser vide pour garder)' : 'Clé API (rawg.io/apidocs)'} autoComplete="off" />
          </label>
          <div className="row">
            <button className="primary" onClick={saveKeys} disabled={!sg && !rw}>Enregistrer les clés</button>
            <button className="ghost" onClick={() => { api.refetchMissing(); notify('Recherche des médias manquants lancée.'); }}>Récupérer les médias manquants</button>
          </div>
        </section>

        <section>
          <h3>Aperçu vidéo</h3>
          <label className="toggle">
            <input type="checkbox" checked={settings.autoVideos !== false} onChange={(e) => setS({ autoVideos: e.target.checked })} />
            <span>Télécharger automatiquement les trailers (cache local)</span>
          </label>
          <label className="field">
            <span>Opacité de l’arrière-plan : {Math.round((settings.videoOpacity ?? 0.25) * 100)} %</span>
            <input type="range" min="0.1" max="0.6" step="0.05" value={settings.videoOpacity ?? 0.25} onChange={(e) => setS({ videoOpacity: Number(e.target.value) })} />
          </label>
          <label className="field">
            <span>Délai au survol : {settings.hoverDelay ?? 300} ms</span>
            <input type="range" min="100" max="1000" step="50" value={settings.hoverDelay ?? 300} onChange={(e) => setS({ hoverDelay: Number(e.target.value) })} />
          </label>
          <div className="tools">
            <span className={tools.ytdlp ? 'ok' : 'warn'}>yt-dlp : {tools.ytdlpDownloading ? 'téléchargement…' : tools.ytdlp ? (tools.ytdlpBundled ? 'installé automatiquement' : 'trouvé') : 'introuvable'}</span>
            <span className={tools.ffmpeg ? 'ok' : 'dim'}>ffmpeg : {tools.ffmpeg ? 'trouvé' : 'absent (facultatif)'}</span>
            <button className="link" onClick={async () => { const e = await api.pickExe(); if (e) setS({ ytdlpPath: e }); }}>Choisir yt-dlp.exe…</button>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={settings.autoDownloadTools !== false} onChange={(e) => setS({ autoDownloadTools: e.target.checked })} />
            <span>Télécharger yt-dlp automatiquement s’il manque (trailers & OST)</span>
          </label>
        </section>
      </aside>
    </div>
  );
}
