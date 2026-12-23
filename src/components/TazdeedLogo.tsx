interface TazdeedLogoProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  inverse?: boolean;
  showWordmark?: boolean;
  wordmark?: string;
  className?: string;
}

export const OFFICIAL_LOGO_URL = '/assets/aistudio/image_8ee1aecf.png';

export function TazdeedLogo({
  size = 'md',
  inverted = false,
  inverse = false,
  showWordmark = true,
  wordmark = 'Tazdeed',
  className = '',
}: TazdeedLogoProps) {
  const isInverted = inverted || inverse;
  const iconDims =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const textDims =
    size === 'sm'
      ? 'text-lg'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-xl';

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <span
        className={`${iconDims} rounded-md overflow-hidden shrink-0 flex items-center justify-center ${
          isInverted ? 'bg-[#FAF9F6] p-0.5' : 'bg-[#FAF9F6]'
        }`}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt={`${wordmark} official emblem`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
        />
      </span>
      {showWordmark && (
        <span
          className={`font-display ${textDims} font-bold tracking-tight ${
            isInverted ? 'text-[#FAF9F6]' : 'text-[#1E1B4B]'
          }`}
        >
          {wordmark}
        </span>
      )}
    </span>
  );
}
