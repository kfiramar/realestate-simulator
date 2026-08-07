const AppLogic = window.Logic || {};
const T = window.i18n?.T || { en: {}, he: {} };
const { SCENARIOS, TAMHEEL_PROFILES, TERM_MIN, TERM_MAX, LTV_MIN } = window.AppConfig || {};

const TRACKS = ['Prime', 'Kalats', 'Katz', 'Malatz', 'Matz'];
const $ = id => document.getElementById(id);
const $pct = id => parseFloat($(id)?.value || 0) / 100;
const $int = id => parseInt($(id)?.value || 0);
const $pill = (id, isFirst) => { const p = $(id); if (p) { p.children[0]?.classList.toggle('active', isFirst); p.children[1]?.classList.toggle('active', !isFirst); } };
const $ltr = txt => lang === 'he' ? `<span class="dir-ltr-inline">${txt}</span>` : txt;
const getMix = () => ({ prime: $int('pctPrime'), kalats: $int('pctKalats'), katz: $int('pctKatz'), malatz: $int('pctMalatz'), matz: $int('pctMatz') });
const getRates = () => ({ prime: $pct('ratePrime'), kalats: $pct('rateKalats'), katz: $pct('rateKatz'), malatz: $pct('rateMalatz'), matz: $pct('rateMatz') });

let lang = window.i18n?.getLang() || 'he';

function syncDocumentLanguage() {
    const isHe = lang === 'he';
    document.documentElement.lang = lang;
    document.documentElement.dir = isHe ? 'rtl' : 'ltr';
    document.body.classList.toggle('rtl', isHe);
}

function t(key) { return (T[lang] && T[lang][key]) || (T['en'] && T['en'][key]) || key; }
function interpolate(key, values) {
    return Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, value), t(key));
}
function formatYearsText(value, compact = true) {
    if (lang === 'he') return `${value} ${t('years')}`;
    return compact ? `${value}${t('ySuffix')}` : `${value} ${t('yrSuffix')}`;
}
function formatYearsHtml(value, compact = true) {
    if (lang === 'he') return `${$ltr(String(value))} ${t('years')}`;
    return formatYearsText(value, compact);
}

function toggleLang() {
    lang = lang === 'en' ? 'he' : 'en'; window.i18n?.setLang(lang); localStorage.setItem('lang', lang);
    syncDocumentLanguage();
    applyTranslations();
}

