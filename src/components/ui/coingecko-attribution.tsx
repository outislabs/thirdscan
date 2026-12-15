/**
 * CoinGecko attribution, placed under the data it covers (CoinGecko API
 * attribution guide; API terms 4.3: "Powered by CoinGecko", legible, 10pt+).
 */
export const COINGECKO_API_URL = "https://www.coingecko.com/en/api/?utm_source=thirdscan&utm_medium=referral";

export function CoinGeckoAttribution({ className = "", stocks = false }: { className?: string; stocks?: boolean }) {
  return (
    <p className={`text-xs text-subtle ${className}`}>
      Powered by{" "}
      <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
        CoinGecko API
      </a>
      {stocks && (
        <>
          {" "}
          · US stock prices from{" "}
          <a href="https://finnhub.io" target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
            Finnhub
          </a>
        </>
      )}
    </p>
  );
}
