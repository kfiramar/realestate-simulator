// Pure logic module

// Purchase Tax brackets (valid 16.01.2024 to 15.01.2028)
const PURCHASE_TAX_FIRST = [[1978745, 0], [2347040, 0.035], [6055070, 0.05], [20183565, 0.08], [Infinity, 0.10]];
const PURCHASE_TAX_ADD = [[6055070, 0.08], [Infinity, 0.10]];

function qualifiesForSingleHomeRates(buyerType) {
    return buyerType === 'first' || buyerType === 'replacement';
}

function validateMortgageMix(mix = {}) {
    const pct = key => {
        const value = Number(mix[key]);
        return Number.isFinite(value) && value > 0 ? value : 0;
    };
    const allocationTotal = pct('prime') + pct('kalats') + pct('katz') + pct('malatz') + pct('matz');
    const fixedRateShare = pct('kalats') + pct('katz');
    const allocationValid = Math.abs(allocationTotal - 100) < 0.001;
    const fixedRateMinimumMet = fixedRateShare + 1e-9 >= (100 / 3);
    return { allocationTotal, fixedRateShare, allocationValid, fixedRateMinimumMet, valid: allocationValid && fixedRateMinimumMet };
}

function calcPurchaseTax(value, isFirst = true) {
    const brackets = isFirst ? PURCHASE_TAX_FIRST : PURCHASE_TAX_ADD;
    let tax = 0, prev = 0;
    for (const [limit, rate] of brackets) {
        if (value <= prev) break;
        tax += (Math.min(value, limit) - prev) * rate;
        prev = limit;
    }
    return Math.round(tax);
}

function solveAssetFromEquity(equity, downPct, buyCostPct = 0, isFirst = true, includePurchaseTax = true) {
    if (!entryInputsValid(equity, downPct, buyCostPct)) return { assetPrice: 0, purchaseTax: 0, entryCosts: 0, downPayment: 0, loan: 0 };

    let purchaseTax = 0;
    let assetPrice = equity / (downPct + buyCostPct);

    for (let i = 0; i < 20; i++) {
        const nextAssetPrice = (equity - purchaseTax) / (downPct + buyCostPct);
        const nextPurchaseTax = includePurchaseTax ? calcPurchaseTax(nextAssetPrice, isFirst) : 0;
        if (Math.abs(nextAssetPrice - assetPrice) < 0.01 && nextPurchaseTax === purchaseTax) {
            assetPrice = nextAssetPrice;
            purchaseTax = nextPurchaseTax;
            break;
        }
        assetPrice = nextAssetPrice;
        purchaseTax = nextPurchaseTax;
    }

    const buyCosts = assetPrice * buyCostPct;
    const downPayment = equity - purchaseTax - buyCosts;
    return {
        assetPrice,
        purchaseTax,
        entryCosts: purchaseTax + buyCosts,
        downPayment,
        loan: assetPrice - downPayment
    };
}

function entryInputsValid(equity, downPct, buyCostPct) {
    return isFinite(equity) && equity > 0 && isFinite(downPct) && downPct > 0 && isFinite(buyCostPct) && buyCostPct >= 0;
}

// Mas Shevach (Capital Gains Tax)
const MAS_SHEVACH_CAP = 5008000;

function calcMasShevach(salePrice, costBasis, type = 'single') {
    const gain = salePrice - costBasis;
    if (gain <= 0) return { tax: 0, exemptGain: 0, taxableGain: 0 };
    if (type === 'none') return { tax: Math.round(gain * 0.25), exemptGain: 0, taxableGain: gain };
    if (salePrice <= MAS_SHEVACH_CAP) return { tax: 0, exemptGain: gain, taxableGain: 0 };
    const exemptFrac = MAS_SHEVACH_CAP / salePrice;
    return { tax: Math.round(gain * (1 - exemptFrac) * 0.25), exemptGain: gain * exemptFrac, taxableGain: gain * (1 - exemptFrac) };
}

function calcRentalIncomeTax(monthlyGrossRent, route = 'none') {
    const gross = Number(monthlyGrossRent);
    if (!Number.isFinite(gross) || gross <= 0) return 0;
    if (route === 'none') return 0;
    if (route === 'flat10') return gross * 0.10;
    throw new RangeError(`Unsupported residential-rent tax route: ${route}`);
}

// Historical data
const H_SP = [0.1088, 0.0491, 0.1579, 0.0549, -0.3700, 0.2646, 0.1506, 0.0211, 0.1600, 0.3239, 0.1369, 0.0138, 0.1196, 0.2183, -0.0438, 0.3149, 0.1840, 0.2871, -0.1811, 0.2629, 0.2400];
const H_RE = [-0.02, 0.04, 0.00, 0.03, 0.06, 0.19, 0.15, 0.04, 0.05, 0.08, 0.06, 0.07, 0.05, 0.04, 0.01, 0.03, 0.04, 0.12, 0.18, 0.02, 0.05];
const H_EX = [4.48, 4.49, 4.45, 4.11, 3.59, 3.93, 3.73, 3.58, 3.85, 3.61, 3.58, 3.88, 3.84, 3.60, 3.59, 3.56, 3.44, 3.23, 3.36, 3.68, 3.75];
const H_CPI = [0.012, 0.024, -0.001, 0.034, 0.038, 0.039, 0.027, 0.022, 0.016, 0.018, -0.002, -0.010, -0.002, 0.004, 0.008, 0.006, -0.007, 0.028, 0.053, 0.030, 0.032];
const H_BOI = [0.041, 0.035, 0.050, 0.040, 0.035, 0.010, 0.015, 0.030, 0.025, 0.015, 0.0075, 0.001, 0.001, 0.001, 0.0025, 0.001, 0.001, 0.035, 0.045, 0.045];
const getH = (arr, i) => i < arr.length ? arr[i] : arr[arr.length - 1];
const getHistoricalValue = (arr, i, fallback) => i < arr.length ? arr[i] : fallback;

