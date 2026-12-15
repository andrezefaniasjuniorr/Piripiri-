import React from 'react';
import { Flame, Waves, UtensilsCrossed } from 'lucide-react';

export function BrandLogo({
  logoUrl,
  name,
  size = 'md',
}: {
  logoUrl?: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'sm' ? 'w-9 h-9 rounded-xl' : size === 'lg' ? 'w-16 h-16 rounded-2xl' : 'w-11 h-11 rounded-xl';

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={name || 'Piri Piri Chicken Tofo'}
        referrerPolicy="no-referrer"
        className={`${dim} object-cover border border-white/15 shrink-0 bg-[#121318]`}
      />
    );
  }

  return (
    <div
      className={`${dim} bg-gradient-to-br from-[#FF5500] via-[#D94600] to-[#0EA5E9] p-[1px] shrink-0`}
    >
      <div className="w-full h-full rounded-[inherit] bg-[#121318] flex items-center justify-center">
        <Flame className={size === 'lg' ? 'w-8 h-8 text-[#FF5500]' : 'w-5 h-5 text-[#FF5500]'} />
      </div>
    </div>
  );
}

export function BeachCoverFallback() {
  return (
    <div className="absolute inset-0 bg-[#0A0C12] overflow-hidden">
      <div
        className="absolute inset-0 opacity-75"
        style={{
          background:
            'radial-gradient(circle at 82% 24%, rgba(255, 85, 0, 0.28), transparent 45%), radial-gradient(circle at 18% 75%, rgba(14, 165, 233, 0.25), transparent 52%), linear-gradient(160deg, #0D111A 0%, #08080A 68%)',
        }}
      />
      <svg
        viewBox="0 0 1200 320"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 w-full h-28 opacity-25 text-[#0EA5E9]"
      >
        <path
          fill="currentColor"
          d="M0,192 C240,260 460,120 720,190 C960,255 1080,140 1200,175 L1200,320 L0,320 Z"
        />
      </svg>
      <div className="absolute right-8 top-8 opacity-15 text-[#F4C462]">
        <Waves className="w-24 h-24" />
      </div>
    </div>
  );
}

export function ProductImage({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full bg-gradient-to-br from-[#181A22] to-[#0E0F14] flex flex-col items-center justify-center text-white/25 ${className}`}
    >
      <UtensilsCrossed className="w-7 h-7" />
    </div>
  );
}
