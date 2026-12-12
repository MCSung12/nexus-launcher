import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { BoxModel } from './GameBox3D.jsx';
import { templateFor, sceneDims } from '../lib/boxTemplates.js';
import { buildBoxTextures, disposeTextures } from '../lib/textures.js';
import { formatPlaytime } from '../lib/format.js';
import { sound } from '../lib/audio.js';

// azimut (theta) / angle polaire (phi) de la caméra pour chaque vue
const VIEWS = {
  three: { label: '3/4', theta: -0.62, phi: 1.42 },
  front: { label: 'Face', theta: 0, phi: Math.PI / 2 },
  spine: { label: 'Tranche', theta: -Math.PI / 2, phi: Math.PI / 2 },
  back: { label: 'Dos', theta: Math.PI, phi: Math.PI / 2 },
};

function CameraRig({ view, controls }) {
  const camera = useThree((s) => s.camera);
  const sph = useMemo(() => new THREE.Spherical(), []);
  useFrame((_, dt) => {
    const v = view.current;
    const c = controls.current;
    if (!v || !c) return;
    sph.setFromVector3(camera.position);
    let dTheta = v.theta - sph.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta)); // chemin le plus court
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05));
    sph.theta += dTheta * k;
    sph.phi += (v.phi - sph.phi) * k;
    if (v.radius) sph.radius += (v.radius - sph.radius) * k;
    camera.position.setFromSpherical(sph);
    camera.lookAt(0, 0, 0);
    c.update();
    if (Math.abs(dTheta) < 0.002 && Math.abs(v.phi - sph.phi) < 0.002) view.current = null;
  });
  return null;
}

function FlatSleeve({ textures }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !textures) return;
    const parts = [textures.back.image, textures.spine.image, textures.front.image];
    const H = 1100;
    const ws = parts.map((p) => Math.round(p.width * (H / p.height)));
    c.width = ws.reduce((a, b) => a + b, 0);
    c.height = H;
    const ctx = c.getContext('2d');
    let x = 0;
    parts.forEach((p, i) => { ctx.drawImage(p, x, 0, ws[i], H); x += ws[i]; });
    // traits de pliure
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    for (const fx of [ws[0], ws[0] + ws[1]]) { ctx.beginPath(); ctx.moveTo(fx, 0); ctx.lineTo(fx, H); ctx.stroke(); }
  }, [textures]);
  return <canvas ref={ref} className="flat-sleeve" />;
}

