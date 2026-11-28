import { useState, useEffect, useMemo } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { SpotPrices, MetalType, CurrencyType, WeightUnit, AppOutletContext } from './types/metals';
import { FALLBACK_SPOT_PRICES } from './services/priceEngine';
import { EXCHANGE_RATES, COUNTRIES } from './data/countries';
import { useLiveQuotes } from './hooks/useLiveQuotes';
import { METAL_TICKERS, TICKER_TO_CURRENCY } from './services/api';
import { Coins, ShieldCheck, Home, Newspaper, Lightbulb, Plane, Gem } from 'lucide-react';
import './index.css';

const CURRENCY_STORAGE_KEY = 'mpt_selected_currency';

function getInitialCurrency(): CurrencyType {
  try {
    const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (saved && COUNTRIES.some((c) => c.currency === saved)) {
      return saved as CurrencyType;
    }
  } catch {
    /* ignore storage errors */
  }
  return 'USD';
}

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyType>(getInitialCurrency);
  const [activeMetal, setActiveMetal] = useState<MetalType>('gold');
  const [refreshInterval, setRefreshInterval] = useState<number>(60);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('g');
  const [geoSettled, setGeoSettled] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(CURRENCY_STORAGE_KEY));
    } catch {
      return false;
    }
  });
  const [bootTimedOut, setBootTimedOut] = useState<boolean>(false);

  const { quotes, status, lastUpdated, stale, reconnect } = useLiveQuotes(refreshInterval * 1000);

  useEffect(() => {
    const timer = setTimeout(() => setBootTimedOut(true), 2500);
    return () => clearTimeout(timer);
  }, []);

  const handleSelectCurrency = (currency: CurrencyType) => {
    setSelectedCurrency(currency);
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
    } catch {
      /* ignore */
    }
  };

  const prices = useMemo<SpotPrices>(() => {
    const read = (metal: MetalType) =>
      quotes[METAL_TICKERS[metal]]?.price ?? FALLBACK_SPOT_PRICES[metal];
    return {
      gold: read('gold'),
      silver: read('silver'),
      platinum: read('platinum'),
      palladium: read('palladium'),
      timestamp: lastUpdated?.getTime() ?? 0,
    };
  }, [quotes, lastUpdated]);

  const changePercents = useMemo<Record<MetalType, number>>(() => {
    const read = (metal: MetalType) => quotes[METAL_TICKERS[metal]]?.changePercent ?? 0;
    return {
      gold: read('gold'),
      silver: read('silver'),
      platinum: read('platinum'),
      palladium: read('palladium'),
    };
  }, [quotes]);

  const exchangeRates = useMemo<Record<CurrencyType, number>>(() => {
    const rates = { ...EXCHANGE_RATES };
    for (const [ticker, quote] of Object.entries(quotes)) {
      const currency = TICKER_TO_CURRENCY[ticker];
      if (currency) rates[currency] = quote.price;
    }
    return rates;
  }, [quotes]);

  const isFetching = status === 'connecting';

  // Run geo-detection immediately when currency isn't already known so the
  // initial loading spinner waits for the real country currency without flashing.
  useEffect(() => {
    let cancelled = false;
    const detectGeoLocation = async () => {
      try {
        let alreadySaved = false;
        try {
          alreadySaved = Boolean(localStorage.getItem(CURRENCY_STORAGE_KEY));
        } catch {
          alreadySaved = false;
        }
        if (alreadySaved) {
          setGeoSettled(true);
          return;
        }

        const endpoints: Array<{ url: string; readCode: (d: Record<string, string>) => string | undefined }> = [
          { url: 'https://freeipapi.com/api/json', readCode: (d) => d.countryCode },
          { url: 'https://ipapi.co/json/', readCode: (d) => d.country_code },
          { url: 'https://ipinfo.io/json', readCode: (d) => d.country },
        ];

        let countryCode = '';
        for (const ep of endpoints) {
          if (cancelled) return;
          try {
            const response = await fetch(ep.url, { signal: AbortSignal.timeout(1200) });
            if (response.ok) {
              const data = (await response.json()) as Record<string, string>;
              const code = ep.readCode(data);
              if (code) {
                countryCode = code;
                break;
              }
            }
          } catch {
            // Try next fallback geo provider
          }
        }

        if (!cancelled && countryCode) {
          const matched = COUNTRIES.find((c) => c.code.toUpperCase() === countryCode.toUpperCase());
          if (matched) {
            handleSelectCurrency(matched.currency);
          }
        }
      } finally {
        if (!cancelled) setGeoSettled(true);
      }
    };

    detectGeoLocation();
    return () => {
      cancelled = true;
    };
  }, []);

  const statusColor =
    status === 'live' && !stale
      ? '#10b981'
      : status === 'offline'
        ? '#ef4444'
        : '#f59e0b';

  const statusLabel =
    status === 'connecting'
      ? 'Connecting'
      : status === 'reconnecting'
        ? 'Reconnecting'
        : status === 'offline'
          ? 'Offline'
          : stale
            ? 'Stale feed'
            : `Live • ${lastUpdated?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;

  const hasLiveQuotes = Object.keys(quotes).length > 0;
  const isNonPriceRoute =
    location.pathname.startsWith('/news') || location.pathname.startsWith('/tips');
  const isReady =
    isNonPriceRoute ||
    ((hasLiveQuotes || status === 'offline' || bootTimedOut) && (geoSettled || bootTimedOut));

  const outletCtx: AppOutletContext = {
    prices,
    selectedCurrency,
    setSelectedCurrency: handleSelectCurrency,
    activeMetal,
    setActiveMetal,
    weightUnit,
    setWeightUnit,
    exchangeRates,
    changePercents,
  };

  if (!isReady) {
    return (
      <div
        style={{
          minHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          color: 'var(--text-secondary)',
        }}
      >
        <div
          className="spinning-sparkle"
          style={{
            width: 36,
            height: 36,
            border: '3px solid rgba(255,255,255,0.1)',
            borderTopColor: '#F59E0B',
            borderRadius: '50%',
          }}
        />
        <span style={{ fontSize: '13px', letterSpacing: '0.3px' }}>
          Loading live market rates…
        </span>
      </div>
    );
  }

  return (
    <>
      <header className="app-header">
        <div className="logo-section" onClick={() => navigate('/')} style={{ cursor: 'pointer' }} title="Go to homepage">
          <div
            className="logo-symbol"
          >
            <Coins size={22} className={isFetching ? 'spinning-sparkle' : ''} />
          </div>
          <div className="app-title-block">
            <h1>MetalPrices.Online</h1>
            <p>Precious Metals Live Spot Rates & Global Cost Calculator</p>
          </div>
        </div>

        {/* Top navigation */}
        <nav className="app-nav">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Home size={15} />
            <span>Home</span>
          </NavLink>
          <NavLink to="/dubai-vs-india-gold" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Plane size={15} />
            <span>Dubai vs India</span>
          </NavLink>
          <NavLink to="/india-gold-jewellery-calculator" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Gem size={15} />
            <span>Jewellery Bill</span>
          </NavLink>
          <NavLink to="/news" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Newspaper size={15} />
            <span>News</span>
          </NavLink>
          <NavLink to="/tips" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Lightbulb size={15} />
            <span>Tips</span>
          </NavLink>
        </nav>

        <div className="header-controls">
          <div
            className="currency-selector-wrapper"
            onClick={reconnect}
            style={{ cursor: 'pointer' }}
            title="Click to reconnect"
          >
            <span
              className={`status-dot ${status}`}
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: statusColor,
                boxShadow: `0 0 8px ${statusColor}`,
                display: 'inline-block',
                marginRight: '6px',
              }}
            ></span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 'bold',
                color: 'var(--text-secondary)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
              }}
            >
              {statusLabel}
            </span>
          </div>

          <div
            className="currency-selector-wrapper"
            title="Select the target currency for all conversions and calculations across the dashboard."
          >
            <label htmlFor="currency-select-main">Currency</label>
            <select
              id="currency-select-main"
              className="currency-select"
              value={selectedCurrency}
              onChange={(e) => handleSelectCurrency(e.target.value as CurrencyType)}
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="INR">INR (₹)</option>
              <option value="JPY">JPY (¥)</option>
              <option value="CAD">CAD (C$)</option>
              <option value="AUD">AUD (A$)</option>
              <option value="AED">AED (د.إ)</option>
              <option value="CHF">CHF (CHF)</option>
              <option value="CNY">CNY (元)</option>
              <option value="RUB">RUB (₽)</option>
              <option value="IDR">IDR (Rp)</option>
              <option value="ZAR">ZAR (R)</option>
            </select>
          </div>

          <div
            className="currency-selector-wrapper"
            title="Select the global weight unit used to scale prices."
          >
            <label htmlFor="unit-select-main">Weight Unit</label>
            <select
              id="unit-select-main"
              className="currency-select"
              value={weightUnit}
              onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
            >
              <option value="oz">oz (troy)</option>
              <option value="g">g (grams)</option>
              <option value="kg">kg (kilos)</option>
              <option value="tola">tola (11.6638g)</option>
              <option value="tael">tael (37.5g)</option>
              <option value="baht">baht (15.244g)</option>
              <option value="mesghal">mesghal (4.6083g)</option>
              <option value="dwt">dwt (pennyweight)</option>
            </select>
          </div>

          <div
            className="currency-selector-wrapper"
            title="Select the live pricing data refresh frequency."
          >
            <label htmlFor="refresh-select-main">Update Rate</label>
            <select
              id="refresh-select-main"
              className="currency-select"
              value={refreshInterval}
              onChange={(e) => setRefreshInterval(parseInt(e.target.value, 10))}
            >
              <option value={30}>30s (Fast)</option>
              <option value={60}>60s (Default)</option>
              <option value={300}>5m</option>
              <option value={600}>10m</option>
              <option value={1800}>30m</option>
            </select>
          </div>
        </div>
      </header>

      <Outlet context={outletCtx} />

      <footer className="app-footer">
        <div>
          <span>
            © 2026 MetalPrices.Online Inc. All calculations are for
            informational purposes.
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <ShieldCheck size={14} style={{ color: 'var(--up-green)' }} />
          <span>Encrypted calculations • Financial Grade Tax Database</span>
        </div>
      </footer>
    </>
  );
}

export default App;
