export function TokenAvatar({ src, symbol, size = 24 }: { src: string | null; symbol: string; size?: number }) {
  const style = { width: size, height: size };
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary token image hosts
    <img src={src} alt="" width={size} height={size} loading="lazy" style={style} className="shrink-0 rounded-full bg-surface-2 object-cover" />
  ) : (
    <span aria-hidden style={style} className="grid shrink-0 place-items-center rounded-full bg-surface-2 text-[10px] text-muted">
      {symbol.slice(0, 2)}
    </span>
  );
}