export default function CoverInspector({ game, platform, onClose, onLaunch, onSetCover, onClearCover }) {
  const tpl = templateFor(platform);
  const dims = sceneDims(tpl);
  const [tex, setTex] = useState(null);
  const [auto, setAuto] = useState(true);
  const [flat, setFlat] = useState(false);
  const [active, setActive] = useState('three');
  const view = useRef({ ...VIEWS.three, radius: 5.2 });
  const controls = useRef(null);

  // textures haute définition (×2) pour l'inspecteur
  useEffect(() => {
    let alive = true;
    let built = null;
    buildBoxTextures(game, platform, tpl, null, 2).then((t) => {
      if (!alive) { disposeTextures(t); return; }
      built = t;
      setTex(t);
    });
    return () => { alive = false; disposeTextures(built); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.media.cover, game.media.hero, game.title]);

  const go = (name) => {
    setActive(name);
    setAuto(false);
    setFlat(false);
    view.current = { ...VIEWS[name] };
    sound.tab();
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === '1') go('three');
      else if (e.key === '2') go('front');
      else if (e.key === '3') go('spine');
      else if (e.key === '4') go('back');
      else if (e.key.toLowerCase() === 'r') setAuto((a) => !a);
      else if (e.key.toLowerCase() === 'f') setFlat((f) => !f);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const exportPng = () => {
    const c = document.querySelector('.flat-sleeve');
    if (!c) return;
    const a = document.createElement('a');
    a.download = `${game.title.replace(/[\\/:*?"<>|]+/g, '_')} - jaquette.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  };

  return (
    <div className="inspector" onContextMenu={(e) => e.preventDefault()}>
      <div className="inspector-bg" style={{ backgroundImage: game.media.hero || game.media.cover ? `url("${game.media.hero || game.media.cover}")` : 'none' }} />
      <div className="inspector-stage">
        {flat ? (
          <div className="flat-wrap">
            {tex ? <FlatSleeve textures={tex} /> : <div className="boot-ring" />}
            <div className="flat-legend"><span>Dos</span><span>Tranche</span><span>Face</span></div>
          </div>
        ) : (
          <Canvas
            camera={{ position: [0, 0, 5.2], fov: 32, near: 0.1, far: 60 }}
            dpr={[1, 2]}
            gl={{ antialias: true, alpha: true }}
            onCreated={({ gl, camera }) => {
              gl.toneMapping = THREE.NeutralToneMapping;
              camera.position.setFromSpherical(new THREE.Spherical(5.2, VIEWS.three.phi, VIEWS.three.theta));
            }}
            onDoubleClick={() => go('three')}
          >
            <ambientLight intensity={0.5} />
            <directionalLight position={[3, 4, 5]} intensity={2.0} />
            <directionalLight position={[-5, 2, -2]} intensity={1.0} color={platform.accent} />
            <directionalLight position={[0, -3, 4]} intensity={0.4} />
            {tex && <BoxModel game={game} platform={platform} mode="inspect" textures={tex} />}
            <ContactShadows position={[0, -dims.h / 2 - 0.02, 0]} opacity={0.55} scale={6} blur={2.6} far={2.5} resolution={512} />
            <OrbitControls
              ref={controls}
              enablePan={false}
              enableDamping
              dampingFactor={0.08}
              minDistance={2.2}
              maxDistance={9}
              rotateSpeed={0.8}
              autoRotate={auto}
              autoRotateSpeed={1.6}
              onStart={() => { view.current = null; setActive(''); }}
            />
            <CameraRig view={view} controls={controls} />
          </Canvas>
        )}
        <div className="inspector-hint">Glisser : tourner · Molette : zoom · Double-clic : recentrer · 1-4 : vues · R : rotation · F : à plat · Échap : fermer</div>
      </div>

      <aside className="inspector-panel">
        <button className="icon-btn inspector-close" onClick={onClose} title="Fermer (Échap)">✕</button>
        <div className="hero-kicker" style={{ '--c': platform.accent }}>{platform.label}</div>
        <h2>{game.title}</h2>
        <div className="insp-meta">
          <span>{tpl.label}</span>
          <span>{tpl.w} × {tpl.h} × {tpl.d} mm</span>
          {game.playtime.seconds > 0 && <span>{formatPlaytime(game.playtime.seconds)} de jeu</span>}
        </div>

        <div className="insp-group">
          <div className="insp-label">Vue</div>
          <div className="seg">
            {Object.entries(VIEWS).map(([k, v]) => (
              <button key={k} className={active === k && !flat ? 'on' : ''} onClick={() => go(k)}>{v.label}</button>
            ))}
            <button className={flat ? 'on' : ''} onClick={() => { setFlat((f) => !f); sound.tab(); }}>À plat</button>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); if (e.target.checked) setFlat(false); }} />
            <span>Rotation automatique</span>
          </label>
        </div>

        <div className="insp-group">
          <div className="insp-label">Jaquette</div>
          <div className="insp-actions">
            <button className="ghost wide" onClick={() => onSetCover(game)}>Changer la jaquette…</button>
            {game.media.coverCustom && <button className="ghost wide" onClick={() => onClearCover(game)}>Revenir à la jaquette auto</button>}
            <button className="ghost wide" onClick={() => { setFlat(true); setTimeout(exportPng, 120); }}>Exporter la jaquette (PNG)</button>
          </div>
        </div>

        <button className="primary play" onClick={() => onLaunch(game)}>▶ Jouer</button>
      </aside>
    </div>
  );
}
