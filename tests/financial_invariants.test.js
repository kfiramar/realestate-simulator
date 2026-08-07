const Logic = require('../src/logic.js');

function cashPurchase(overrides = {}) {
    return {
        equity: 1_000_000,
        downPct: 1,
        loanTerm: 20,
        simHorizon: 1,
        mix: { prime: 0, kalats: 100, katz: 0, malatz: 0, matz: 0 },
        rates: { prime: 0, kalats: 0, katz: 0, malatz: 0, matz: 0 },
        market: { sp: 0, reApp: 0, cpi: 0, boi: 0, rentYield: 0.12 },
        fees: { buy: 0, sell: 0, trade: 0, mgmt: 0, purchaseTax: 0 },
        maintPct: 0.10,
        tax: { useSP: false, useRE: false, useRent: true, mode: 'real' },
        config: { drift: 0, surplusMode: 'pocket', exMode: 'hedged', history: {} },
        returnSeries: false,
        ...overrides
    };
}

describe('Financial invariants', () => {
    describe('money-weighted annual return', () => {
        test.each([
            [1_100, 10],
            [1_000, 0],
            [900, -10]
        ])('one annual contribution ending at %s produces %s%%', (finalValue, expected) => {
            expect(Logic.calcIRR([{ month: 0, amount: 1_000 }], finalValue, 12)).toBeCloseTo(expected, 8);
        });

        test('a mid-year contribution receives only six months of growth', () => {
            expect(Logic.calcIRR([
                { month: 0, amount: 1_000 },
                { month: 6, amount: 1_000 }
            ], 2_148.8088481701516, 12)).toBeCloseTo(10, 8);
        });
    });

    describe('purchase-tax eligibility', () => {
        test('a replacement-home buyer uses the single-home brackets, unlike an investor', () => {
            expect(Logic.qualifiesForSingleHomeRates('first')).toBe(true);
            expect(Logic.qualifiesForSingleHomeRates('replacement')).toBe(true);
            expect(Logic.qualifiesForSingleHomeRates('investor')).toBe(false);
        });

        test('official bracket boundaries are progressive rather than cliff rates', () => {
            expect(Logic.calcPurchaseTax(1_978_745, true)).toBe(0);
            expect(Logic.calcPurchaseTax(2_347_040, true)).toBe(12_890);
            expect(Logic.calcPurchaseTax(6_055_070, false)).toBe(484_406);
            expect(Logic.calcPurchaseTax(6_055_071, false)).toBe(484_406);
        });
    });

    describe('mortgage-mix regulatory guardrails', () => {
        test('allocation must total 100% and at least one third must carry a fixed rate', () => {
            expect(Logic.validateMortgageMix({ prime: 33, kalats: 34, katz: 0, malatz: 33, matz: 0 })).toMatchObject({
                allocationTotal: 100,
                fixedRateShare: 34,
                allocationValid: true,
                fixedRateMinimumMet: true,
                valid: true
            });

            expect(Logic.validateMortgageMix({ prime: 34, kalats: 33, katz: 0, malatz: 33, matz: 0 })).toMatchObject({
                allocationValid: true,
                fixedRateMinimumMet: false,
                valid: false
            });

            expect(Logic.validateMortgageMix({ prime: 30, kalats: 40, katz: 0, malatz: 20, matz: 0 })).toMatchObject({
                allocationTotal: 90,
                allocationValid: false,
                valid: false
            });
        });
    });

    describe('Section 122 residential-rent route', () => {
        test('flat 10% route taxes gross rent without an exemption threshold', () => {
            expect(Logic.calcRentalIncomeTax(5_000, 'flat10')).toBe(500);
            expect(Logic.calcRentalIncomeTax(15_000, 'flat10')).toBe(1_500);
            expect(Logic.calcRentalIncomeTax(5_000, 'none')).toBe(0);
        });

        test('simulation reconciles gross rent into tax, maintenance, and net rent', () => {
            const result = Logic.simulate(cashPurchase());

            expect(result.totalRentTax).toBeCloseTo(12_000, 6);
            expect(result.totalMaintenance).toBeCloseTo(12_000, 6);
            expect(result.totalRentCollected).toBeCloseTo(96_000, 6);
            expect(result.totalRentCollected + result.totalRentTax + result.totalMaintenance).toBeCloseTo(120_000, 6);
        });
    });

    describe('entry-cost cash-flow neutrality', () => {
        test('costs paid outside stated equity fund both counterfactuals equally', () => {
            const result = Logic.simulate(cashPurchase({
                market: { sp: 0, reApp: 0, cpi: 0, boi: 0, rentYield: 0 },
                fees: { buy: 0.05, sell: 0, trade: 0, mgmt: 0, purchaseTax: 0 },
                maintPct: 0,
                tax: { useSP: false, useRE: false, useRent: false, mode: 'real' },
                entryCostsFromEquity: false
            }));

            expect(result.initialCashOutlay).toBeCloseTo(1_050_000, 6);
            expect(result.totalCashInvested).toBeCloseTo(1_050_000, 6);
            expect(result.series.reDataVal).toEqual([]);
        });

        test('costs paid from stated equity reduce purchasable property instead of inventing extra cash', () => {
            const result = Logic.simulate(cashPurchase({
                market: { sp: 0, reApp: 0, cpi: 0, boi: 0, rentYield: 0 },
                fees: { buy: 0.05, sell: 0, trade: 0, mgmt: 0, purchaseTax: 0 },
                maintPct: 0,
                tax: { useSP: false, useRE: false, useRent: false, mode: 'real' },
                entryCostsFromEquity: true
            }));

            expect(result.initialCashOutlay).toBe(1_000_000);
            expect(result.totalCashInvested).toBe(1_000_000);
            expect(result.finalAssetValue).toBeCloseTo(1_000_000 / 1.05, 6);
        });
    });

    describe('investment frictions', () => {
        test('deposit fee reduces the amount invested while preserving contributed tax basis', () => {
            const result = Logic.simulate(cashPurchase({
                market: { sp: 0, reApp: 0, cpi: 0, boi: 0, rentYield: 0 },
                fees: { buy: 0, sell: 0, trade: 0.01, mgmt: 0, purchaseTax: 0 },
                maintPct: 0,
                tax: { useSP: false, useRE: false, useRent: false, mode: 'real' }
            }));

            expect(result.netSP).toBeCloseTo(990_000, 6);
            expect(result.spBasisLinked).toBeCloseTo(1_000_000, 6);
        });

        test('annual management fee compounds multiplicatively with market return', () => {
            const result = Logic.simulate(cashPurchase({
                market: { sp: 0.10, reApp: 0, cpi: 0, boi: 0, rentYield: 0 },
                fees: { buy: 0, sell: 0, trade: 0, mgmt: 0.01, purchaseTax: 0 },
                maintPct: 0,
                tax: { useSP: false, useRE: false, useRent: false, mode: 'real' }
            }));

            expect(result.netSP).toBeCloseTo(1_089_000, 4);
        });
    });

    describe('exit-cost completeness', () => {
        test('an explicitly supplied payoff quote is deducted when debt remains at exit', () => {
            const base = cashPurchase({
                equity: 500_000,
                downPct: 0.5,
                market: { sp: 0, reApp: 0, cpi: 0, boi: 0, rentYield: 0 },
                fees: { buy: 0, sell: 0, trade: 0, mgmt: 0, purchaseTax: 0, earlyRepayment: 0 },
                maintPct: 0,
                tax: { useSP: false, useRE: false, useRent: false, useMasShevach: false, mode: 'real' }
            });
            const withoutQuote = Logic.simulate(base);
            const withQuote = Logic.simulate({ ...base, fees: { ...base.fees, earlyRepayment: 10_000 } });

            expect(withQuote.remainingLoan).toBeGreaterThan(0);
            expect(withQuote.earlyRepaymentFee).toBe(10_000);
            expect(withoutQuote.netRE - withQuote.netRE).toBeCloseTo(10_000, 6);
        });

        test('a payoff quote is ignored after every mortgage track has matured', () => {
            const result = Logic.simulate(cashPurchase({
                equity: 500_000,
                downPct: 0.5,
                loanTerm: 1,
                simHorizon: 2,
                market: { sp: 0, reApp: 0, cpi: 0, boi: 0, rentYield: 0 },
                fees: { buy: 0, sell: 0, trade: 0, mgmt: 0, purchaseTax: 0, earlyRepayment: 10_000 },
                maintPct: 0,
                tax: { useSP: false, useRE: false, useRent: false, useMasShevach: false, mode: 'real' }
            }));

            expect(result.remainingLoan).toBeCloseTo(0, 6);
            expect(result.earlyRepaymentFee).toBe(0);
        });
    });

    describe('CPI-linked amortization accounting', () => {
        test('zero-interest payments track the index while real principal amortizes exactly', () => {
            const result = Logic.generateSchedule({
                principal: 120_000,
                annualRate: 0,
                termMonths: 12,
                method: 'spitzer',
                cpiLinked: true,
                cpiRate: 0.12
            });

            expect(result.schedule[0].payment).toBeCloseTo(10_094.89, 2);
            expect(result.schedule[11].payment).toBeCloseTo(11_200, 2);
            expect(result.totalPayments).toBeCloseTo(127_664.98, 2);
            expect(result.totalInterest).toBe(0);
            expect(result.schedule[11].balance).toBe(0);
        });

        test('each row reconciles indexed opening balance, CPI adjustment, principal, and closing balance', () => {
            const result = Logic.generateSchedule({
                principal: 300_000,
                annualRate: 0.035,
                termMonths: 60,
                method: 'spitzer',
                cpiLinked: true,
                cpiRate: 0.025
            });

            let priorBalance = 300_000;
            result.schedule.forEach(row => {
                expect(priorBalance + row.cpiAdjustment - row.principal).toBeCloseTo(row.balance, 1);
                priorBalance = row.balance;
            });
            expect(priorBalance).toBeCloseTo(0, 2);
        });
    });
});
