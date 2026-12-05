/** Top bar title and subtitle per route. */
export function pageTitle(pathname: string, trendingRefreshSeconds: number): { title: string; subtitle: string } {
  if (pathname.startsWith("/token/")) {
    return { title: "Token", subtitle: "Price, liquidity, holders, safety score and AI insight" };
  }
  if (pathname.startsWith("/stocks")) {
    return { title: "Tokenized Stocks Radar", subtitle: "Tokenized stocks and ETFs on Solana vs the real stock price" };
  }
  if (pathname.startsWith("/sectors")) {
    return { title: "Sector Rotation", subtitle: "Where trading volume is moving across Solana sectors" };
  }
  if (pathname === "/pulse") {
    return { title: "Pulse", subtitle: "What's moving on Solana right now, and why" };
  }
  if (pathname === "/signals") {
    return { title: "Signals", subtitle: "Everything Thirdscan detected in the last 14 days, newest first" };
  }
  if (pathname === "/tokens") {
    return {
      title: "Trending on Solana",
      subtitle: `Top trending DEX pools in the last 24h · updates every ${trendingRefreshSeconds}s`,
    };
  }
  return { title: "Thirdscan", subtitle: "Data and intelligence for Solana tokens" };
}
