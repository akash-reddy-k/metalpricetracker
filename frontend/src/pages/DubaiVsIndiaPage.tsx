import React, { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { AppOutletContext } from '../types/metals';
import { GRAMS_PER_TROY_OZ } from '../services/priceEngine';
import { useAssociationRates, getFreshAssociationRate } from '../hooks/useAssociationRates';
import { ArrowLeftRight, Plane, Info, ShieldCheck, ArrowRight } from 'lucide-react';

type GoldPurityKey = '24K' | '22K' | '18K';
type ProductFormat = 'jewellery' | 'bullion';
type CustomsMode = 'allowance' | 'custom';

const PURITY_FACTORS: Record<GoldPurityKey, { label: string; value: number }> = {
  '24K': { label: '24K (99.99% Pure)', value: 1 },
  '22K': { label: '22K (91.6% Jewellery)', value: 0.916 },
  '18K': { label: '18K (75.0% Jewellery)', value: 0.75 },
};

const formatInr = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(val);

const formatAed = (val: number) =>
  `AED ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const DubaiVsIndiaPage: React.FC = () => {
  const ctx = useOutletContext<AppOutletContext>();
  const associationRates = useAssociationRates();

  const [weightGrams, setWeightGrams] = useState<number>(20);
  const [purity, setPurity] = useState<GoldPurityKey>('22K');
  const [format, setFormat] = useState<ProductFormat>('jewellery');
  const [dubaiMakingPct, setDubaiMakingPct] = useState<string>('5');
  const [indiaMakingPct, setIndiaMakingPct] = useState<string>('10');
  const [touristVatRefund, setTouristVatRefund] = useState<boolean>(true);
  const [customsMode, setCustomsMode] = useState<CustomsMode>('allowance');
  const [indiaCustomsPct, setIndiaCustomsPct] = useState<string>('6');

  useEffect(() => {
    const prev = document.title;
    document.title =
      'Dubai vs India Gold Price & Customs Duty Calculator | MetalPrices.Online';
    return () => {
      document.title = prev;
    };
  }, []);

  const usdToInr = ctx.exchangeRates.INR;
  const usdToAed = ctx.exchangeRates.AED;
  const aedToInr = usdToInr / usdToAed;

  const aeAssoc = getFreshAssociationRate(associationRates, 'AE', 'gold');
  const inAssoc = getFreshAssociationRate(associationRates, 'IN', 'gold');

  const dubai24kPerGramAed =
    aeAssoc?.perGramPure ?? (ctx.prices.gold * usdToAed) / GRAMS_PER_TROY_OZ;
  const india24kPerGramInr =
    inAssoc?.perGramPure ?? ((ctx.prices.gold * usdToInr) / GRAMS_PER_TROY_OZ) * 1.15;

  const calc = useMemo(() => {
    const grams = Math.max(0, Number.isFinite(weightGrams) ? weightGrams : 0);
    const factor = PURITY_FACTORS[purity].value;

    const dubaiRateAed = dubai24kPerGramAed * factor;
    const dubaiMetalAed = dubaiRateAed * grams;
    const dubaiMakingRate = Math.max(0, parseFloat(dubaiMakingPct) || 0) / 100;
    const dubaiMakingAed = format === 'jewellery' ? dubaiMetalAed * dubaiMakingRate : dubaiMetalAed * 0.01;

    // UAE: 5% VAT on jewellery (tourists recover ~85% at airport); 0% VAT on 24K investment bullion
    const uaeVatRate = format === 'jewellery' ? 0.05 : 0;
    const dubaiVatAed = (dubaiMetalAed + dubaiMakingAed) * uaeVatRate;
    const dubaiVatRefundAed =
      format === 'jewellery' && touristVatRefund ? dubaiVatAed * 0.85 : 0;
    const dubaiNetAed = dubaiMetalAed + dubaiMakingAed + dubaiVatAed - dubaiVatRefundAed;
    const dubaiNetInrBeforeCustoms = dubaiNetAed * aedToInr;

    const customsRate =
      customsMode === 'allowance'
        ? 0
        : Math.max(0, parseFloat(indiaCustomsPct) || 0) / 100;
    const customsDutyInr = dubaiMetalAed * aedToInr * customsRate;
    const dubaiLandedInr = dubaiNetInrBeforeCustoms + customsDutyInr;

    const indiaRateInr = india24kPerGramInr * factor;
    const indiaMetalInr = indiaRateInr * grams;
    const indiaMakingRate = Math.max(0, parseFloat(indiaMakingPct) || 0) / 100;
    const indiaMakingInr = format === 'jewellery' ? indiaMetalInr * indiaMakingRate : indiaMetalInr * 0.015;
    const indiaGstInr = (indiaMetalInr + indiaMakingInr) * 0.03;
    const indiaTotalInr = indiaMetalInr + indiaMakingInr + indiaGstInr;

    const savingsInr = indiaTotalInr - dubaiLandedInr;
    const savingsPct = indiaTotalInr > 0 ? (savingsInr / indiaTotalInr) * 100 : 0;
    const perGramDiffInr = grams > 0 ? savingsInr / grams : 0;

    return {
      grams,
      dubaiRateAed,
      dubaiMetalAed,
      dubaiMakingAed,
      dubaiVatAed,
      dubaiVatRefundAed,
      dubaiNetAed,
      dubaiNetInrBeforeCustoms,
      customsDutyInr,
      dubaiLandedInr,
      indiaRateInr,
      indiaMetalInr,
      indiaMakingInr,
      indiaGstInr,
      indiaTotalInr,
      savingsInr,
      savingsPct,
      perGramDiffInr,
    };
  }, [
    weightGrams,
    purity,
    format,
    dubaiMakingPct,
    indiaMakingPct,
    touristVatRefund,
    customsMode,
    indiaCustomsPct,
    dubai24kPerGramAed,
    india24kPerGramInr,
    aedToInr,
  ]);

  const dubaiCheaper = calc.savingsInr >= 0;

  return (
    <main className="dashboard-grid">
      <div className="calc-container card-panel">
        <div className="panel-title">
          <Plane size={22} className="glow-gold-text" />
          <h1>Dubai vs India Gold Price &amp; Customs Duty Calculator</h1>
        </div>
        <p className="panel-subtitle">
          Compare live {aeAssoc?.associationShort ?? 'DGJG'} Dubai gold rates (1 AED = ₹
          {aedToInr.toFixed(2)}) against {inAssoc?.associationShort ?? 'IBJA / MCX'} Indian retail
          rates including UAE VAT refund, making charges, India 3% GST, and customs duty.
        </p>

        {/* Live 1g Rate Strip */}
        <div className="comparison-strip">
          <div className="comparison-pill">
            <span className="pill-label">🇦🇪 Dubai {purity} (DGJG)</span>
            <strong>{formatAed(calc.dubaiRateAed)} / g</strong>
            <span className="pill-sub">{formatInr(calc.dubaiRateAed * aedToInr)} / g</span>
          </div>
          <div className="comparison-pill">
            <span className="pill-label">🇮🇳 India {purity} ({inAssoc ? 'IBJA/MCX' : 'Spot+Duty'})</span>
            <strong>{formatInr(calc.indiaRateInr)} / g</strong>
            <span className="pill-sub">Excl. 3% GST &amp; making</span>
          </div>
          <div className="comparison-pill">
            <span className="pill-label">Raw Bullion Spread</span>
            <strong style={{ color: 'var(--up-green)' }}>
              {formatInr(calc.indiaRateInr - calc.dubaiRateAed * aedToInr)} / g
            </strong>
            <span className="pill-sub">Before making &amp; taxes</span>
          </div>
        </div>

        <div className="calc-grid">
          {/* Controls */}
          <div className="calc-controls">
            <div className="input-group">
              <label htmlFor="dxb-weight">Gold Weight (grams)</label>
              <div className="weight-input-row">
                <input
                  id="dxb-weight"
                  type="number"
                  min="1"
                  step="1"
                  value={weightGrams || ''}
                  onChange={(e) => setWeightGrams(parseFloat(e.target.value) || 0)}
                />
                <div className="preset-chips">
                  {[1, 8, 10, 20, 40, 100].map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`tf-btn ${weightGrams === g ? 'active' : ''}`}
                      onClick={() => setWeightGrams(g)}
                    >
                      {g}g
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="input-group">
              <label>Purity &amp; Format</label>
              <div className="toggle-group" style={{ marginBottom: '8px' }}>
                {(['24K', '22K', '18K'] as GoldPurityKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`toggle-btn ${purity === k ? 'active' : ''}`}
                    onClick={() => setPurity(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <div className="toggle-group">
                <button
                  type="button"
                  className={`toggle-btn ${format === 'jewellery' ? 'active' : ''}`}
                  onClick={() => setFormat('jewellery')}
                >
                  Jewellery
                </button>
                <button
                  type="button"
                  className={`toggle-btn ${format === 'bullion' ? 'active' : ''}`}
                  onClick={() => {
                    setFormat('bullion');
                    setPurity('24K');
                  }}
                >
                  24K Bullion Bar/Coin
                </button>
              </div>
            </div>

            {format === 'jewellery' && (
              <div className="two-col-inputs">
                <div className="input-group">
                  <label htmlFor="dxb-making">Dubai Making (%)</label>
                  <input
                    id="dxb-making"
                    type="number"
                    min="0"
                    step="0.5"
                    value={dubaiMakingPct}
                    onChange={(e) => setDubaiMakingPct(e.target.value)}
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="ind-making">India Making (%)</label>
                  <input
                    id="ind-making"
                    type="number"
                    min="0"
                    step="0.5"
                    value={indiaMakingPct}
                    onChange={(e) => setIndiaMakingPct(e.target.value)}
                  />
                </div>
              </div>
            )}

            {format === 'jewellery' && (
              <label className="vat-toggle" htmlFor="dxb-vat-refund">
                <input
                  id="dxb-vat-refund"
                  type="checkbox"
                  checked={touristVatRefund}
                  onChange={(e) => setTouristVatRefund(e.target.checked)}
                />
                <span>Claim UAE Tourist VAT Refund (~85% of 5% VAT at Dubai Airport)</span>
              </label>
            )}

            <div className="input-group">
              <label>Indian Customs Duty at Arrival</label>
              <div className="toggle-group" style={{ marginBottom: '8px' }}>
                <button
                  type="button"
                  className={`toggle-btn ${customsMode === 'allowance' ? 'active' : ''}`}
                  onClick={() => setCustomsMode('allowance')}
                >
                  Within Duty-Free Allowance (0%)
                </button>
                <button
                  type="button"
                  className={`toggle-btn ${customsMode === 'custom' ? 'active' : ''}`}
                  onClick={() => setCustomsMode('custom')}
                >
                  Pay Customs Duty (%)
                </button>
              </div>
              {customsMode === 'custom' && (
                <input
                  aria-label="India Customs Duty Percent"
                  type="number"
                  min="0"
                  step="0.5"
                  value={indiaCustomsPct}
                  onChange={(e) => setIndiaCustomsPct(e.target.value)}
                />
              )}
            </div>
          </div>

          {/* Side-by-side Breakdown */}
          <div className="results-panel">
            <div
              className="verdict-banner"
              style={{
                borderColor: dubaiCheaper ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)',
                background: dubaiCheaper
                  ? 'rgba(16, 185, 129, 0.08)'
                  : 'rgba(245, 158, 11, 0.08)',
              }}
            >
              <span className="verdict-eyebrow">
                <ArrowLeftRight size={14} /> Net Landed Comparison ({calc.grams}g {purity})
              </span>
              <strong
                className="verdict-amount"
                style={{ color: dubaiCheaper ? 'var(--up-green)' : 'var(--gold)' }}
              >
                {dubaiCheaper
                  ? `Save ${formatInr(calc.savingsInr)} (${calc.savingsPct.toFixed(1)}%) buying in Dubai`
                  : `India is ${formatInr(Math.abs(calc.savingsInr))} (${Math.abs(calc.savingsPct).toFixed(1)}%) cheaper`}
              </strong>
              <span className="verdict-sub">
                Difference: {formatInr(Math.abs(calc.perGramDiffInr))} per gram
              </span>
            </div>

            <div className="cost-breakdown" style={{ marginTop: '14px' }}>
              <div className="cost-section-label">🇦🇪 Dubai Purchase Breakdown</div>
              <div className="cost-row">
                <span>Dubai Metal Cost ({calc.grams}g {purity})</span>
                <span>
                  {formatAed(calc.dubaiMetalAed)} ({formatInr(calc.dubaiMetalAed * aedToInr)})
                </span>
              </div>
              <div className="cost-row">
                <span>Dubai Making / Mint Charge</span>
                <span>+{formatAed(calc.dubaiMakingAed)}</span>
              </div>
              <div className="cost-row">
                <span>UAE VAT ({format === 'jewellery' ? '5%' : '0% on 24K bullion'})</span>
                <span>+{formatAed(calc.dubaiVatAed)}</span>
              </div>
              {calc.dubaiVatRefundAed > 0 && (
                <div className="cost-row">
                  <span>Airport Tourist VAT Refund (85%)</span>
                  <span style={{ color: 'var(--up-green)' }}>-{formatAed(calc.dubaiVatRefundAed)}</span>
                </div>
              )}
              {calc.customsDutyInr > 0 && (
                <div className="cost-row">
                  <span>Indian Customs Duty ({indiaCustomsPct}%)</span>
                  <span>+{formatInr(calc.customsDutyInr)}</span>
                </div>
              )}
              <div className="cost-row total-row">
                <span>🇦🇪 Dubai Landed Total (in INR)</span>
                <span>{formatInr(calc.dubaiLandedInr)}</span>
              </div>

              <div className="cost-section-label" style={{ marginTop: '14px' }}>
                🇮🇳 India Purchase Breakdown
              </div>
              <div className="cost-row">
                <span>India Metal Cost ({calc.grams}g {purity})</span>
                <span>{formatInr(calc.indiaMetalInr)}</span>
              </div>
              <div className="cost-row">
                <span>India Making / Premium</span>
                <span>+{formatInr(calc.indiaMakingInr)}</span>
              </div>
              <div className="cost-row">
                <span>India GST (3% on Gold + Making)</span>
                <span>+{formatInr(calc.indiaGstInr)}</span>
              </div>
              <div className="cost-row total-row">
                <span>🇮🇳 India Retail Total</span>
                <span>{formatInr(calc.indiaTotalInr)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Baggage Allowance & Rules */}
        <div className="tax-guide-box">
          <div className="guide-head">
            <Info size={16} />
            <h2>Indian Customs Duty-Free Gold Baggage Rules (Quick Reference)</h2>
          </div>
          <ul>
            <li>
              <strong>Residing abroad &gt; 1 year (Jewellery only):</strong> Indian male passengers
              can carry up to <strong>20g (max ₹50,000)</strong> and female passengers up to{' '}
              <strong>40g (max ₹1,00,000)</strong> of gold jewellery duty-free under CBIC Baggage
              Rules.
            </li>
            <li>
              <strong>Gold bars &amp; coins are NOT duty-free:</strong> Any investment bars or coins
              attract customs duty regardless of weight.
            </li>
            <li>
              <strong>Verify official CBIC rules before flying:</strong> Customs tariff values and
              eligible-passenger duty rates can change by government notification; confirm on{' '}
              <a href="https://www.cbic.gov.in/" target="_blank" rel="noopener noreferrer">
                cbic.gov.in
              </a>{' '}
              before travelling.
            </li>
          </ul>
          <div className="guide-links">
            <Link to="/india-gold-jewellery-calculator">
              Try India 22K Jewellery Bill Calculator <ArrowRight size={13} />
            </Link>
            <Link to="/india/gold/">
              India Gold Rates <ArrowRight size={13} />
            </Link>
            <Link to="/united-arab-emirates/gold/">
              UAE Gold Rates <ArrowRight size={13} />
            </Link>
          </div>
        </div>

        <div className="disclaimer-note">
          <ShieldCheck size={14} /> Rates update live from TradingView &amp; local bullion
          associations. FX conversion uses live USD/INR and USD/AED mid-market rates; card/FX
          markup (~1–2% if paying by Indian card in Dubai) is not included.
        </div>
      </div>
    </main>
  );
};

export default DubaiVsIndiaPage;
