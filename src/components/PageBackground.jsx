import React from 'react';

const NOISE_SVG_URI = `data:image/svg+xml;utf8,<svg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'><filter id='noise'><feTurbulence type='fractalNoise' baseFrequency='0.78' numOctaves='3' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23noise)' opacity='0.8'/></svg>`;

const PageBackground = () => (
  <div
    className="absolute inset-0 w-full min-h-full overflow-hidden pointer-events-none z-0 select-none"
    aria-hidden="true"
  >
    <div
      className="fixed inset-0 pointer-events-none -z-20"
      style={{
        background:
          'linear-gradient(to bottom, var(--bg-gradient-top, #0a0b0e) 0%, #08090b 45%, var(--bg-gradient-bottom, #060607) 100%)',
      }}
    />
    <div
      className="fixed inset-0 pointer-events-none -z-20"
      style={{
        background:
          'radial-gradient(ellipse 42% 35% at 84% 46%, rgba(56, 132, 255, 0.03) 0%, transparent 70%)',
      }}
    />
    <div
      className="fixed inset-0 pointer-events-none -z-20"
      style={{
        background:
          'radial-gradient(ellipse 88% 76% at 50% 28%, transparent 45%, var(--bg-charcoal-vignette, rgba(0, 0, 0, 0.55)) 100%)',
      }}
    />
    <div
      className="fixed inset-0 pointer-events-none -z-20 opacity-[0.035] mix-blend-overlay"
      style={{
        backgroundImage: `url("${NOISE_SVG_URI}")`,
        backgroundRepeat: 'repeat',
        backgroundSize: '160px 160px',
      }}
    />
    <div
      className="fixed inset-0 pointer-events-none -z-20 opacity-[0.03]"
      style={{
        backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.75) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
        maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.4) 35%, rgba(0,0,0,0) 65%)',
        WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.4) 35%, rgba(0,0,0,0) 65%)',
      }}
    />
  </div>
);

export default PageBackground;
