import React, { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { AppOutletContext } from '../types/metals';
import { GRAMS_PER_TROY_OZ } from '../services/priceEngine';
import { useAssociationRates, getFreshAssociationRate } from '../hooks/useAssociationRates';
import { Gem, Receipt, ShieldCheck, ArrowRight } from 'lucide-react';

type KaratKey = '24K' | '22K' | '18K' | '14K';
type UnitKey = 'g' | 'pavan' | 'tola';
type MakingMode = 'percent' | 'per-gram';

const KARATS: Record<KaratKey, { label: string; purity: number }> = {
  '24K': { label: '24K (99.99% Pure)', purity: 1 },
  '22K': { label: '22K (91.6% Standard Jewellery)', purity: 0.916 },
  '18K': { label: '18K (75.0% Studded / Daily)', purity: 0.75 },
  '14K': { label: '14K (58.3% Lightweight)', purity: 0.583 },
};

const UNIT_GRAMS: Record<UnitKey, { label: string; grams: number }> = {
  g: { label: 'Grams (g)', grams: 1 },
  pavan: { label: 'Pavan / Sovereign (8g)', grams: 8 },
  tola: { label: 'Tola (11.6638g)', grams: 11.6638 },
};

const formatInr = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);

const IndiaJewelleryCalculatorPage: React.FC = () => {
  const ctx = useOutletContext<AppOutletContext>();
  const associationRates = useAssociationRates();

  const [karat, setKarat] = useState<KaratKey>('22K');
  const [weight, setWeight] = useState<number>(10);
  const [unit, setUnit] = useState<UnitKey>('g');
  const [makingMode, setMakingMode] = useState<MakingMode>('percent');
  const [makingPercent, setMakingPercent] = useState<string>('10');
  const [makingPerGram, setMakingPerGram] = useState<string>('550');
  const [makingDiscountPct, setMakingDiscountPct] = useState<string>('0');
  const [extraCharges, setExtraCharges] = useState<string>('45'); // HUID hallmarking ₹45/piece

  useEffect(() => {
    const prev = document.title;
    document.title =
      'India Gold Jewellery Bill & Making Charges Calculator (22K / 24K + 3% GST) | MetalPrices.Online';
    return () => {
      document.title = prev;
    };
  }, []);

  const inAssoc = getFreshAssociationRate(associationRates, 'IN', 'gold');
  const rate24kPerGram =
    inAssoc?.perGramPure ??
    ((ctx.prices.gold * ctx.exchangeRates.INR) / GRAMS_PER_TROY_OZ) * 1.15;

  const bill = useMemo(() => {
    const totalGrams = Math.max(0, weight || 0) * UNIT_GRAMS[unit].grams;
    const karatRate = rate24kPerGram * KARATS[karat].purity;
    const goldValue = totalGrams * karatRate;

    const grossMaking =
      makingMode === 'percent'
        ? goldValue * (Math.max(0, parseFloat(makingPercent) || 0) / 100)
        : totalGrams * Math.max(0, parseFloat(makingPerGram) || 0);

    const discountFrac = Math.min(100, Math.max(0, parseFloat(makingDiscountPct) || 0)) / 100;
    const makingDiscount = grossMaking * discountFrac;
    const netMaking = grossMaking - makingDiscount;
    const extra = Math.max(0, parseFloat(extraCharges) || 0);

    const subtotal = goldValue + netMaking + extra;
    const gst = subtotal * 0.03; // Composite jewellery supply attracts 3% GST in India
    const finalBill = subtotal + gst;
    const markupOverGoldPct = goldValue > 0 ? ((finalBill - goldValue) / goldValue) * 100 : 0;

    return {
      totalGrams,
      karatRate,
      goldValue,
      grossMaking,
      makingDiscount,
      netMaking,
      extra,
      subtotal,
      gst,
      finalBill,
      markupOverGoldPct,
    };
  }, [
    weight,
    unit,
    karat,
    rate24kPerGram,
    makingMode,
    makingPercent,
    makingPerGram,
    makingDiscountPct,
    extraCharges,
  ]);

  const compareScenarios = [8, 12, 16, 22].map((pct) => {
    const mk = bill.goldValue * (pct / 100);
    const total = (bill.goldValue + mk + bill.extra) * 1.03;
    return { pct, total, extraVs8: total - (bill.goldValue * 1.08 + bill.extra) * 1.03 };
  });

  return (
    <main className="dashboard-grid">
      <div className="calc-container card-panel">
        <div className="panel-title">
          <Gem size={22} className="glow-gold-text" />
          <h1>India Gold Jewellery Bill &amp; Making Charges Calculator</h1>
        </div>
        <p className="panel-subtitle">
          Verify any Indian jeweller&apos;s quote against live{' '}
          <strong>{inAssoc?.associationShort ?? 'IBJA / MCX'}</strong> 24K &amp; 22K rates — with
          making charges (% or ₹/g), HUID hallmarking, and 3% GST.
        </p>

        {/* Live Karat Reference Strip */}
        <div className="comparison-strip">
          {(['24K', '22K', '18K', '14K'] as KaratKey[]).map((k) => {
            const perG = rate24kPerGram * KARATS[k].purity;
            return (
              <div
                key={k}
                className={`comparison-pill ${karat === k ? 'active-pill' : ''}`}
                onClick={() => setKarat(k)}
                style={{ cursor: 'pointer' }}
              >
                <span className="pill-label">🇮🇳 {k} Gold / g</span>
                <strong>{formatInr(perG)}</strong>
                <span className="pill-sub">{formatInr(perG * 10)} / 10g</span>
              </div>
            );
          })}
        </div>

        <div className="calc-grid">
          <div className="calc-controls">
            <div className="input-group">
              <label>Select Purity (Karat)</label>
              <div className="toggle-group">
                {(['22K', '24K', '18K', '14K'] as KaratKey[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`toggle-btn ${karat === k ? 'active' : ''}`}
                    onClick={() => setKarat(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            <div className="two-col-inputs">
              <div className="input-group">
                <label htmlFor="ind-jewel-weight">Net Gold Weight</label>
                <div className="weight-input-row">
                  <input
                    id="ind-jewel-weight"
                    type="number"
                    min="0.1"
                    step="0.5"
                    value={weight || ''}
                    onChange={(e) => setWeight(parseFloat(e.target.value) || 0)}
                  />
                  {unit === 'g' && (
                    <div className="preset-chips">
                      {[1, 4, 8, 10, 20].map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`tf-btn ${weight === g ? 'active' : ''}`}
                          onClick={() => setWeight(g)}
                        >
                          {g}g
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="input-group">
                <label htmlFor="ind-jewel-unit">Unit</label>
                <select
                  id="ind-jewel-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as UnitKey)}
                >
                  {(Object.keys(UNIT_GRAMS) as UnitKey[]).map((u) => (
                    <option key={u} value={u}>
                      {UNIT_GRAMS[u].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="input-group">
              <label>Making Charges Mode</label>
              <div className="toggle-group" style={{ marginBottom: '8px' }}>
                <button
                  type="button"
                  className={`toggle-btn ${makingMode === 'percent' ? 'active' : ''}`}
                  onClick={() => setMakingMode('percent')}
                >
                  Percentage (%)
                </button>
                <button
                  type="button"
                  className={`toggle-btn ${makingMode === 'per-gram' ? 'active' : ''}`}
                  onClick={() => setMakingMode('per-gram')}
                >
                  Flat ₹ / gram
                </button>
              </div>

              {makingMode === 'percent' ? (
                <input
                  aria-label="Making charges percentage"
                  type="number"
                  min="0"
                  step="0.5"
                  value={makingPercent}
                  onChange={(e) => setMakingPercent(e.target.value)}
                />
              ) : (
                <input
                  aria-label="Making charges per gram in INR"
                  type="number"
                  min="0"
                  step="25"
                  value={makingPerGram}
                  onChange={(e) => setMakingPerGram(e.target.value)}
                />
              )}
            </div>

            <div className="two-col-inputs">
              <div className="input-group">
                <label htmlFor="ind-mk-discount">Making Discount (%)</label>
                <input
                  id="ind-mk-discount"
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={makingDiscountPct}
                  onChange={(e) => setMakingDiscountPct(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label htmlFor="ind-extra">HUID / Stone Charges (₹)</label>
                <input
                  id="ind-extra"
                  type="number"
                  min="0"
                  step="10"
                  value={extraCharges}
                  onChange={(e) => setExtraCharges(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Itemized Invoice Breakdown */}
          <div className="results-panel">
            <div className="verdict-banner">
              <span className="verdict-eyebrow">
                <Receipt size={14} /> Estimated Counter Bill ({bill.totalGrams.toFixed(2)}g {karat})
              </span>
              <strong className="verdict-amount" style={{ color: 'var(--gold)' }}>
                {formatInr(bill.finalBill)}
              </strong>
              <span className="verdict-sub">
                Effective markup over raw {karat} gold value: +{bill.markupOverGoldPct.toFixed(2)}%
              </span>
            </div>

            <div className="cost-breakdown" style={{ marginTop: '14px' }}>
              <div className="cost-section-label">Itemized Jeweller Bill</div>
              <div className="cost-row">
                <span>Applied {karat} Rate (per gram)</span>
                <span>{formatInr(bill.karatRate)} / g</span>
              </div>
              <div className="cost-row">
                <span>Net Gold Value ({bill.totalGrams.toFixed(2)}g)</span>
                <span>{formatInr(bill.goldValue)}</span>
              </div>
              <div className="cost-row">
                <span>
                  Making Charges (
                  {makingMode === 'percent' ? `${makingPercent || 0}%` : `₹${makingPerGram || 0}/g`}
                  )
                </span>
                <span>+{formatInr(bill.grossMaking)}</span>
              </div>
              {bill.makingDiscount > 0 && (
                <div className="cost-row">
                  <span>Making Charge Discount ({makingDiscountPct}%)</span>
                  <span style={{ color: 'var(--up-green)' }}>
                    -{formatInr(bill.makingDiscount)}
                  </span>
                </div>
              )}
              {bill.extra > 0 && (
                <div className="cost-row">
                  <span>HUID Hallmarking / Stone Charges</span>
                  <span>+{formatInr(bill.extra)}</span>
                </div>
              )}
              <div className="cost-row">
                <span>Taxable Subtotal</span>
                <span>{formatInr(bill.subtotal)}</span>
              </div>
              <div className="cost-row">
                <span>India GST (3% on Gold + Making)</span>
                <span>+{formatInr(bill.gst)}</span>
              </div>
              <div className="cost-row total-row">
                <span>Final Payable Invoice</span>
                <span>{formatInr(bill.finalBill)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Making charge comparison table */}
        <div className="tax-guide-box">
          <div className="guide-head">
            <h2>Spot the Overcharge — Compare Making Charges for {bill.totalGrams.toFixed(2)}g {karat}</h2>
          </div>
          <div className="purity-table" style={{ marginTop: '10px' }}>
            <div className="purity-row header with-vat">
              <span>Jewellery Tier</span>
              <span>Final Bill (incl. 3% GST)</span>
              <span>Extra vs 8% Plain</span>
            </div>
            {compareScenarios.map((s) => (
              <div key={s.pct} className="purity-row with-vat">
                <span>
                  {s.pct}% Making (
                  {s.pct === 8
                    ? 'Machine chain/bangle'
                    : s.pct === 12
                      ? 'Standard retail'
                      : s.pct === 16
                        ? 'Handcrafted/temple'
                        : 'Designer/bridal'}
                  )
                </span>
                <span className="purity-price">{formatInr(s.total)}</span>
                <span className="purity-price incl">
                  {s.extraVs8 <= 0.5 ? 'Baseline' : `+${formatInr(s.extraVs8)}`}
                </span>
              </div>
            ))}
          </div>
          <div className="guide-links">
            <Link to="/dubai-vs-india-gold">
              Compare Dubai vs India Gold Price <ArrowRight size={13} />
            </Link>
            <Link to="/india/gold/">
              India Gold Purity Table <ArrowRight size={13} />
            </Link>
          </div>
        </div>

        <div className="disclaimer-note">
          <ShieldCheck size={14} /> Note: Always verify whether your jeweller quotes 22K based on{' '}
          91.6% of 24K ({inAssoc?.associationShort ?? 'IBJA/MCX'} standard) and confirm HUID
          hallmarking on every piece.
        </div>
      </div>
    </main>
  );
};

export default IndiaJewelleryCalculatorPage;
