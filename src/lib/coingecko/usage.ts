import "server-only";

import { cgFetch } from "./client";

interface KeyResponse {
  monthly_call_credit?: number;
  current_total_monthly_calls?: number;
  current_remaining_monthly_calls?: number;
}

export interface ApiUsage {
  monthlyCredits: number | null;
  usedThisMonth: number;
}

/** This API key's credit usage for the current month (`/key`, never cached). */
export async function getApiUsage(): Promise<ApiUsage> {
  const res = await cgFetch<KeyResponse>("/key", { revalidate: 0 });
  return {
    monthlyCredits: res.monthly_call_credit ?? null,
    usedThisMonth: res.current_total_monthly_calls ?? 0,
  };
}