// Core calculations
function calcPmt(p, rAnn, m) {
    if (p <= 0.01) return 0;
    if (!isFinite(m) || m <= 0) throw new RangeError('Mortgage term must be a positive number of months');
    if (!isFinite(rAnn) || rAnn <= -12) throw new RangeError('Annual rate must be finite and above -1200%');
    if (rAnn === 0) return p / m;
    const r = rAnn / 12;
    return p * (r * Math.pow(1 + r, m)) / (Math.pow(1 + r, m) - 1);
}

// Money-weighted annual return (IRR), solved with a bounded bisection search.
function calcIRR(cashFlows, finalValue, totalMonths) {
    if (!Array.isArray(cashFlows) || cashFlows.length === 0 || !isFinite(totalMonths) || totalMonths <= 0) return 0;
    if (!isFinite(finalValue) || finalValue <= 0) return -100;

    const errorAt = monthlyRate => cashFlows.reduce((fv, cf) => {
        const monthsGrowing = Math.max(0, totalMonths - (Number(cf.month) || 0));
        return fv + (Number(cf.amount) || 0) * Math.pow(1 + monthlyRate, monthsGrowing);
    }, 0) - finalValue;

    // All simulator contributions are non-negative, so the future-value error is
    // monotonic. Bisection is slower than Newton-Raphson but cannot jump to an
    // invalid root or silently report a non-converged guess.
    let low = -0.999999, high = 0.01;
    let lowError = errorAt(low), highError = errorAt(high);
    while (highError < 0 && high < 1024) {
        high *= 2;
        highError = errorAt(high);
    }
    if (lowError > 0 || highError < 0) return 0;

    const valueTolerance = Math.max(1e-10, Math.abs(finalValue) * 1e-13);
    for (let i = 0; i < 200; i++) {
        const mid = (low + high) / 2;
        const midError = errorAt(mid);
        if (Math.abs(midError) <= valueTolerance || high - low <= 1e-15) { low = high = mid; break; }
        if (midError > 0) high = mid;
        else low = mid;
    }
    const monthlyRate = (low + high) / 2;
    const result = (Math.pow(1 + monthlyRate, 12) - 1) * 100;
    return isFinite(result) ? result : 0;
}

function normalizeLegacyOverrides(overrides = {}) {
    const numberOr = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    return {
        RateP: numberOr(overrides.RateP ?? overrides.prime),
        RateK: numberOr(overrides.RateK ?? overrides.kalatz),
        RateZ: numberOr(overrides.RateZ ?? overrides.katz),
        RateM: numberOr(overrides.RateM ?? overrides.malatz),
        RateMT: numberOr(overrides.RateMT ?? overrides.matz),
        SP: numberOr(overrides.SP ?? overrides.sp),
        App: numberOr(overrides.App ?? overrides.reApp),
        Int: numberOr(overrides.Int ?? overrides.boi),
        Inf: numberOr(overrides.Inf ?? overrides.cpi),
        Yld: numberOr(overrides.Yld ?? overrides.rentYield)
    };
}

