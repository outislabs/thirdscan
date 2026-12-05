import Image from "next/image";

/** Aspect ratio of public/thirdscan-wordmark.png (mark + lowercase "thirdscan", white). */
const RATIO = 727 / 120;

/** The Thirdscan logo: the mark and the lowercase wordmark, from the brand file. */
export function Wordmark({ height = 22, priority = false }: { height?: number; priority?: boolean }) {
  return <Image src="/thirdscan-wordmark.png" alt="Thirdscan" width={Math.round(RATIO * height)} height={height} priority={priority} />;
}