function applyTranslations() {
    document.querySelectorAll('[data-t]').forEach(el => {
        const lockChild = el.querySelector('.lock-toggle');
        if (lockChild) {
            if (el.firstChild?.nodeType === 3) el.firstChild.textContent = t(el.dataset.t);
        } else {
            el.textContent = t(el.dataset.t);
        }
    });
    document.querySelectorAll('[data-t-placeholder]').forEach(el => el.placeholder = t(el.dataset.tPlaceholder));
    document.querySelectorAll('[data-t-title]').forEach(el => el.title = t(el.dataset.tTitle));
    document.querySelectorAll('[data-t-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.tAria)));
    if ($('langToggle')) $('langToggle').textContent = lang === 'he' ? 'EN' : 'HE';
    enhanceAccessibility();
    updateLockUI();
    setSurplusMode(surplusMode, { skipSim: true });
    updateRateLabels();
    window.Prepayments?.renderPrepayments?.();
    runSim();
    window.Charts?.resizeChartsToContainers?.();
}

function enhanceAccessibility() {
    const labels = {
        inpEquity: 'startingCash', buyerType: 'buyerType', rDown: 'downPayment', rDur: 'mortgageTerm', rHor: 'simTimeframe',
        sSP: 'spReturn', sApp: 'appreciation', sInt: 'interest', sInf: 'inflation', sYld: 'rentYield',
        rTrade: 'depositFee', rMer: 'annualMgmtFee', rDiscount: 'discount', rBuyCost: 'buyCost', rMaint: 'maintenance', rSellCost: 'sellCost',
        inpEarlyRepayFee: 'earlyRepayQuote'
    };
    TRACKS.forEach(track => {
        const key = { Prime: 'prime', Kalats: 'kalatz', Katz: 'katz', Malatz: 'malatz', Matz: 'matz' }[track];
        labels['slider' + track] = key;
        labels['rate' + track] = key;
        labels['term' + track] = key;
    });
    document.querySelectorAll('input:not([type="hidden"]), select').forEach(el => {
        if (el.closest('label')) return;
        const key = labels[el.id];
        if (!key || (el.hasAttribute('aria-label') && el.dataset.generatedAria !== 'true')) return;
        const suffix = el.id?.startsWith('rate') ? ` — ${t('editRates')}` : el.id?.startsWith('term') ? ` — ${t('mortgageTerm')}` : '';
        el.setAttribute('aria-label', t(key) + suffix);
        el.dataset.generatedAria = 'true';
    });
}

const S = window.AppState || { get: () => null, set: () => {}, getAll: () => ({}), setAll: () => {} };

let mode, exMode, taxMode, horMode, lockDown, lockTerm, lockHor, buyerType, advancedTermMode, bootstrapping, surplusMode, repayMethod, optimizeMode, rateEditMode;

const syncState = () => ({ mode, exMode, taxMode, horMode, lockDown, lockTerm, lockHor, buyerType, advancedTermMode, bootstrapping, surplusMode, repayMethod, optimizeMode, rateEditMode } = S.getAll());
const setState = (k, v) => { S.set(k, v); syncState(); };
syncState();

const cfg = Object.fromEntries(['SP','App','Int','Yld','Inf'].map(k => [k, { is: false, b: 'b'+k, s: 's'+k, v: 'v'+k, p: 'p'+k }]));

const setPressed = (id, active) => $(id)?.setAttribute('aria-pressed', active ? 'true' : 'false');
const setExpanded = (id, expanded) => $(id)?.setAttribute('aria-expanded', expanded ? 'true' : 'false');
const setPairPressed = (id, firstActive) => {
    const p = $(id);
    if (!p) return;
    p.children[0]?.setAttribute('aria-pressed', firstActive ? 'true' : 'false');
    p.children[1]?.setAttribute('aria-pressed', firstActive ? 'false' : 'true');
};
const setActivePressed = ids => ids.forEach(id => setPressed(id, $(id)?.classList.contains('active')));

function syncAccessibilityState() {
    setPairPressed('pHor', horMode === 'auto');
    setPairPressed('pGlobal', !!S.get('globalHistMode'));
    setPairPressed('pSP', !!S.get('histSP'));
    setPairPressed('pApp', !!S.get('histApp'));
    setPairPressed('pInt', !!S.get('histInt'));
    setPairPressed('pInf', !!S.get('histInf'));
    setPairPressed('pYld', !!S.get('histYld'));
    setPressed('btnCurr', mode === 'currency');
    setPressed('btnPct', mode === 'percent');

    setPressed('lockDownBtn', !!lockDown);
    setPressed('lockTermBtn', !!lockTerm);
    setPressed('lockHorBtn', !!lockHor);
    setPressed('btnAdvancedTerm', !!advancedTermMode);
    setExpanded('btnAdvancedTerm', !!advancedTermMode);
    setExpanded('prepayHeader', !!S.get('prepayExpanded'));
    setPressed('rateToggleBtn', !!rateEditMode);

    setPressed('surplusConsume', surplusMode === 'consume');
    setPressed('surplusMatch', surplusMode === 'match');
    setPressed('surplusInvest', surplusMode === 'invest');
    setPressed('repaySpitzer', repayMethod === 'spitzer');
    setPressed('repayEqualPrincipal', repayMethod === 'equalPrincipal');
    setPressed('txReal', taxMode === 'real');
    setPressed('txForex', taxMode === 'forex');
    setPressed('optRoi', optimizeMode === 'roi');
    setPressed('optOutperf', optimizeMode === 'outperform');
    setActivePressed(['scenBear', 'scenBase', 'scenBull']);
}

function setMode(m, opts = {}) {
    setState('mode', m);
    $('equityBox')?.classList.toggle('show', m === 'currency');
    syncAccessibilityState();
    if (!opts.skipSim) runSim();
}
function tgl(k, h, opts = {}) {
    cfg[k].is = h;
    setState('hist' + k, h);
    $pill(cfg[k].p, h);
    $(cfg[k].b)?.classList.toggle('show', !h);
    if (k === 'Inf') updMeter();
    syncAccessibilityState();
    if (!opts.skipSim) runSim();
}
function setGlobalMode(isHist, opts = {}) {
    setState('globalHistMode', isHist);
    $pill('pGlobal', isHist);
    $('scenBox')?.classList.toggle('show', !isHist);
    for (let k in cfg) { tgl(k, isHist, opts); }
    syncAccessibilityState();
}
function applyScenario(type, opts = {}) {
    const s = SCENARIOS[type];
    ['SP','App','Int','Inf','Yld'].forEach(k => $('s' + k).value = s[k.toLowerCase()]);
    ['bear','base','bull'].forEach(t => $('scen' + t.charAt(0).toUpperCase() + t.slice(1))?.classList.toggle('active', type === t));
    updatePrimeFromBoi(); updateRateLabels(); applyLtvCaps(); updMeter();
    syncAccessibilityState();
    if (!opts.skipSim) runSim();
}

function applyTamheel(type) {
    const p = TAMHEEL_PROFILES[type], map = {Prime: ['p','tP'], Kalats: ['k','tK'], Katz: ['z','tZ'], Malatz: ['m','tM'], Matz: ['mt','tMt']};
    Object.entries(map).forEach(([track, [pctKey, termKey]]) => { $('pct' + track).value = p[pctKey] || 0; $('term' + track).value = p[termKey]; $('term' + track + 'Val').textContent = p[termKey] + 'y'; });
    if (!advancedTermMode) toggleAdvancedTerms();
    checkMix();
}

function applyLtvCaps() {
    const downSlider = $('rDown');
    if (!downSlider) return;
    const finalMinDown = LTV_MIN[buyerType] || 25;
    downSlider.min = finalMinDown;
    if (parseInt(downSlider.value, 10) < finalMinDown) downSlider.value = finalMinDown;
}

function updatePrimeFromBoi() {
    const base = parseFloat($('sInt')?.value);
    const prime = $('ratePrime');
    if (prime && Number.isFinite(base)) prime.value = Math.max(0, base + 1.5).toFixed(2);
}

function tglHor(isAuto) {
    setState('horMode', isAuto ? 'auto' : 'custom');
    $pill('pHor', isAuto);
    $('bHor')?.classList.toggle('show', !isAuto);
    if (isAuto) { setState('lockHor', true); }
    syncAccessibilityState();
    runSim();
}

function setTaxMode(m) {
    setState('taxMode', m);
    $('txReal').classList.toggle('active', m === 'real');
    $('txForex').classList.toggle('active', m === 'forex');
    $('vTaxMode')?.innerText && ($('vTaxMode').innerText = m === 'real' ? 'Real' : 'Nominal');
    syncAccessibilityState();
    runSim();
}
function updateLockUI() {
    const locks = {Down: lockDown, Term: lockTerm, Hor: lockHor};
    Object.entries(locks).forEach(([k, v]) => { const el = $('lock' + k + 'Btn'); if (el) { el.classList.toggle('locked', v); el.innerText = v ? t('locked') : t('free'); } });
    const summaryEl = $('optModeLabel');
    if (summaryEl) summaryEl.innerText = Object.entries(locks).filter(([,v]) => v).map(([k]) => k === 'Hor' ? 'Horizon' : k).join(' & ') || t('free');
    syncAccessibilityState();
}
function toggleLock(target) {
    const map = { down: ['lockDown', lockDown], term: ['lockTerm', lockTerm], hor: ['lockHor', lockHor] };
    const [key, val] = map[target] || [];
    if (!key) return;
    if (target === 'hor' && horMode === 'auto' && lockHor) { setState('horMode', 'custom'); $pill('pHor', false); $('bHor').classList.add('show'); }
    setState(key, !val);
    updateLockUI();
    runSim();
}

function setBuyerType(type) {
    setState('buyerType', type);
    applyLtvCaps();
    runSim();
}

function showTermVal(elId, v) {
    const el = $(elId);
    if (el) el.innerHTML = formatYearsHtml(v, false);
}

function syncTrackTermsToMain() {
    const dur = $('rDur').value;
    TRACKS.forEach(t => { $('term' + t).value = dur; showTermVal('term' + t + 'Val', dur); });
}

function toggleAdvancedTerms() {
    setState('advancedTermMode', !advancedTermMode);
    $('advancedTermBox')?.classList.toggle('hidden', !advancedTermMode);
    $('basicTermBox')?.classList.toggle('hidden', advancedTermMode);
    $('btnAdvancedTerm')?.classList.toggle('active', advancedTermMode);
    syncAccessibilityState();
    syncTrackTermsToMain();
    runSim();
}
function updMeter() {
    const v = parseFloat($('sInf').value), s = $('infMeter').children;
    [v < 2, v >= 2 && v < 4, v >= 4].forEach((active, i) => s[i].style.opacity = active ? 1 : 0.2);
}

function fmt(v) { return Math.abs(v) >= 1000000 ? (v / 1000000).toFixed(2) + 'M' : Math.abs(v) >= 1000 ? (v / 1000).toFixed(0) + 'k' : v.toFixed(0); }
function fmtNum(v) { return v.toLocaleString('en-US', { maximumFractionDigits: 0 }); }
function fmtVal(v) { return mode === 'percent' ? v.toFixed(1) + '%' : fmt(v) + ' ₪'; }

function formatCashflowYears(firstPosMonth) {
    if (firstPosMonth === null || firstPosMonth === undefined) return t('never');
    return formatYearsText((firstPosMonth / 12).toFixed(1));
}

function updateDecisionSummary(res, diff, params) {
    const absDiff = Math.abs(diff);
    const winnerIsRE = diff >= 0;
    const loserName = winnerIsRE ? t('sp500') : t('realEstate');
    const winnerName = winnerIsRE ? t('realEstate') : t('sp500');
    const cagrDelta = Math.abs(res.cagrRE - res.cagrSP);
    const horizonYears = params?.simHorizon || 0;
    const cashflowText = formatCashflowYears(res.sustainablePosMonth);

    const winnerEl = $('decisionWinner');
    const reasonEl = $('decisionReason');
    const deltaEl = $('decisionDelta');
    const cagrEl = $('decisionCagrDelta');
    const horizonEl = $('decisionHorizon');
    const cashflowEl = $('decisionCashflow');

    if (winnerEl) winnerEl.textContent = `${winnerName} ${t('decisionLeads')}`;
    if (reasonEl) {
        reasonEl.textContent = interpolate('decisionSentence', {
            winner: winnerName,
            loser: loserName,
            delta: `${fmt(absDiff)} ₪`,
            years: formatYearsText(horizonYears, false),
            cagr: cagrDelta.toFixed(2)
        });
    }
    if (deltaEl) deltaEl.innerHTML = $ltr(`${fmt(absDiff)} ₪`);
    if (cagrEl) cagrEl.innerHTML = $ltr(`${cagrDelta.toFixed(2)} pp`);
    if (horizonEl) horizonEl.innerHTML = formatYearsHtml(horizonYears);
    if (cashflowEl) cashflowEl.textContent = cashflowText;
}

function updateSliderLabels() {
    Object.entries({Trade: 1, Mer: 2, Discount: 0, BuyCost: 1, Maint: 0, SellCost: 1}).forEach(([k, dec]) => $('v' + k).innerText = parseFloat($('r' + k).value).toFixed(dec) + '%');
}

function updateDealDisplay(eq, downPct, initialLoan) {
    const entryCostsFromEquity = $('cEntryCostsFromEquity')?.checked ?? false;
    const buyCostPct = $pct('rBuyCost') || 0;
    
    let assetPriceStart, effectiveLoan;
    const purchaseTaxEnabled = $('cPurchaseTax')?.checked ?? true;
    
    if (entryCostsFromEquity) {
        const solved = AppLogic.solveAssetFromEquity(eq, downPct, buyCostPct, AppLogic.qualifiesForSingleHomeRates(buyerType), purchaseTaxEnabled);
        assetPriceStart = solved.assetPrice;
        effectiveLoan = solved.loan;
    } else {
        assetPriceStart = eq / downPct;
        effectiveLoan = initialLoan;
    }
    
    const lev = assetPriceStart / eq;
    $('valAsset').dataset.initial = assetPriceStart; // Store for later
    $('valAsset').innerText = fmt(assetPriceStart) + ' ₪';
    $('valLev').innerText = 'x' + lev.toFixed(1);
    $('barLev').style.width = Math.min(((lev - 1) / 4) * 100, 100) + '%';
    $('valMortgage').innerText = fmt(effectiveLoan) + ' ₪';

    const purchaseTax = purchaseTaxEnabled ? AppLogic.calcPurchaseTax(assetPriceStart, AppLogic.qualifiesForSingleHomeRates(buyerType)) : 0;
    const entryCosts = purchaseTax + (assetPriceStart * buyCostPct);
    $('valPurchaseTax')?.innerText && ($('valPurchaseTax').innerText = fmt(purchaseTax) + ' ₪');
    $('valEntryCosts')?.innerText && ($('valEntryCosts').innerText = fmt(entryCosts) + ' ₪');
    
    // Show equity split: down payment vs entry costs
    const equitySplit = $('equitySplit');
    if (equitySplit) {
        const downPayment = entryCostsFromEquity ? (eq - entryCosts) : eq;
        equitySplit.innerHTML = `↳ ${fmt(downPayment)} ₪ ${t('downPayment')} + ${fmt(entryCosts)} ₪ ${t('entryCosts')}`;
    }
    
    TRACKS.forEach(track => { const pct = parseFloat($('pct'+track)?.value) || 0, el = $('disp'+track), amt = effectiveLoan * pct / 100; if (el) el.innerHTML = `${pct}%<br><span class="mix-amount">₪${fmt(amt)}</span>`; });
    return { assetPriceStart, purchaseTax };
}

function updateTrackTermEnabled() {
    TRACKS.forEach(t => { const el = $('term' + t); if (el) el.disabled = ($int('pct' + t) || 0) <= 0; });
}

function syncMixInput(track) {
    const slider = $('slider' + track);
    const othersSum = TRACKS.filter(t => t !== track).reduce((sum, t) => sum + $int('pct' + t), 0);
    const maxAllowed = 100 - othersSum, newVal = Math.min(parseInt(slider.value) || 0, maxAllowed);

    if (parseInt(slider.value) > maxAllowed) showMaxTooltip(slider, maxAllowed);
    slider.value = newVal;
    $('pct' + track).value = newVal;
    $('disp' + track).innerText = newVal + '%';
    checkMix();
    window.Prepayments?.renderPrepayments();
}

function showMaxTooltip(el, maxVal) {
    let tip = $('maxTip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'maxTip'; tip.className = 'max-tooltip'; tip.innerHTML = '<span></span><div class="max-tooltip-caret"></div>'; document.body.appendChild(tip); }
    tip.querySelector('span').textContent = t('maxMix');
    const rect = el.getBoundingClientRect();
    Object.assign(tip.style, { left: (rect.left + (maxVal / 100) * rect.width) + 'px', top: (rect.top - 28) + 'px', opacity: '1', display: 'block' });
    clearTimeout(tip._timeout);
    tip._timeout = setTimeout(() => { tip.style.opacity = '0'; setTimeout(() => tip.style.display = 'none', 100); }, 150);
}

function updateVisualBar(p, k, m, z, mt) {
    const bar = $('mixVisualBar');
    if (!bar) return;
    [p, k, m, z, mt].forEach((v, i) => bar.children[i].style.width = v + '%');
}

function checkMix() {
    const vals = TRACKS.map(t => $int('pct' + t));
    const [p, k, z, m, mt] = vals;

    TRACKS.forEach((t, i) => { $('slider' + t).value = vals[i]; $('disp' + t).innerText = vals[i] + '%'; });
    updateVisualBar(p, k, m, z, mt);

    const validation = AppLogic.validateMortgageMix(getMix());
    const sum = validation.allocationTotal, fixedOk = validation.fixedRateMinimumMet;
    const el = $('valMixSum');
    el.innerText = sum + "%";
    el.classList.toggle('hidden', sum === 100);
    el.classList.toggle('mix-sum-invalid', sum !== 100);
    
    $('mixWarn')?.classList.toggle('hidden', validation.valid);
    $('chartsContainer')?.classList.toggle('charts-dim', !validation.valid);
    const chartsWarn = $('chartsWarn'), msg = !validation.allocationValid ? t('mixTotalError') : !fixedOk ? t('mixFixedError') : '';
    if (chartsWarn) { chartsWarn.textContent = msg; chartsWarn.classList.toggle('hidden', !msg); }
    document.body.classList.toggle('invalid-mix', !validation.valid);
    updateTrackTermEnabled();
    runSim();
}

function toggleRateEdit() {
    setState('rateEditMode', !rateEditMode);
    TRACKS.forEach(track => { const lbl = $('lblRate' + track), inp = $('rate' + track); if (lbl) lbl.classList.toggle('hidden', rateEditMode); if (inp) inp.classList.toggle('show', rateEditMode); if (!rateEditMode && lbl && inp) lbl.innerText = parseFloat(inp.value).toFixed(2) + ((track === 'Katz' || track === 'Matz') ? '% ' + t('cpiSuffix') : '%'); });
    syncAccessibilityState();
}

function togglePrepaySection() {
    const container = $('prepayContainer'), arrow = $('prepayArrow');
    const nextOpen = !S.get('prepayExpanded');
    S.set('prepayExpanded', nextOpen);
    if (container) container.classList.toggle('hidden', !nextOpen);
    if (arrow) arrow.textContent = nextOpen ? '−' : '+';
    syncAccessibilityState();
}

function getPrepayments() { return window.Prepayments?.getPrepayments() || []; }

function syncPrime() {
    updatePrimeFromBoi();
    updateRateLabels();
    runSim();
}

function setSurplusMode(m, opts = {}) {
    setState('surplusMode', m);
    ['consume', 'match', 'invest'].forEach(mode => $('surplus' + mode.charAt(0).toUpperCase() + mode.slice(1))?.classList.toggle('active', m === mode));
    const descEl = $('surplusDescText') || $('surplusDesc');
    if (descEl) descEl.innerText = t('surplusDesc' + m.charAt(0).toUpperCase() + m.slice(1));
    syncAccessibilityState();
    if (!opts.skipSim) runSim();
}

function setRepayMethod(m) {
    setState('repayMethod', m);
    $('repaySpitzer')?.classList.toggle('active', m === 'spitzer');
    $('repayEqualPrincipal')?.classList.toggle('active', m === 'equalPrincipal');
    syncAccessibilityState();
    runSim();
}

function setOptimizeMode(m) {
    setState('optimizeMode', m);
    $('optRoi').classList.toggle('active', m === 'roi');
    $('optOutperf').classList.toggle('active', m === 'outperform');
    syncAccessibilityState();
    updateSweetSpots();
}

function updateOptimalRepayMethod(baseParams, currentCagr) {
    const altMethod = repayMethod === 'spitzer' ? 'equalPrincipal' : 'spitzer';
    const altRes = AppLogic.simulate({ ...baseParams, config: { ...baseParams.config, repayMethod: altMethod }, returnSeries: false });
    const starSpitzer = $('starSpitzer'), starEqual = $('starEqual');
    if (!starSpitzer || !starEqual) return;
    const [spitzerCagr, equalCagr] = repayMethod === 'spitzer' ? [currentCagr, altRes.cagrRE] : [altRes.cagrRE, currentCagr];
    starSpitzer.classList.toggle('show', spitzerCagr > equalCagr); starEqual.classList.toggle('show', equalCagr > spitzerCagr);
}

let sweetSpotWorker = null;
try { sweetSpotWorker = new Worker('sweetSpotWorker.js'); sweetSpotWorker.onmessage = (e) => updateSweetSpotMarkers(e.data); } catch (e) { /* fallback to sync */ }

function updateSweetSpots() {
    const eq = parseFloat($('inpEquity').value) || 400000, curDown = $int('rDown') / 100, curDur = $int('rDur');
    const simDur = horMode === 'auto' ? curDur : $int('rHor');
    const assetPrice = eq / curDown;
    const purchaseTax = ($('cPurchaseTax')?.checked ?? true) ? AppLogic.calcPurchaseTax(assetPrice, AppLogic.qualifiesForSingleHomeRates(buyerType)) : 0;

    const params = {
        eq, curDown, curDur, simDur, purchaseTax,
        useTaxSP: $('cTaxSP')?.checked ?? true, useTaxRE: $('cTaxSP')?.checked ?? true,
        useRentTax: $('cRentTax')?.checked ?? false, useMasShevach: $('cMasShevach')?.checked ?? false,
        masShevachType: buyerType === 'investor' ? 'none' : 'single',
        tradeFee: $pct('rTrade'), merFee: $pct('rMer'), buyCostPct: $pct('rBuyCost'), maintPct: $pct('rMaint'), sellCostPct: $pct('rSellCost'),
        overrides: { SP: $pct('sSP'), App: $pct('sApp'), Int: $pct('sInt'), Inf: $pct('sInf'), Yld: $pct('sYld'),
            RateP: $pct('ratePrime'), RateK: $pct('rateKalats'), RateZ: $pct('rateKatz'), RateM: $pct('rateMalatz'), RateMT: $pct('rateMatz') },
        mix: getMix(),
        termMix: { p: $int('termPrime') || curDur, k: $int('termKalats') || curDur, z: $int('termKatz') || curDur, m: $int('termMalatz') || curDur, mt: $int('termMatz') || curDur },
        drift: -0.5, lockDown, lockTerm, lockHor, horMode, cfg, exMode, taxMode,
        calcOverride: window.__calcCagrOverride, surplusMode, purchaseDiscount: $pct('rDiscount'), optimizeMode
    };
    if (sweetSpotWorker) sweetSpotWorker.postMessage(params);
    else updateSweetSpotMarkers(AppLogic.searchSweetSpots(params));
}

function updateSweetSpotMarkers(best) {
    const posCalc = (val, min, max) => { const pos = ((val - min) / (max - min)) * 100; return lang === 'he' ? 100 - pos : pos; };
    const setSpot = (id, pos) => { const el = $(id); if (!el) return; el.style.left = `calc(${pos}% + (8px - (0.16px * ${pos})))`; el.classList.add('visible'); };
    setSpot('spotDown', posCalc(best.d, 25, 100));
    advancedTermMode ? $('spotDur').classList.remove('visible') : setSpot('spotDur', posCalc(best.t, 1, 30));
    if (horMode === 'custom' || lockHor) { setSpot('spotHor', posCalc(best.h, 1, 50)); $('spotHor').title = `Best CAGR at ${best.h} Years`; }
    else $('spotHor').classList.remove('visible');
}

function runSim(opts = {}) {
    if (bootstrapping) return;
    const skipCharts = !!opts.skipCharts;

    const eq = parseFloat($('inpEquity').value) || 400000, downPct = parseInt($('rDown').value) / 100;
    const mainTermSlider = $('rDur');
    let mortDur = parseInt(mainTermSlider.value), simDur = horMode === 'auto' ? mortDur : parseInt($('rHor').value);

    $('dDown').innerText = (downPct * 100).toFixed(0) + '%';
    $('dDur').innerHTML = formatYearsHtml(mortDur, false);
    $('dHor').innerHTML = horMode === 'auto' ? `${t('auto')} (${formatYearsHtml(mortDur)})` : formatYearsHtml(simDur, false);

    updateSliderLabels();

    const initialAsset = eq / downPct, initialLoan = initialAsset - eq;
    const { assetPriceStart, purchaseTax } = updateDealDisplay(eq, downPct, initialLoan);

    for (let k in cfg) { const el = $(cfg[k].v); if (el) el.innerText = cfg[k].is ? 'Hist' : $(cfg[k].s).value + '%'; }

    const clampTerm = v => Math.max(TERM_MIN, Math.min(TERM_MAX, v));
    let [termP, termK, termZ, termM, termMT] = TRACKS.map(t => clampTerm(parseInt($('term' + t).value) || mortDur));

    if (!advancedTermMode) {
        termP = termK = termZ = termM = termMT = clampTerm(mortDur);
        TRACKS.forEach(t => { $('term' + t).value = termP; showTermVal('term' + t + 'Val', termP); });
    }

    const termMap = {Prime: termP, Kalats: termK, Katz: termZ, Malatz: termM, Matz: termMT};
    const activeTerms = Object.entries(termMap).filter(([t]) => $pct('pct' + t) > 0).map(([,v]) => v);
    if (activeTerms.length === 0) activeTerms.push(mortDur);

    const maxTrackYears = Math.max(...activeTerms);
    if (advancedTermMode) { mortDur = maxTrackYears; mainTermSlider.value = mortDur; $('dDur').innerHTML = formatYearsHtml(mortDur, false); }

    const effectiveMax = Math.max(maxTrackYears, mortDur);
    if (horMode === 'auto') { $('rHor').value = effectiveMax; $('dHor').innerHTML = `${t('auto')} (${formatYearsHtml(effectiveMax)})`; simDur = effectiveMax; }

    const mixValidation = AppLogic.validateMortgageMix(getMix());
    if (!mixValidation.valid) {
        const reason = mixValidation.allocationValid ? t('mixFixedError') : t('mixTotalError');
        if ($('decisionWinner')) $('decisionWinner').textContent = t('invalidMixTitle');
        if ($('decisionReason')) $('decisionReason').textContent = reason;
        $('chartsContainer')?.classList.add('charts-dim');
        document.body.classList.add('invalid-mix');
        saveState();
        document.body.classList.remove('loading');
        return;
    }
    document.body.classList.remove('invalid-mix');

    if (!opts.skipSweetSpots) updateSweetSpots();

    const params = buildSimParams(eq, downPct, mortDur, simDur, termP, termK, termZ, termM, termMT, purchaseTax, !skipCharts);
    const res = AppLogic.simulate(params);
    updateKPIs(res, assetPriceStart, skipCharts, params);
    saveState();
    document.body.classList.remove('loading');
}

function buildSimParams(eq, downPct, mortDur, simDur, termP, termK, termZ, termM, termMT, purchaseTax, returnSeries) {
    const activeDrift = $('scenBear')?.classList.contains('active') ? SCENARIOS.bear.drift : $('scenBull')?.classList.contains('active') ? SCENARIOS.bull.drift : -0.5;
    const entryCostsFromEquity = $('cEntryCostsFromEquity')?.checked ?? false;
    return {
        equity: eq, downPct, loanTerm: mortDur, simHorizon: simDur,
        termMix: { p: termP, k: termK, z: termZ, m: termM, mt: termMT },
        mix: getMix(), rates: getRates(),
        market: { sp: $pct('sSP'), reApp: $pct('sApp'), cpi: $pct('sInf'), boi: $pct('sInt'), rentYield: $pct('sYld') },
        fees: { buy: $pct('rBuyCost'), sell: $pct('rSellCost'), trade: $pct('rTrade'), mgmt: $pct('rMer'), purchaseTax,
            earlyRepayment: Math.max(0, parseFloat($('inpEarlyRepayFee')?.value) || 0) },
        maintPct: $pct('rMaint'), purchaseDiscount: $pct('rDiscount'),
        entryCostsFromEquity,
        tax: {
            useSP: $('cTaxSP')?.checked ?? true, useRE: $('cTaxSP')?.checked ?? true,
            useRent: $('cRentTax')?.checked ?? false, useMasShevach: $('cMasShevach')?.checked ?? false,
            masShevachType: buyerType === 'investor' ? 'none' : 'single', mode: taxMode
        },
        config: { drift: activeDrift, surplusMode, exMode, history: cfg, repayMethod },
        prepay: getPrepayments(),
        returnSeries
    };
}

function updateKPIs(res, assetPriceStart, skipCharts, params) {
    const { netRE: lRE, netSP: lSP, series } = res;
    
    // Update asset price to show initial → final
    const valAsset = $('valAsset');
    if (valAsset) valAsset.innerText = fmt(assetPriceStart) + ' → ' + fmt(res.finalAssetValue) + ' ₪';
    
    const invested = Math.max(1, res.totalCashInvested || res.initialCashOutlay || 1);
    const afterTaxReturnRE = ((lRE / invested) - 1) * 100;
    const afterTaxReturnSP = ((lSP / invested) - 1) * 100;
    $('kRE').innerText = fmtVal(mode === 'percent' ? afterTaxReturnRE : lRE);
    $('kSP').innerText = fmtVal(mode === 'percent' ? afterTaxReturnSP : lSP);

    const diff = lRE - lSP, winnerIsRE = diff >= 0, base = winnerIsRE ? lSP : lRE;
    $('kDiff').innerText = (base !== 0 ? (Math.abs(diff) / base) * 100 : 0).toFixed(1) + '%';
    $('kDiff').classList.remove('text-success', 'text-primary', 'text-muted-strong');
    $('kDiff').classList.add(winnerIsRE ? 'text-success' : 'text-primary');
    updateDecisionSummary(res, diff, params);

    $('kRECagr').innerText = res.cagrRE.toFixed(2) + '%';
    $('kSPCagr').innerText = res.cagrSP.toFixed(2) + '%';

    updateOptimalRepayMethod(params, res.cagrRE);

    $('kInt').innerText = fmt(res.totalInterestWasted) + ` ₪ (${((res.totalInterestWasted / assetPriceStart) * 100).toFixed(0)}%)`;
    $('kRent').innerText = fmt(res.totalRentCollected) + ' ₪';
    $('kInvested').innerText = fmt(res.totalCashInvested) + ' ₪';
    [['kMasShevach', res.masShevach], ['kCapGains', res.spTax]].forEach(([id, val]) => { const el = $(id); if (el) el.innerText = fmt(val || 0) + ' ₪'; });

    const kEarlyRepay = $('kEarlyRepay');
    if (kEarlyRepay) kEarlyRepay.innerText = fmt(res.earlyRepaymentFee || 0) + ' ₪';

    const posYears = res.sustainablePosMonth === null ? null : (res.sustainablePosMonth / 12);
    $('valPosCF')?.innerText && ($('valPosCF').innerText = formatCashflowYears(res.sustainablePosMonth));

    if (!skipCharts && series) {
        const entryCosts = (params.fees.purchaseTax || 0) + (assetPriceStart * (params.fees.buy || 0));
        const equity = parseFloat($('inpEquity').value) || 400000;
        window.__lastSim = { ...res, finalNetRE: lRE, finalNetSP: lSP, flowNet: series.flowNet[series.flowNet.length - 1], posCFYears: posYears };
        window.Charts.drawCharts(series.labels, series.reDataVal, series.reDataPct, series.spDataVal, series.spDataPct,
            series.flowRent, series.flowInt, series.flowPrinc, series.flowNet, series.surplusVal, series.surplusPct,
            { reTax: res.totalRETax, spTax: res.spTax, netRE: lRE, netSP: lSP, invested: res.totalCashInvested, surplusTax: res.reSideTax, surplusGross: res.reSideStockValue, entryCosts, equity },
            { mode, surplusMode, t, fmt, fmtNum });
    }
}

const STORAGE_KEY = 'mortgageCalcState';

function saveState() {
    if (bootstrapping) return;
    const state = {
        equity: $('inpEquity')?.value, down: $('rDown')?.value, dur: $('rDur')?.value, hor: $('rHor')?.value,
        pctPrime: $('pctPrime')?.value, pctKalats: $('pctKalats')?.value, pctMalatz: $('pctMalatz')?.value, pctKatz: $('pctKatz')?.value, pctMatz: $('pctMatz')?.value,
        ratePrime: $('ratePrime')?.value, rateKalats: $('rateKalats')?.value, rateMalatz: $('rateMalatz')?.value, rateKatz: $('rateKatz')?.value, rateMatz: $('rateMatz')?.value,
        termPrime: $('termPrime')?.value, termKalats: $('termKalats')?.value, termMalatz: $('termMalatz')?.value, termKatz: $('termKatz')?.value, termMatz: $('termMatz')?.value,
        sSP: $('sSP')?.value, sApp: $('sApp')?.value, sInf: $('sInf')?.value, sInt: $('sInt')?.value, sYld: $('sYld')?.value,
        rBuyCost: $('rBuyCost')?.value, rSellCost: $('rSellCost')?.value, rTrade: $('rTrade')?.value, rMer: $('rMer')?.value, rMaint: $('rMaint')?.value, rDiscount: $('rDiscount')?.value,
        earlyRepayFee: $('inpEarlyRepayFee')?.value,
        horMode, surplusMode, repayMethod, taxMode, exMode, lockDown, lockTerm, lockHor, buyerType, mode, advancedTermMode,
        prepayments: getPrepayments(),
        usePurchaseTax: $('cPurchaseTax')?.checked ?? true, useMasShevach: $('cMasShevach')?.checked ?? false,
        useTaxSP: $('cTaxSP')?.checked ?? true, useRentTax: $('cRentTax')?.checked ?? false, entryCostsFromEquity: $('cEntryCostsFromEquity')?.checked ?? true
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch(e) {}
}

function loadState() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (!saved) return false;
        const s = JSON.parse(saved);
        const setVal = (id, val) => { const el = $(id); if (el && val != null) el.value = val; };
        const setChk = (id, val) => { const el = $(id); if (el && val != null) el.checked = val; };
        setVal('inpEquity', s.equity); setVal('rDown', s.down); setVal('rDur', s.dur); setVal('rHor', s.hor);
        setVal('pctPrime', s.pctPrime); setVal('sliderPrime', s.pctPrime);
        setVal('pctKalats', s.pctKalats); setVal('sliderKalats', s.pctKalats);
        setVal('pctMalatz', s.pctMalatz); setVal('sliderMalatz', s.pctMalatz);
        setVal('pctKatz', s.pctKatz); setVal('sliderKatz', s.pctKatz);
        setVal('pctMatz', s.pctMatz); setVal('sliderMatz', s.pctMatz);
        setVal('ratePrime', s.ratePrime); setVal('rateKalats', s.rateKalats); setVal('rateMalatz', s.rateMalatz); setVal('rateKatz', s.rateKatz); setVal('rateMatz', s.rateMatz);
        setVal('termPrime', s.termPrime); setVal('termKalats', s.termKalats); setVal('termMalatz', s.termMalatz); setVal('termKatz', s.termKatz); setVal('termMatz', s.termMatz);
        setVal('sSP', s.sSP); setVal('sApp', s.sApp); setVal('sInf', s.sInf); setVal('sInt', s.sInt); setVal('sYld', s.sYld);
        setVal('rBuyCost', s.rBuyCost); setVal('rSellCost', s.rSellCost); setVal('rTrade', s.rTrade); setVal('rMer', s.rMer); setVal('rMaint', s.rMaint); setVal('rDiscount', s.rDiscount); setVal('inpEarlyRepayFee', s.earlyRepayFee);
        setChk('cPurchaseTax', s.usePurchaseTax); setChk('cMasShevach', s.useMasShevach);
        setChk('cTaxSP', s.useTaxSP); setChk('cRentTax', s.useRentTax); setChk('cEntryCostsFromEquity', s.entryCostsFromEquity);
        if (s.horMode) setState('horMode', s.horMode);
        if (s.surplusMode) setState('surplusMode', s.surplusMode);
        if (s.repayMethod) setState('repayMethod', s.repayMethod);
        if (s.taxMode) setState('taxMode', s.taxMode);
        if (s.exMode) setState('exMode', s.exMode);
        if (s.lockDown != null) setState('lockDown', s.lockDown);
        if (s.lockTerm != null) setState('lockTerm', s.lockTerm);
        if (s.lockHor != null) setState('lockHor', s.lockHor);
        if (s.advancedTermMode != null) setState('advancedTermMode', s.advancedTermMode);
        if (s.buyerType) setState('buyerType', s.buyerType);
        if (s.mode) setState('mode', s.mode);
        if (s.prepayments) window.Prepayments?.setPrepayments(s.prepayments);
        return true;
    } catch(e) { return false; }
}

function bootstrap() {
    S.set('bootstrapping', true);
    bootstrapping = true;
    window.Prepayments?.init(runSim);
    if (localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark');
    syncDocumentLanguage();
    setMobilePanel(localStorage.getItem('mobilePanel') === 'assumptions' ? 'assumptions' : 'results', { preserveScroll: true });
    const hadSaved = loadState();
    applyTranslations();
    updMeter();
    updateLockUI();
    applyLtvCaps();
    if (!hadSaved) updatePrimeFromBoi();
    updateRateLabels();
    setSurplusMode(surplusMode, { skipSim: true });
    setGlobalMode(false, { skipSim: true });
    if (!hadSaved) applyScenario('base', { skipSim: true });
    setMode(hadSaved && mode ? mode : 'currency', { skipSim: true });
    if (horMode === 'custom') { $pill('pHor', false); $('bHor').classList.add('show'); }
    checkMix();
    window.Prepayments?.renderPrepayments();
    $('advancedTermBox')?.classList.toggle('hidden', !advancedTermMode);
    $('basicTermBox')?.classList.toggle('hidden', advancedTermMode);
    if (advancedTermMode) { $('btnAdvancedTerm')?.classList.add('active'); TRACKS.forEach(t => showTermVal('term' + t + 'Val', $('term' + t)?.value)); }
    syncAccessibilityState();
    S.set('bootstrapping', false);
    bootstrapping = false;
    runSim();
}

function updateRateLabels() {
    TRACKS.forEach(track => { const lbl = $('lblRate' + track), inp = $('rate' + track); if (lbl && inp) lbl.innerText = parseFloat(inp.value).toFixed(2) + ((track === 'Katz' || track === 'Matz') ? '% ' + t('cpiSuffix') : '%'); });
}

function setMobilePanel(panel, opts = {}) {
    const selected = panel === 'assumptions' ? 'assumptions' : 'results';
    document.body.dataset.mobilePanel = selected;
    const resultsActive = selected === 'results';
    $('mobileResults')?.classList.toggle('active', resultsActive);
    $('mobileAssumptions')?.classList.toggle('active', !resultsActive);
    $('mobileResults')?.setAttribute('aria-pressed', resultsActive ? 'true' : 'false');
    $('mobileAssumptions')?.setAttribute('aria-pressed', resultsActive ? 'false' : 'true');
    try { localStorage.setItem('mobilePanel', selected); } catch (e) {}
    if (!opts.preserveScroll && window.matchMedia?.('(max-width: 1000px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => window.Charts?.resizeChartsToContainers?.(), 0);
}

function resetAll() { if (confirm(t('resetConfirm'))) { localStorage.removeItem(STORAGE_KEY); location.reload(); } }
function toggleDarkMode() { document.body.classList.toggle('dark'); localStorage.setItem('darkMode', document.body.classList.contains('dark')); syncAccessibilityState(); runSim({ skipSweetSpots: true }); }
function printResults() { window.print(); }

Object.assign(window, {
    setMode, tgl, setGlobalMode, applyScenario, applyTamheel, tglHor, setTaxMode, updMeter, checkMix, syncPrime,
    calcPmt: AppLogic.calcPmt, calcCAGR: AppLogic.calcCAGR, updateSweetSpots, runSim, toggleLock,
    setBuyerType, syncTrackTermsToMain, showTermVal, toggleAdvancedTerms, setSurplusMode, syncMixInput,
    toggleRateEdit, toggleLang, resetAll, toggleDarkMode, printResults, setMobilePanel
});

document.addEventListener('DOMContentLoaded', bootstrap);
