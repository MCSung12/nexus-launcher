import { memo, useCallback, useRef } from 'react';
import { View } from '@react-three/drei';
import GameBox3D from './GameBox3D.jsx';
import { formatPlaytime } from '../lib/format.js';

const DRAG_THRESHOLD = 6;

function GameCard({ game, platform, index, running, launching, onHoverStart, onHoverEnd, onLaunch, onContext }) {
  const interaction = useRef({ hover: false, px: 0, py: 0, dragYaw: 0, dragPitch: 0, dragging: false });
  const drag = useRef(null);
  const hoverTimer = useRef(null);
  const el = useRef(null);

  const updatePointer = (e) => {
    const r = el.current.getBoundingClientRect();
    const it = interaction.current;
    it.px = ((e.clientX - r.left) / r.width) * 2 - 1;
    it.py = ((e.clientY - r.top) / r.height) * 2 - 1;
  };

  const onEnter = useCallback((e) => {
    interaction.current.hover = true;
    updatePointer(e);
    onHoverStart(game);
  }, [game, onHoverStart]);

  const onLeave = useCallback(() => {
    interaction.current.hover = false;
    clearTimeout(hoverTimer.current);
    onHoverEnd(game);
  }, [game, onHoverEnd]);

  const onMove = (e) => {
    updatePointer(e);
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      d.moved = true;
      interaction.current.dragging = true;
    }
    if (d.moved) {
      const it = interaction.current;
      it.dragYaw = d.yaw + dx * 0.012;
      it.dragPitch = Math.max(-1.2, Math.min(1.2, d.pitch + dy * 0.008));
    }
  };

  const onDown = (e) => {
    if (e.button !== 0) return;
    el.current.setPointerCapture(e.pointerId);
    const it = interaction.current;
    drag.current = { x: e.clientX, y: e.clientY, yaw: it.dragYaw, pitch: it.dragPitch, moved: false };
  };

  const onUp = (e) => {
    const d = drag.current;
    drag.current = null;
    interaction.current.dragging = false;
    try { el.current.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (d && !d.moved) onLaunch(game);
  };

  const pt = game.playtime || {};
  const status = running ? 'running' : launching ? 'launching' : '';

  return (
    <div
      ref={el}
      className={`card ${status}`}
      style={{ '--accent': platform.accent, '--i': index }}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onPointerMove={onMove}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onContextMenu={(e) => { e.preventDefault(); onContext(game, e); }}
      title={`${game.title} — clic : jouer · glisser : tourner la boîte`}
    >
      <div className="card-glow" />
      <View className="card-view" index={index + 1}>
        <GameBox3D game={game} platform={platform} interaction={interaction} index={index} />
      </View>
      <div className="card-caption">
        <div className="card-title">{game.title}</div>
        <div className="card-meta">
          <span className="chip" style={{ '--c': platform.accent }}>{platform.label}</span>
          {status === 'running' && <span className="live">● En jeu</span>}
          {status === 'launching' && <span className="live dim">Lancement…</span>}
          {!status && pt.seconds > 0 && <span className="time">{formatPlaytime(pt.seconds)}</span>}
        </div>
      </div>
    </div>
  );
}

export default memo(GameCard);