// Core Simulation Engine
function simulate(params) {
    const {
        equity, downPct,
        loanTerm, // default term in years
        termMix, // { p, k, z, m, mt } (optional)
        mix, // { prime, kalats, katz, malatz, matz } (percentages)
        rates, // { prime, kalats, katz, malatz, matz } (decimal)
        market, // { sp, reApp, cpi, boi, rentYield } (decimals)
        fees, // { buy, sell, trade, mgmt }
        tax, // { use, useRent, mode }
        config, // { drift, surplusMode, exMode, history, repayMethod }
        prepay, // { p, k, m, z, mt } each with { amt, yr }
        returnSeries // boolean
    } = params;

    const repayMethod = config.repayMethod || 'spitzer';
    const purchaseDiscount = params.purchaseDiscount || 0;
    const entryCostsFromEquity = params.entryCostsFromEquity || false;
    
    // Calculate entry costs
    const purchaseTax = fees.purchaseTax || 0;
    
    // If entry costs come from equity (before mortgage), we need to solve for asset price
    // where: equity = assetPrice * downPct + entryCosts
    // So: assetPrice = (equity - entryCosts) / downPct (approximately, since buyCosts depend on assetPrice)
    let assetPrice, effectiveEquity, buyCosts, reEntryCosts;
    
    if (entryCostsFromEquity) {
        // Entry costs come from equity first
        // Solve: equity = effectiveDownPayment + purchaseTax + buyCosts
        // where: effectiveDownPayment = assetPrice * downPct
        // and: buyCosts = assetPrice * fees.buy
        // So: equity = assetPrice * downPct + purchaseTax + assetPrice * fees.buy
        // equity - purchaseTax = assetPrice * (downPct + fees.buy)
        // assetPrice = (equity - purchaseTax) / (downPct + fees.buy)
        assetPrice = (equity - purchaseTax) / (downPct + fees.buy);
        buyCosts = assetPrice * fees.buy;
        reEntryCosts = buyCosts + purchaseTax;
        effectiveEquity = equity - reEntryCosts;  // What's left for down payment
    } else {
        // Entry costs are separate (after mortgage) - original behavior
        assetPrice = equity / downPct;
        buyCosts = assetPrice * fees.buy;
        reEntryCosts = buyCosts + purchaseTax;
        effectiveEquity = equity;
    }
    
    const totalLoan = assetPrice - (entryCostsFromEquity ? effectiveEquity : equity);
    let assetVal = assetPrice / (1 - purchaseDiscount);

    const TRACK_KEYS = ['p', 'k', 'z', 'm', 'mt'];
    const mixVals = [mix.prime, mix.kalats, mix.katz, mix.malatz || 0, mix.matz || 0];
    const terms = Object.fromEntries(TRACK_KEYS.map((k, i) => [k, (termMix?.[k] || loanTerm) * 12]));
    const initPrinc = Object.fromEntries(TRACK_KEYS.map((k, i) => [k, totalLoan * (mixVals[i] / 100)]));
    let [balP, balK, balZ, balM, balMT] = TRACK_KEYS.map(k => initPrinc[k]);

    // Compare like with like. If entry costs are paid outside the stated starting
    // cash, that additional cash is also invested in the S&P counterfactual.
    const initialCashOutlay = equity + (entryCostsFromEquity ? 0 : reEntryCosts);
    let totalCashInvested = initialCashOutlay;

    const spCashFlows = [{ month: 0, amount: initialCashOutlay }];
    const reCashFlows = [{ month: 0, amount: initialCashOutlay }];

    const initialInvestedValue = initialCashOutlay * (1 - fees.trade);
    let spUnits = 0, spBasisLinked = initialCashOutlay, spBasisUSD = 0, spInvestedILS = initialCashOutlay, spValueHedged = initialInvestedValue;
    const startEx = getH(H_EX, 0);
    let currentEx = startEx;
    if (config.exMode !== 'hedged') { spUnits = initialInvestedValue / startEx; spBasisUSD = initialCashOutlay / startEx; }

    let reSideStockValue = 0, reSideStockBasis = 0, reSideStockBasisLinked = 0, reSideCash = 0, spSideCash = 0;
    let totalInterestWasted = 0, totalRentCollected = 0, totalRentTax = 0, totalMaintenance = 0, firstPosMonth = null, lastDeficitMonth = -1, realizedSpTax = 0;

    const series = { labels: [], reDataPct: [], spDataPct: [], reDataVal: [], spDataVal: [], surplusVal: [], surplusPct: [], flowMort: [], flowRent: [], flowNet: [], flowInt: [], flowPrinc: [] };

    let cpiIndex = 1.0;
    const spreadPrime = rates.prime - market.boi, spreadMalatz = (rates.malatz || 0) - market.boi, spreadMatz = (rates.matz || 0) - market.boi;
    let ratePrime = rates.prime, rateMalatz = rates.malatz || 0, rateMatz = rates.matz || 0;
    const mDrift = Math.pow(1 + (config.drift / 100), 1 / 12) - 1;

    for (let y = 0; y < params.simHorizon; y++) {
        const useHist = config.history || {};
        // The bundled history covers 2004-2024. Beyond it, use the user's fixed
        // assumption instead of repeating the final observation indefinitely.
        const rSP = useHist.SP?.is ? getHistoricalValue(H_SP, y, market.sp) : market.sp;
        const rApp = useHist.App?.is ? getHistoricalValue(H_RE, y, market.reApp) : market.reApp;
        const rInf = useHist.Inf?.is ? getHistoricalValue(H_CPI, y, market.cpi) : market.cpi;
        const baseBoI = useHist.Int?.is ? getHistoricalValue(H_BOI, y, market.boi) : market.boi;

        ratePrime = baseBoI + spreadPrime;
        const rateKalats = rates.kalats, rateKatz = rates.katz;

        let rYld = market.rentYield;
        if (useHist.Yld?.is) rYld = 0.042 - ((Math.min(y, 20) / 20) * (0.042 - 0.028));

        // Monthly Factors
        const netAnnualSpFactor = (1 + rSP) * (1 - fees.mgmt);
        const mSP = netAnnualSpFactor <= 0 ? -1 : Math.pow(netAnnualSpFactor, 1 / 12) - 1;
        const mApp = Math.pow(1 + rApp, 1 / 12) - 1;
        const mInf = Math.pow(1 + rInf, 1 / 12) - 1;

        // Annual Aggregates for Charts
        let firstMonthRent = 0, firstMonthInt = 0, firstMonthPrinc = 0, firstMonthNet = 0;

        // Apply prepayments at start of specified year
        if (prepay && Array.isArray(prepay)) {
            const bals = { p: balP, k: balK, m: balM, z: balZ, mt: balMT };
            prepay.filter(p => p.yr - 1 === y && p.amt > 0).forEach(p => {
                const isCpi = ['z', 'mt'].includes(p.track);
                const nominalCash = p.amt;
                
                // For CPI tracks, the balance is Real Principal.
                // We must calculate how much Real Principal the Nominal Cash clears.
                let realPrincipalToPay = isCpi ? nominalCash / cpiIndex : nominalCash;
                
                // Cap at remaining balance
                if (realPrincipalToPay > (bals[p.track] || 0)) {
                    realPrincipalToPay = bals[p.track] || 0;
                }

                if (realPrincipalToPay > 0) {
                    bals[p.track] -= realPrincipalToPay;
                    
                    // The actual cash flow is the Nominal value
                    const actualNominalCash = isCpi ? realPrincipalToPay * cpiIndex : realPrincipalToPay;

                    totalCashInvested += actualNominalCash;
                    spCashFlows.push({ month: y * 12, amount: actualNominalCash });
                    reCashFlows.push({ month: y * 12, amount: actualNominalCash });
                    const netAlternativeInvestment = actualNominalCash * (1 - fees.trade);
                    spValueHedged += netAlternativeInvestment; spInvestedILS += actualNominalCash; spBasisLinked += actualNominalCash;
                    if (config.exMode !== 'hedged') { spUnits += netAlternativeInvestment / currentEx; spBasisUSD += actualNominalCash / currentEx; }
                }
            });
            balP = bals.p; balK = bals.k; balM = bals.m; balZ = bals.z; balMT = bals.mt;
        }

        for (let m = 0; m < 12; m++) {
            const globalM = (y * 12) + m;

            // 5-Year Reset Logic for Malatz/Matz
            if (globalM > 0 && globalM % 60 === 0) {
                rateMalatz = baseBoI + spreadMalatz;
                rateMatz = baseBoI + spreadMatz;
            }

            // Payments
            let pmtTotal = 0, intTotal = 0, princTotal = 0;

            // CPI-linked track payment helper (Katz/Matz)
            // Israeli CPI-linked mortgages: balance stored in "real" (base) terms, scaled by cpiIndex for nominal values.
            // Correct formula: P_indexed = P_real × (I_t / I_base), Interest = P_indexed × (r/12)
            // Simplification: we skip interim period base index adjustment and daily interpolation (<0.1% impact over loan term)
            const processTrack = (bal, rate, ml, initP, term, cpiLinked) => {
                if (bal <= 10 || ml <= 0) return { bal, pmt: 0, int: 0, princ: 0 };
                const realI = bal * (rate / 12);
                const realPr = Math.max(0, Math.min(bal, repayMethod === 'equalPrincipal' ? initP / term : calcPmt(bal, rate, ml) - realI));
                const newBal = bal - realPr;
                if (cpiLinked) {
                    // Nominal payment = real payment × cpiIndex (both interest and principal scale with CPI)
                    return { bal: newBal, pmt: (realI + realPr) * cpiIndex, int: realI * cpiIndex, princ: realPr * cpiIndex };
                }
                return { bal: newBal, pmt: realI + realPr, int: realI, princ: realPr };
            };

            // Process all tracks
            let r;
            r = processTrack(balP, ratePrime, terms.p - globalM, initPrinc.p, terms.p, false);
            balP = r.bal; pmtTotal += r.pmt; intTotal += r.int; princTotal += r.princ;

            r = processTrack(balK, rateKalats, terms.k - globalM, initPrinc.k, terms.k, false);
            balK = r.bal; pmtTotal += r.pmt; intTotal += r.int; princTotal += r.princ;

            r = processTrack(balZ, rateKatz, terms.z - globalM, initPrinc.z, terms.z, true);
            balZ = r.bal; pmtTotal += r.pmt; intTotal += r.int; princTotal += r.princ;

            r = processTrack(balM, rateMalatz, terms.m - globalM, initPrinc.m, terms.m, false);
            balM = r.bal; pmtTotal += r.pmt; intTotal += r.int; princTotal += r.princ;

            r = processTrack(balMT, rateMatz, terms.mt - globalM, initPrinc.mt, terms.mt, true);
            balMT = r.bal; pmtTotal += r.pmt; intTotal += r.int; princTotal += r.princ;

            totalInterestWasted += intTotal;

            // Rent
            const grossRent = (assetVal * rYld) / 12;
            // tax.useRent represents the Section 122 flat 10% route. It is a
            // distinct route from the monthly exemption and applies to gross rent.
            const rentTaxVal = calcRentalIncomeTax(grossRent, tax.useRent ? 'flat10' : 'none');
            const maintenanceCost = grossRent * params.maintPct;
            const netRent = grossRent - maintenanceCost - rentTaxVal;

            totalRentCollected += netRent;
            totalRentTax += rentTaxVal;
            totalMaintenance += maintenanceCost;
            const oop = pmtTotal - netRent;


            if (m === 0) {
                firstMonthRent = netRent;
                firstMonthInt = intTotal;
                firstMonthPrinc = princTotal;
                firstMonthNet = netRent - pmtTotal;
            }

            if (firstPosMonth === null && oop <= 0) firstPosMonth = globalM;
            if (oop > 0) lastDeficitMonth = globalM;

            // Surplus / Deficit
            if (oop < 0) {
                const surplus = Math.abs(oop);
                const mode = config.surplusMode;
                if (mode === 'invest' || mode === true) {
                    const net = surplus * (1 - fees.trade);
                    reSideStockValue += net; reSideStockBasis += surplus; reSideStockBasisLinked += surplus;
                } else reSideCash += surplus;

                if (mode === 'match') {
                    const isHedged = config.exMode === 'hedged';
                    const portfolioValue = isHedged ? spValueHedged : spUnits * currentEx;
                    if (portfolioValue > 0) {
                        const activeBasis = tax.mode === 'real' ? spBasisLinked : isHedged ? spInvestedILS : spBasisUSD * currentEx;
                        const gainRatio = Math.max(0, 1 - (activeBasis / portfolioValue));
                        const taxRatio = tax.useSP ? gainRatio * 0.25 : 0;
                        const netRatio = Math.max(0.000001, 1 - fees.trade - taxRatio);
                        const used = Math.min(portfolioValue, surplus / netRatio);
                        const soldFraction = used / portfolioValue;
                        const saleTax = used * taxRatio;

                        if (isHedged) spValueHedged -= used;
                        else spUnits *= (1 - soldFraction);
                        spInvestedILS *= (1 - soldFraction);
                        spBasisUSD *= (1 - soldFraction);
                        spBasisLinked *= (1 - soldFraction);
                        realizedSpTax += saleTax;
                        spSideCash += used * (1 - fees.trade) - saleTax;
                    }
                }
            } else {
                // Deficit - inject into S&P
                totalCashInvested += oop;
                spCashFlows.push({ month: globalM, amount: oop });
                reCashFlows.push({ month: globalM, amount: oop });
                spBasisLinked += oop;
                const net = oop * (1 - fees.trade);
                if (config.exMode === 'hedged') { spValueHedged += net; spInvestedILS += oop; }
                else { spUnits += net / currentEx; spBasisUSD += oop / currentEx; }
            }

            spBasisLinked *= (1 + mInf);
            reSideStockBasisLinked *= (1 + mInf);

            // Growth
            if (config.exMode === 'hedged') spValueHedged *= (1 + mSP);
            else spUnits *= (1 + mSP);
            reSideStockValue *= (1 + mSP);

            // End-of-month appreciation/inflation/exchange updates
            cpiIndex *= (1 + mInf);
            assetVal *= (1 + mApp);
            if (config.exMode !== 'hist') currentEx *= (1 + mDrift);
            else currentEx = getH(H_EX, y);

            // Chart Data (End of Year)
            if (m === 11 && returnSeries) {
                // PRE-TAX for chart - tax only at exit (shown in tax zone)
                const remainingLoan = balP + balK + (balZ * cpiIndex) + balM + (balMT * cpiIndex);
                const exitVal = assetVal * (1 - fees.sell);
                const spValILS = config.exMode === 'hedged' ? spValueHedged : spUnits * currentEx;
                // Only subtract entry costs if they weren't already deducted from equity (smaller asset)
                const grossRE = (exitVal - remainingLoan) + reSideStockValue + reSideCash;
                const grossSP = spValILS + spSideCash;

                series.labels.push(y + 1);
                series.flowRent.push(firstMonthRent);
                series.flowInt.push(-firstMonthInt);
                series.flowPrinc.push(-firstMonthPrinc);
                series.flowNet.push(firstMonthNet);
                series.reDataVal.push(grossRE);
                series.spDataVal.push(grossSP);
                
                const div = totalCashInvested > 1 ? totalCashInvested : 1;
                series.reDataPct.push(((grossRE - div) / div) * 100);
                series.spDataPct.push(((grossSP - div) / div) * 100);
                series.surplusVal.push(reSideStockValue);
                series.surplusPct.push((reSideStockValue / div) * 100);
            }
        }
    }

    // Final Calculation
    const remainingLoan = balP + balK + (balZ * cpiIndex) + balM + (balMT * cpiIndex);
    const exitValue = assetVal * (1 - fees.sell);
    const earlyRepaymentFee = remainingLoan > 0.01 ? Math.max(0, Number(fees.earlyRepayment) || 0) : 0;
    const spValILS = config.exMode === 'hedged' ? spValueHedged : spUnits * currentEx;

    let reSideTax = 0;
    if (tax.useRE) {
        const reBasis = tax.mode === 'real' ? reSideStockBasisLinked : reSideStockBasis;
        if (reSideStockValue > reBasis) reSideTax = (reSideStockValue - reBasis) * 0.25;
    }
    
    // Purchase tax, buying friction and selling friction can be deductible for
    // Mas Shevach when properly documented. This remains an estimate because the
    // simulator does not collect dates, depreciation, improvements or eligibility.
    const indexedAcquisitionBasis = (assetPrice + buyCosts + purchaseTax) * cpiIndex;
    const estimatedTaxBasis = indexedAcquisitionBasis + (assetVal * fees.sell);
    const masShevach = tax.useMasShevach ? calcMasShevach(assetVal, estimatedTaxBasis, tax.masShevachType || 'single').tax : 0;
    const netRE = exitValue - masShevach - earlyRepaymentFee - remainingLoan + (reSideStockValue - reSideTax) + reSideCash;

    let finalSpTax = 0;
    if (tax.useSP) {
        const profit = tax.mode === 'real' ? spValILS - spBasisLinked
            : config.exMode === 'hedged' ? spValILS - spInvestedILS
            : (spUnits - spBasisUSD) * currentEx;
        if (profit > 0) finalSpTax = profit * 0.25;
    }
    const spTax = realizedSpTax + finalSpTax;
    const netSP = spValILS - finalSpTax + spSideCash;

    const totalMonths = params.simHorizon * 12;
    const cagrRE = calcIRR(reCashFlows, netRE, totalMonths);
    const cagrSP = calcIRR(spCashFlows, netSP, totalMonths);

    // Pre-tax values for chart visualization
    const grossRE = exitValue - earlyRepaymentFee - remainingLoan + reSideStockValue + reSideCash;
    const grossSP = spValILS + spSideCash;
    const totalRETax = masShevach + reSideTax;

    return {
        netRE, netSP, cagrRE, cagrSP,
        grossRE, grossSP, totalRETax, reSideTax,
        totalCashInvested, initialCashOutlay, totalInterestWasted, totalRentCollected, totalRentTax, totalMaintenance,
        firstPosMonth, sustainablePosMonth: lastDeficitMonth < totalMonths - 1 ? lastDeficitMonth + 1 : null, remainingLoan, reSideStockValue,
        spValueHedged, spUnits, spBasisLinked, spBasisUSD,
        masShevach, spTax, realizedSpTax, finalSpTax, earlyRepaymentFee, series,
        balances: { p: balP, k: balK, z: balZ, m: balM, mt: balMT }, cpiIndex,
        finalAssetValue: assetVal
    };
}

