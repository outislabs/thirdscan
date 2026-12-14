export interface PageTitle {
  title: string;
  subtitle: string;
  /** Sidebar section, shown before the title in the top bar's breadcrumb. */
  section?: string;
  /** The page's name in the breadcrumb, when it differs from the title. */
  crumb?: string;
  /** False when the page draws its own title (the token page's header). */
  inPage?: boolean;
}

/** Breadcrumb, page title and subtitle per route. */
export function pageTitle(pathname: string, trendingRefreshSeconds: number): PageTitle {
  const t = pageTitleBase(pathname, trendingRefreshSeconds);
  return { inPage: true, crumb: t.title, ...t };
}

function pageTitleBase(pathname: string, trendingRefreshSeconds: number): PageTitle {
  if (pathname.startsWith("/token/")) {
    return { section: "Insights", title: "Token", subtitle: "Price, liquidity, holders, safety score and AI insight", inPage: false };
  }
  if (pathname.startsWith("/stocks")) {
    return { section: "Insights", crumb: "Stocks radar", title: "Tokenized Stocks Radar", subtitle: "Tokenized stocks and ETFs on Solana vs the real stock price" };
  }
  if (pathname.startsWith("/sectors")) {
    return { section: "Insights", title: "Sector Rotation", subtitle: "Where trading volume is moving across Solana sectors" };
  }
  if (pathname === "/pulse") {
    return { section: "Overview", title: "Pulse", subtitle: "What's moving on Solana right now, and why" };
  }
  if (pathname === "/screener") {
    return { section: "Overview", title: "Screener", subtitle: "Filter Solana tokens and tokenized stocks on live market data" };
  }
  if (pathname === "/watchlist") {
    return { section: "Overview", title: "Watchlist", subtitle: "Tokens you starred, with live price, liquidity and safety, and the screens you saved" };
  }
  if (pathname === "/whales") {
    return { section: "Insights", title: "Whales", subtitle: "Wallets behind the largest trades Thirdscan saw in the last 24 hours" };
  }
  if (pathname.startsWith("/wallet/")) {
    return { section: "Insights", crumb: "Wallet", title: "Wallet", subtitle: "Every large trade Thirdscan has seen from this wallet" };
  }
  if (pathname === "/docs") {
    return { section: "Tools", title: "Docs", subtitle: "Where the data comes from, how signals and the safety score work, and the AI disclaimer" };
  }
  if (pathname === "/ask") {
    return { section: "Tools", title: "Ask Thirdscan", subtitle: "Plain-English questions about Solana tokens, answered from live market data" };
  }
  if (pathname === "/signals") {
    return { section: "Tools", title: "Signals", subtitle: "Everything Thirdscan detected in the last 14 days, newest first" };
  }
  if (pathname === "/tokens") {
    return {
      section: "Insights",
      crumb: "Tokens",
      title: "Trending on Solana",
      subtitle: `Top trending DEX pools in the last 24h · updates every ${trendingRefreshSeconds}s`,
    };
  }
  return { title: "Thirdscan", subtitle: "Data and intelligence for Solana tokens" };
}
