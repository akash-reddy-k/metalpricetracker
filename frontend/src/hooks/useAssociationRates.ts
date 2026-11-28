import { useEffect, useState } from 'react';
import type { MetalType } from '../types/metals';
import {
  fetchAssociationRates,
  type AssociationMetalRate,
  type AssociationRatesResponse,
} from '../services/api';

const REFRESH_MS = 30_000;
/** Beyond this the upstream anchor is too old to publish as a current rate. */
const MAX_RATE_AGE_MS = 5 * 60_000;

let cachedRates: AssociationRatesResponse | null = null;

export interface FreshAssociationRate extends AssociationMetalRate {
  associationName: string;
  associationShort: string;
}

/**
 * Returns the live local market association rate for a country + metal when
 * fresh and non-stale, or null when callers should fall back to spot plus duty.
 */
export function getFreshAssociationRate(
  rates: AssociationRatesResponse | null,
  countryCode: string,
  metal: MetalType
): FreshAssociationRate | null {
  if (!rates || rates.stale) return null;
  if (Date.now() - rates.lastPollAt > MAX_RATE_AGE_MS) return null;

  const country = rates.countries[countryCode];
  const metalRate = country?.metals?.[metal];
  if (!country || !metalRate || !Number.isFinite(metalRate.perGramPure) || metalRate.perGramPure <= 0) {
    return null;
  }

  return {
    ...metalRate,
    associationName: country.associationName,
    associationShort: country.associationShort,
  };
}

/**
 * Polls the server's local market association rate table across all 13
 * countries. Returns cached data immediately on route changes while refreshing.
 */
export function useAssociationRates(): AssociationRatesResponse | null {
  const [rates, setRates] = useState<AssociationRatesResponse | null>(() => cachedRates);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      try {
        const next = await fetchAssociationRates(controller.signal);
        cachedRates = next;
        setRates(next);
      } catch {
        // Keep whatever we last had; freshness is checked at the call site.
      }
    };

    load();
    const timer = setInterval(load, REFRESH_MS);

    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  return rates;
}