// Adapter for legacy calcCAGR callers (Optimizer & Tests)
function calcCAGR(eq, downPct, mortDur, simDur, useTaxSP, tradeFee, merFee, exModeCalc, taxModeCalc, cfgCalc, overrides, useRentTax, mix, buyCostPct, maintPct, sellCostPct, drift, surplusMode, useTaxRE, termMix, purchaseTax, useMasShevach, masShevachType, purchaseDiscount) {
    const taxSP = useTaxSP ?? true, taxRE = useTaxRE ?? taxSP;
    const assumptions = normalizeLegacyOverrides(overrides);
    return simulate({
        equity: eq, downPct, loanTerm: mortDur, simHorizon: simDur, mix, maintPct, purchaseDiscount: purchaseDiscount || 0,
        termMix: termMix || { p: mortDur, k: mortDur, z: mortDur, m: mortDur, mt: mortDur },
        rates: { prime: assumptions.RateP, kalats: assumptions.RateK, katz: assumptions.RateZ, malatz: assumptions.RateM, matz: assumptions.RateMT },
        market: { sp: assumptions.SP, reApp: assumptions.App, cpi: assumptions.Inf, boi: assumptions.Int, rentYield: assumptions.Yld },
        fees: { buy: buyCostPct, sell: sellCostPct, trade: tradeFee, mgmt: merFee, purchaseTax: purchaseTax || 0 },
        tax: { useSP: taxSP, useRE: taxRE, useRent: useRentTax, useMasShevach: useMasShevach || false, masShevachType: masShevachType || 'single', mode: taxModeCalc },
        config: { drift, surplusMode, exMode: exModeCalc, history: cfgCalc },
        returnSeries: false
    }).cagrRE;
}

