import React, { lazy, Suspense } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { AppOutletContext } from '../types/metals';
import { LivePriceCards } from '../components/LivePriceCards';
import { Calculator } from '../components/Calculator';
import { Plane, Gem, ArrowRight } from 'lucide-react';

// Lazy-load heavy chart component so above-the-fold content paints first.
const TradingViewChart = lazy(() => import('../components/TradingViewChart'));

export const HomePage: React.FC = () => {
  const ctx = useOutletContext<AppOutletContext>();

  return (
    <main className="dashboard-grid">
      <LivePriceCards
        prices={ctx.prices}
        selectedCurrency={ctx.selectedCurrency}
        activeMetal={ctx.activeMetal}
        setActiveMetal={ctx.setActiveMetal}
        weightUnit={ctx.weightUnit}
        exchangeRates={ctx.exchangeRates}
        changePercents={ctx.changePercents}
      />

      <Calculator
        activeMetal={ctx.activeMetal}
        setActiveMetal={ctx.setActiveMetal}
        spotPrices={ctx.prices}
        selectedCurrency={ctx.selectedCurrency}
        weightUnit={ctx.weightUnit}
        exchangeRates={ctx.exchangeRates}
      />

      <Suspense
        fallback={
          <div
            style={{
              minHeight: 300,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
            }}
          >
            Loading chart...
          </div>
        }
      >
        <TradingViewChart
          activeMetal={ctx.activeMetal}
          setActiveMetal={ctx.setActiveMetal}
          selectedCurrency={ctx.selectedCurrency}
          weightUnit={ctx.weightUnit}
        />
      </Suspense>

      <section className="tools-grid" aria-label="Popular Calculators and Comparisons">
        <Link to="/dubai-vs-india-gold" className="tool-promo-card card-panel">
          <div className="tool-promo-icon">
            <Plane size={20} className="glow-gold-text" />
          </div>
          <div className="tool-promo-body">
            <h3>Dubai vs India Gold Price &amp; Customs Calculator</h3>
            <p>
              Compare live DGJG Dubai 24K/22K rates against Indian IBJA/MCX prices with tourist VAT
              refund, making charges, and CBIC customs duty rules.
            </p>
            <span className="tool-promo-cta">
              Compare Dubai vs India <ArrowRight size={14} />
            </span>
          </div>
        </Link>

        <Link to="/india-gold-jewellery-calculator" className="tool-promo-card card-panel">
          <div className="tool-promo-icon">
            <Gem size={20} className="glow-purple-text" />
          </div>
          <div className="tool-promo-body">
            <h3>India 22K / 24K Jewellery Bill &amp; Making Charges Calculator</h3>
            <p>
              Check any jeweller&apos;s counter quote against live IBJA/MCX rates per gram, pavan
              (8g), or tola — including making charges, HUID, and 3% GST.
            </p>
            <span className="tool-promo-cta">
              Calculate Jewellery Bill <ArrowRight size={14} />
            </span>
          </div>
        </Link>
      </section>
    </main>
  );
};
