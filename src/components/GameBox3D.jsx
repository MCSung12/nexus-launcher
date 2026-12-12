import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { templateFor, sceneDims } from '../lib/boxTemplates.js';
import { buildBoxTextures, disposeTextures } from '../lib/textures.js';

// Environnement de réflexion partagé (un par contexte WebGL).
const envCache = new WeakMap();
function useSharedEnv() {
  const gl = useThree((s) => s.gl);
  return useMemo(() => {
    if (!envCache.has(gl)) {
      const pm = new THREE.PMREMGenerator(gl);
      envCache.set(gl, pm.fromScene(new RoomEnvironment(), 0.04).texture);
      pm.dispose();
    }
    return envCache.get(gl);
  }, [gl]);
}

let shadowTex = null;
function blobShadow() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

const BASE_YAW = 0.44;   // trois-quarts : on voit la tranche
const BASE_PITCH = -0.04;

// Textures construites ici, ou fournies par le parent (inspecteur haute définition).
function useBoxTextures(game, platform, tpl, provided) {
  const gl = useThree((s) => s.gl);
  const [tex, setTex] = useState(null);
  const key = `${game.media.cover || ''}|${game.media.hero || ''}|${game.media.description ? 1 : 0}|${game.title}|${platform.box}`;
  useEffect(() => {
    if (provided) return undefined;
    let alive = true;
    let built = null;
    buildBoxTextures(game, platform, tpl, gl).then((t) => {
      if (!alive) { disposeTextures(t); return; }
      built = t;
      setTex(t);
    });
    return () => { alive = false; disposeTextures(built); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, provided]);
  return provided || tex;
}

export function BoxModel({ game, platform, interaction, index = 0, mode = 'card', textures }) {
  const env = useSharedEnv();
  const tpl = templateFor(platform);
  const dims = sceneDims(tpl);
  const group = useRef();
  const tex = useBoxTextures(game, platform, tpl, textures);
  const inspect = mode === 'inspect';

  const mats = useMemo(() => {
    const sleeve = (map) => new THREE.MeshPhysicalMaterial({
      map: map || null,
      color: map ? '#ffffff' : platform.case,
      roughness: 0.62,
      metalness: 0,
      clearcoat: inspect ? 0.75 : 0.55,
      clearcoatRoughness: 0.12,
      envMap: env,
      envMapIntensity: inspect ? 0.35 : 0.28,
    });
    const shell = new THREE.MeshPhysicalMaterial({
      color: platform.case,
      roughness: 0.38,
      metalness: 0,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
      envMap: env,
      envMapIntensity: 0.45,
    });
    if (tpl.shell === 'cardboard') {
      const cardboard = (map) => new THREE.MeshStandardMaterial({ map: map || null, color: map ? '#fff' : platform.band, roughness: 0.75, envMap: env, envMapIntensity: 0.5 });
      // ordre BoxGeometry : +x, -x, +y, -y, +z, -z
      return { shell: null, faces: [cardboard(tex && tex.edge), cardboard(tex && tex.spine), cardboard(tex && tex.side), cardboard(tex && tex.side), cardboard(tex && tex.front), cardboard(tex && tex.back)] };
    }
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    return { shell, faces: [hidden, sleeve(tex && tex.spine), hidden, hidden, sleeve(tex && tex.front), sleeve(tex && tex.back)] };
  }, [tex, env, platform.case, platform.band, tpl.shell, inspect]);

  useEffect(() => () => {
    mats.faces.forEach((m) => m.dispose());
    if (mats.shell) mats.shell.dispose();
  }, [mats]);

  // Animation des cartes : flottement au repos, inclinaison qui suit la souris, rotation libre au glisser.
  const rot = useRef({ yaw: BASE_YAW, pitch: BASE_PITCH, scale: 1, lift: 0 });
  useFrame((state, dt) => {
    const g = group.current;
    if (!g || inspect || !interaction) return;
    const it = interaction.current;
    const r = rot.current;
    const t = state.clock.elapsedTime + index * 0.7;
    const d = Math.min(dt, 0.05);
    let ty = BASE_YAW + Math.sin(t * 0.5) * 0.05;
    let tp = BASE_PITCH + Math.sin(t * 0.7) * 0.02;
    let ts = 1;
    let tl = Math.sin(t * 0.9) * 0.02;
    if (it.hover) {
      ty = BASE_YAW * 0.35 + it.px * 0.6;
      tp = -it.py * 0.3;
      ts = 1.09;
      tl = 0.06;
    }
    ty += it.dragYaw;
    tp += it.dragPitch;
    if (!it.dragging && !it.hover) {
      // retour en douceur après avoir tourné la boîte
      it.dragYaw = THREE.MathUtils.damp(it.dragYaw, 0, 2.5, d);
      it.dragPitch = THREE.MathUtils.damp(it.dragPitch, 0, 2.5, d);
    }
    const k = it.dragging ? 18 : 6;
    r.yaw = THREE.MathUtils.damp(r.yaw, ty, k, d);
    r.pitch = THREE.MathUtils.damp(r.pitch, tp, k, d);
    r.scale = THREE.MathUtils.damp(r.scale, ts, 8, d);
    r.lift = THREE.MathUtils.damp(r.lift, tl, 6, d);
    g.rotation.set(r.pitch, r.yaw, 0);
    g.scale.setScalar(r.scale);
    g.position.y = r.lift;
  });

  const eps = 0.0016;
  const isKeep = tpl.shell !== 'cardboard';
  return (
    <>
      <group ref={group}>
        {isKeep && (
          <RoundedBox args={[dims.w, dims.h, dims.d]} radius={Math.min(dims.r, dims.d * 0.45)} smoothness={inspect ? 5 : 3} material={mats.shell} />
        )}
        {isKeep ? (
          // jaquette sous film plastique : légèrement en saillie sur les faces avant/arrière et la tranche
          <mesh material={mats.faces} position={[-(dims.w * 0.012) / 2 - eps / 2, 0, 0]}>
            <boxGeometry args={[dims.w * 0.988 + eps, dims.h * 0.972, dims.d + eps * 2]} />
          </mesh>
        ) : (
          <mesh material={mats.faces}>
            <boxGeometry args={[dims.w, dims.h, dims.d]} />
          </mesh>
        )}
      </group>
      {!inspect && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -dims.h / 2 - 0.12, 0]}>
          <planeGeometry args={[dims.w * 1.7, dims.d * 7 + 0.6]} />
          <meshBasicMaterial map={blobShadow()} transparent depthWrite={false} opacity={0.8} />
        </mesh>
      )}
    </>
  );
}

export default function GameBox3D({ game, platform, interaction, index }) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 5.1]} fov={30} near={0.1} far={50} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[2.5, 3, 5]} intensity={1.9} />
      <directionalLight position={[-4, 1.5, 1]} intensity={0.9} />
      <directionalLight position={[-3, -1, -2]} intensity={0.5} color={platform.accent} />
      <BoxModel game={game} platform={platform} interaction={interaction} index={index} />
    </>
  );
}
