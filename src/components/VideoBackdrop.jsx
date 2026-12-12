import { useEffect, useRef, useState } from 'react';

// Trailer en arrière-plan pleine largeur, faible opacité, fondu dégradé.
export default function VideoBackdrop({ game, opacity = 0.25 }) {
  const [layers, setLayers] = useState([]); // [{ key, video, image }]
  const counter = useRef(0);

  useEffect(() => {
    const src = game ? { video: game.media.video, image: game.media.hero || game.media.cover } : null;
    setLayers((prev) => {
      const last = prev[prev.length - 1];
      if (src && last && last.gameId === game.id && last.video === src.video) return prev.map((l) => ({ ...l, out: l !== last }));
      const kept = prev.slice(-1).map((l) => ({ ...l, out: true }));
      if (!src || (!src.video && !src.image)) return kept;
      counter.current += 1;
      return [...kept, { key: counter.current, gameId: game.id, ...src, out: false }];
    });
  }, [game && game.id, game && game.media.video, game && game.media.hero]);

  // purge des calques sortis après le fondu
  useEffect(() => {
    if (!layers.some((l) => l.out)) return undefined;
    const t = setTimeout(() => setLayers((p) => p.filter((l) => !l.out)), 900);
    return () => clearTimeout(t);
  }, [layers]);

  return (
    <div className="backdrop" aria-hidden="true">
      {layers.map((l) => (
        <div key={l.key} className={`backdrop-layer ${l.out ? 'out' : 'in'}`} style={{ '--op': opacity }}>
          {l.video ? (
            <video
              src={l.video}
              poster={l.image || undefined}
              autoPlay
              muted
              loop
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                // on saute les logos d'intro des trailers
                if (v.duration > 40) v.currentTime = Math.min(12, v.duration * 0.12);
              }}
            />
          ) : (
            <img src={l.image} alt="" className="kenburns" />
          )}
        </div>
      ))}
      <div className="backdrop-fade" />
    </div>
  );
}