function searchSweetSpots(params) {
    const { eq, curDown, curDur, simDur, useTaxSP, useTaxRE, useRentTax, tradeFee, merFee, buyCostPct, maintPct, sellCostPct, overrides, mix, drift, lockDown, lockTerm, lockHor, horMode, cfg, exMode, taxMode, calcOverride, surplusMode, termMix, purchaseTax, useMasShevach, masShevachType, purchaseDiscount, optimizeMode } = params;

    const assumptions = normalizeLegacyOverrides(overrides);
    const scoreFn = (d, t, h) => {
        const res = simulate({
            equity: eq, downPct: d / 100, loanTerm: t, simHorizon: h, mix, maintPct, purchaseDiscount: purchaseDiscount || 0,
            termMix: termMix || { p: t, k: t, z: t, m: t, mt: t },
            rates: { prime: assumptions.RateP, kalats: assumptions.RateK, katz: assumptions.RateZ, malatz: assumptions.RateM, matz: assumptions.RateMT },
            market: { sp: assumptions.SP, reApp: assumptions.App, cpi: assumptions.Inf, boi: assumptions.Int, rentYield: assumptions.Yld },
            fees: { buy: buyCostPct, sell: sellCostPct, trade: tradeFee, mgmt: merFee, purchaseTax: purchaseTax || 0 },
            tax: { useSP: useTaxSP ?? true, useRE: useTaxRE ?? useTaxSP ?? true, useRent: useRentTax, useMasShevach: useMasShevach || false, masShevachType: masShevachType || 'single', mode: taxMode },
            config: { drift, surplusMode, exMode, history: cfg }, returnSeries: false
        });
        return optimizeMode === 'outperform' ? (res.netSP > 0 ? ((res.netRE - res.netSP) / res.netSP) * 100 : res.netRE) : res.cagrRE;
    };

    const range = (start, end, step) => { const r = []; for (let i = start; i <= end; i += step) r.push(i); return r; };
    const downVals = lockDown ? [curDown * 100] : range(25, 100, 5);
    const termVals = lockTerm ? [curDur] : range(10, 30, 1);
    const horVals = lockHor || horMode === 'auto' ? [simDur] : range(5, 50, 2);

    let best = { d: downVals[0], t: termVals[0], h: horVals[0], c: -Infinity };
    for (const d of downVals) {
        for (const t of termVals) {
            for (const h of horVals) {
                const simH = (horMode === 'auto' && !lockHor) ? t : h;
                const c = calcOverride ? calcOverride(eq, d / 100, t, simH, useTaxSP, tradeFee, merFee, exMode, taxMode, cfg, overrides, useRentTax, mix, buyCostPct, maintPct, sellCostPct, drift, surplusMode, useTaxRE, termMix, purchaseTax, useMasShevach, masShevachType, purchaseDiscount) : scoreFn(d, t, simH);
                if (c > best.c || (Math.abs(c - best.c) < 0.05 && t > best.t)) best = { d, t, h: simH, c };
            }
        }
    }
    return best;
}

