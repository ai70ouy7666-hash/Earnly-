export function EarnlyLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const boxClass =
    size === 'lg' ? 'w-11 h-11 rounded-2xl' : size === 'sm' ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl';
  const iconSize = size === 'lg' ? 20 : size === 'sm' ? 13 : 15;
  const textClass = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-lg' : 'text-[22px]';

  return (
    <div className="inline-flex items-center gap-2 shrink-0 select-none">
      <div
        className={`${boxClass} bg-[#DC1D2D] flex items-center justify-center shadow-sm shadow-[#DC1D2D]/25`}
        aria-hidden="true"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="white">
          <path d="M7.5 5.25L19 12L7.5 18.75V5.25Z" />
        </svg>
      </div>
      <span className={`${textClass} font-display font-extrabold tracking-tight leading-none whitespace-nowrap`}>
        <span className="text-[#1A181B]">Earn</span>
        <span className="text-[#DC1D2D]">ly</span>
      </span>
    </div>
  );
}

export function GiftBoxIllustration() {
  return (
    <svg
      width="86"
      height="86"
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 drop-shadow-sm"
    >
      {/* Subtle coins */}
      <circle cx="22" cy="30" r="7" fill="#FCD34D" opacity="0.85" />
      <circle cx="22" cy="30" r="4.5" stroke="#D97706" strokeWidth="1.2" opacity="0.6" />
      <circle cx="78" cy="22" r="5" fill="#FDE68A" opacity="0.9" />
      {/* Box body */}
      <rect x="24" y="42" width="48" height="38" rx="7" fill="#DC1D2D" />
      <rect x="24" y="42" width="48" height="10" fill="#B91C1C" opacity="0.35" />
      {/* Vertical gold ribbon */}
      <rect x="43" y="42" width="10" height="38" fill="#FBBF24" />
      {/* Box lid */}
      <rect x="20" y="31" width="56" height="14" rx="5" fill="#EF233C" />
      <rect x="42" y="31" width="12" height="14" fill="#FCD34D" />
      {/* Bow loops */}
      <path
        d="M48 31C48 22 35 17 32 23C29 29 40 31 48 31Z"
        fill="#FBBF24"
        stroke="#D97706"
        strokeWidth="1.4"
      />
      <path
        d="M48 31C48 22 61 17 64 23C67 29 56 31 48 31Z"
        fill="#FBBF24"
        stroke="#D97706"
        strokeWidth="1.4"
      />
      <circle cx="48" cy="30.5" r="3.5" fill="#F59E0B" />
    </svg>
  );
}

export function UserAvatarDisplay({
  fullName,
  avatarType,
  avatarUrl,
  aiAvatarSeed,
  size = 84,
}: {
  fullName: string;
  avatarType: 'none' | 'uploaded' | 'ai_svg';
  avatarUrl: string | null;
  aiAvatarSeed: string | null;
  size?: number;
}) {
  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'E';

  if (avatarType === 'uploaded' && avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={`${fullName} profile picture`}
        referrerPolicy="no-referrer"
        style={{ width: size, height: size }}
        className="rounded-full object-cover border-2 border-[#F8D5DA] bg-[#FDF0F2]"
      />
    );
  }

  if (avatarType === 'ai_svg') {
    const seed = aiAvatarSeed || fullName;
    const hash = Array.from(seed).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const palettes = [
      { bg: '#FDE8EC', shirt: '#1E293B', hair: '#27272A', skin: '#F5C6A5', glasses: '#18181B' },
      { bg: '#FCE7F3', shirt: '#991B1B', hair: '#451A03', skin: '#EAB896', glasses: '#334155' },
      { bg: '#FFF1F2', shirt: '#334155', hair: '#18181B', skin: '#F7D2B8', glasses: '#DC1D2D' },
    ];
    const pal = palettes[hash % palettes.length];
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="rounded-full border-2 border-[#F8D5DA]"
        role="img"
        aria-label={`${fullName} stylized AI avatar`}
      >
        <circle cx="48" cy="48" r="48" fill={pal.bg} />
        <path d="M22 92C22 75 33 66 48 66C63 66 74 75 74 92H22Z" fill={pal.shirt} />
        <rect x="42" y="56" width="12" height="14" rx="5" fill={pal.skin} />
        <circle cx="48" cy="42" r="18" fill={pal.skin} />
        <path
          d="M30 40C30 27 38 20 49 20C60 20 66 28 66 39C62 33 55 31 48 31C41 31 34 34 30 40Z"
          fill={pal.hair}
        />
        <rect x="35" y="38" width="10" height="8" rx="3" stroke={pal.glasses} strokeWidth="2" fill="white" fillOpacity="0.35" />
        <rect x="51" y="38" width="10" height="8" rx="3" stroke={pal.glasses} strokeWidth="2" fill="white" fillOpacity="0.35" />
        <line x1="45" y1="42" x2="51" y2="42" stroke={pal.glasses} strokeWidth="2" />
        <path d="M43 51C45 53.5 51 53.5 53 51" stroke="#9A3412" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className="rounded-full bg-[#FDE8EC] border-2 border-[#F8D5DA] flex items-center justify-center text-[#DC1D2D] font-display font-bold text-2xl select-none"
      aria-label={`${fullName} initials`}
    >
      {initials}
    </div>
  );
}
