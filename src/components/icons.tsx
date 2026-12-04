import type { SVGProps } from "react";

/** Small line icons (24px grid, 1.6 stroke). Decorative by default. */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 18, children, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

export const TokensIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="9" r="5.5" />
    <path d="M14.5 9.6a5.5 5.5 0 1 1-4.9 4.9" />
  </Icon>
);

export const StocksIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4v3M7 15v5M17 4v5M17 17v3" />
    <rect x="5" y="7" width="4" height="8" rx="1" />
    <rect x="15" y="9" width="4" height="8" rx="1" />
  </Icon>
);

export const SectorsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3a9 9 0 1 0 9 9h-9z" />
    <path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
  </Icon>
);

export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Icon>
);

export const MenuIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 7h16M4 12h16M4 17h10" />
  </Icon>
);

export const CloseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);

export const SparkleIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3.5c.5 4.3 2.2 6 6.5 6.5-4.3.5-6 2.2-6.5 6.5-.5-4.3-2.2-6-6.5-6.5 4.3-.5 6-2.2 6.5-6.5z" />
    <path d="M18.5 15.5c.2 1.6.9 2.3 2.5 2.5-1.6.2-2.3.9-2.5 2.5-.2-1.6-.9-2.3-2.5-2.5 1.6-.2 2.3-.9 2.5-2.5z" />
  </Icon>
);

export const AlertIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v5.2M12 16.2v.1" />
  </Icon>
);

export const ArrowUpRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 17 17 7M9 7h8v8" />
  </Icon>
);

/** Brand mark: three rising bars on a periwinkle tile ("third"). */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center shadow-[0_6px_20px_-6px_#7083f5aa]"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: "linear-gradient(135deg, #b3bfff 0%, #6a7cf0 100%)",
      }}
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 20 20">
        <rect x="2" y="11" width="4" height="7" rx="2" fill="#07080a" fillOpacity="0.85" />
        <rect x="8" y="6.5" width="4" height="11.5" rx="2" fill="#07080a" fillOpacity="0.85" />
        <rect x="14" y="2" width="4" height="16" rx="2" fill="#07080a" fillOpacity="0.85" />
      </svg>
    </span>
  );
}