// Balance after k payments (closed-form)
function calcBalanceAfterK(P, rAnn, n, k, method = 'spitzer') {
    if (k >= n) return 0;
    if (k <= 0) return P;
    if (method === 'equalPrincipal') return P * (1 - k / n);
    const r = rAnn / 12;
    if (r === 0) return P * (1 - k / n);
    const A = calcPmt(P, rAnn, n), factor = Math.pow(1 + r, k);
    return P * factor - A * (factor - 1) / r;
}

// Total interest over loan life (closed-form)
function calcTotalInterest(P, rAnn, n, method = 'spitzer') {
    if (method === 'equalPrincipal') return (rAnn / 12) * P * (n + 1) / 2;
    return calcPmt(P, rAnn, n) * n - P;
}

// Generate full amortization schedule
function generateSchedule(params) {
    const { principal: P, annualRate, termMonths: n, method = 'spitzer', cpiLinked = false, cpiRate = 0, rateResets = [] } = params;
    const schedule = [], resets = [...rateResets].sort((a, b) => a.month - b.month);
    let balance = P, currentRate = annualRate, totalInterest = 0, totalPayments = 0, resetIdx = 0, cpiIndex = 1;
    const round = v => Math.round(v * 100) / 100;

    for (let t = 1; t <= n; t++) {
        while (resetIdx < resets.length && resets[resetIdx].month === t) {
            currentRate = resets[resetIdx++].newRate;
        }

        const openingBalance = balance;
        let cpiFactor = 1, cpiAdjustment = 0;
        if (cpiLinked) {
            const annualCpi = Array.isArray(cpiRate) ? (cpiRate[Math.floor((t - 1) / 12)] ?? cpiRate[cpiRate.length - 1]) : cpiRate;
            cpiFactor = Math.pow(1 + annualCpi, 1 / 12);
            cpiAdjustment = openingBalance * cpiIndex * (cpiFactor - 1);
            cpiIndex *= cpiFactor;
        }

        const realInterest = balance * (currentRate / 12);
        let realPrincipalPaid = method === 'equalPrincipal'
            ? Math.min(P / n, balance)
            : calcPmt(balance, currentRate, n - t + 1) - realInterest;
        if (realPrincipalPaid > balance) realPrincipalPaid = balance;
        balance = Math.max(0, balance - realPrincipalPaid);
        const nominalScale = cpiLinked ? cpiIndex : 1;
        const interest = realInterest * nominalScale;
        const principalPaid = realPrincipalPaid * nominalScale;
        const payment = interest + principalPaid;
        totalInterest += interest; totalPayments += payment;

        const roundedInterest = round(interest);
        const roundedPrincipal = round(principalPaid);
        // The displayed row must reconcile to the cent. Rounding the three
        // components independently can otherwise create a visible one-cent gap.
        schedule.push({ month: t, payment: round(roundedInterest + roundedPrincipal), interest: roundedInterest, principal: roundedPrincipal, balance: round(balance * nominalScale), cpiAdjustment: round(cpiAdjustment) });
    }

    return { schedule, totalInterest: round(totalInterest), totalPayments: round(totalPayments), method, principal: P, annualRate, termMonths: n };
}

/**
 * Early Repayment Penalty Calculator (עמלות פירעון מוקדם)
 * Based on Banking (Early Repayment of Housing Loans) Order, 5762-2002
 * 
 * Fee components per track type:
 * - Prime: No discounting fee (variable rate changes frequently) - only operational ₪60
 * - Kalatz: Operational + discounting fee (fixed, unlinked)
 * - Malatz: Operational + discounting fee until next 5-year reset (variable, unlinked)
 * - Katz: Operational + discounting fee + CPI fee if days 1-15 (fixed, CPI-linked)
 * - Matz: Operational + discounting fee until next reset + CPI fee if days 1-15 (variable, CPI-linked)
 * 
 * Simplifications:
 * - Assumes 10+ days notice (no no-notice fee)
 * - Assumes prepayment on days 16-31 (no CPI average fee)
 * - Uses current BOI rate as the "average rate" reference
 */
function calcEarlyRepaymentFee(params) {
    const {
        track,           // 'prime' | 'kalatz' | 'malatz' | 'katz' | 'matz'
        balance,         // Current outstanding balance (nominal for CPI tracks)
        contractRate,    // Annual contractual interest rate (decimal)
        boiAvgRate,      // BOI average mortgage rate for remaining term (decimal)
        remainingMonths, // Months until maturity
        originalTermMonths, // Original loan term in months (for Section 8 discount)
        monthsToReset,   // For variable tracks: months until next rate reset (null for fixed)
        cpiLinked,       // Is this a CPI-linked track?
        prepayDay,       // Day of month (1-31) for CPI fee calculation
        avgCpiChange12m, // Average monthly CPI change over last 12 months (decimal, e.g., 0.003)
        isPartial,       // Partial prepayment?
        partialAmount    // If partial, how much being prepaid
    } = params;

    // No penalty if loan term is complete
    if (remainingMonths <= 0) {
        return { operational: 0, discounting: 0, cpiAverage: 0, statutoryDiscount: 0, total: 0 };
    }

    const OPERATIONAL_FEE = 60; // ₪60 flat
    const repaidAmount = isPartial ? partialAmount : balance;
    
    let fees = {
        operational: OPERATIONAL_FEE,
        discounting: 0,
        cpiAverage: 0,
        statutoryDiscount: 0,
        total: OPERATIONAL_FEE
    };

    // Prime track: no discounting fee (rate changes too frequently)
    if (track === 'prime') {
        return fees;
    }

    // Determine effective term for discounting calculation
    // For variable tracks (malatz/matz): only until next reset
    // For fixed tracks (kalatz/katz): until maturity
    const isVariable = track === 'malatz' || track === 'matz';
    const effectiveMonths = isVariable && monthsToReset ? Math.min(monthsToReset, remainingMonths) : remainingMonths;

    // If prepaying exactly on reset date for variable tracks, only operational fee
    if (isVariable && monthsToReset === 0) {
        return fees;
    }

    // Calculate discounting fee (Section 3(3) of the Order)
    // Fee = max(0, PV_at_avg_rate - PV_at_contract_rate)
    // Only applies when BOI avg rate < contract rate
    if (boiAvgRate < contractRate && effectiveMonths > 0) {
        const monthlyPmt = calcPmt(balance, contractRate, remainingMonths);
        const rAvg = boiAvgRate / 12;
        const rContract = contractRate / 12;

        // For variable tracks, include remaining balance at reset as final "payment"
        const balanceAtEnd = isVariable ? calcBalanceAfterK(balance, contractRate, remainingMonths, effectiveMonths) : 0;

        // PV of payments at BOI average rate
        let pvAvg = 0;
        for (let i = 1; i <= effectiveMonths; i++) {
            pvAvg += monthlyPmt / Math.pow(1 + rAvg, i);
        }
        if (balanceAtEnd > 0) {
            pvAvg += balanceAtEnd / Math.pow(1 + rAvg, effectiveMonths);
        }

        // PV of payments at contractual rate
        let pvContract = 0;
        for (let i = 1; i <= effectiveMonths; i++) {
            pvContract += monthlyPmt / Math.pow(1 + rContract, i);
        }
        if (balanceAtEnd > 0) {
            pvContract += balanceAtEnd / Math.pow(1 + rContract, effectiveMonths);
        }

        let rawDiscounting = Math.max(0, pvAvg - pvContract);

        // For partial prepayment, pro-rata the fee
        if (isPartial && balance > 0) {
            rawDiscounting *= (partialAmount / balance);
        }

        // Section 8 statutory discounts based on loan age
        // Standard loans: 3-5 years = 20% off, 5+ years = 30% off
        const loanAgeMonths = (originalTermMonths || remainingMonths * 2) - remainingMonths;
        const loanAgeYears = loanAgeMonths / 12;
        let discountPct = 0;
        if (loanAgeYears >= 5) discountPct = 0.30;
        else if (loanAgeYears >= 3) discountPct = 0.20;
        
        fees.statutoryDiscount = rawDiscounting * discountPct;
        fees.discounting = rawDiscounting - fees.statutoryDiscount;
    }

    // CPI average fee (Section 5) - only for CPI-linked tracks, only days 1-15
    if (cpiLinked && prepayDay >= 1 && prepayDay <= 15 && avgCpiChange12m > 0) {
        fees.cpiAverage = repaidAmount * 0.5 * avgCpiChange12m;
    }

    fees.total = fees.operational + fees.discounting + fees.cpiAverage;
    return fees;
}

/**
 * Calculate fees for all tracks in a mortgage mix
 */
function calcTotalEarlyRepaymentFees(params) {
    const {
        balances,        // { prime, kalatz, malatz, katz, matz } - current balances
        rates,           // { prime, kalatz, malatz, katz, matz } - contractual rates
        boiAvgRate,      // BOI average rate
        remainingMonths, // { prime, kalatz, malatz, katz, matz } - remaining months per track
        originalTermMonths, // { prime, kalatz, malatz, katz, matz } - original term per track
        monthsToReset,   // { malatz, matz } - months to next reset for variable tracks
        cpiIndex,        // Current CPI index (for nominal balance calculation)
        prepayDay,       // Day of month
        avgCpiChange12m, // Average CPI change
        isPartial,
        partialAmounts   // { prime, kalatz, malatz, katz, matz } if partial
    } = params;

    const tracks = ['prime', 'kalatz', 'malatz', 'katz', 'matz'];
    const cpiTracks = ['katz', 'matz'];
    
    let totalFees = { operational: 0, discounting: 0, cpiAverage: 0, statutoryDiscount: 0, total: 0, byTrack: {} };

    let operationalCharged = false;
    for (const track of tracks) {
        const bal = balances[track] || 0;
        if (bal <= 0) continue;

        // For CPI tracks, balance is stored in real terms - convert to nominal
        const nominalBal = cpiTracks.includes(track) ? bal * cpiIndex : bal;

        const trackFees = calcEarlyRepaymentFee({
            track,
            balance: nominalBal,
            contractRate: rates[track],
            boiAvgRate,
            remainingMonths: remainingMonths[track],
            originalTermMonths: originalTermMonths?.[track],
            monthsToReset: monthsToReset?.[track],
            cpiLinked: cpiTracks.includes(track),
            prepayDay,
            avgCpiChange12m,
            isPartial,
            partialAmount: partialAmounts?.[track]
        });

        // Bank of Israel clarified that a multi-track mortgage may be charged
        // only one operational fee for the repayment operation.
        if (operationalCharged) {
            trackFees.total -= trackFees.operational;
            trackFees.operational = 0;
        } else {
            operationalCharged = true;
        }

        totalFees.byTrack[track] = trackFees;
        totalFees.operational += trackFees.operational;
        totalFees.discounting += trackFees.discounting;
        totalFees.cpiAverage += trackFees.cpiAverage;
        totalFees.statutoryDiscount += (trackFees.statutoryDiscount || 0);
        totalFees.total += trackFees.total;
    }

    return totalFees;
}

const Logic = { calcPmt, calcIRR, calcCAGR, searchSweetSpots, simulate, H_SP, H_RE, H_EX, H_CPI, H_BOI, getH, getHistoricalValue, generateSchedule, calcBalanceAfterK, calcTotalInterest, qualifiesForSingleHomeRates, validateMortgageMix, calcPurchaseTax, solveAssetFromEquity, calcMasShevach, calcRentalIncomeTax, calcEarlyRepaymentFee, calcTotalEarlyRepaymentFees };

if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
if (typeof window !== 'undefined') window.Logic = Logic;
if (typeof self !== 'undefined' && typeof window === 'undefined') self.Logic = Logic;
