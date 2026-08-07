const Logic = require('../src/logic.js');

describe('Mathematical property matrix', () => {
    test.each([
        [80_000, 0, 12], [120_000, 0.025, 36], [250_000, 0.041, 120],
        [500_000, 0.0525, 240], [875_000, 0.0495, 360], [1_300_000, 0.0675, 300],
        [42_500, 0.11, 18], [3_000_000, 0.001, 360]
    ])('PMT fully amortizes principal=%s rate=%s term=%s', (principal, annualRate, months) => {
        const payment = Logic.calcPmt(principal, annualRate, months);
        let balance = principal;
        for (let month = 0; month < months; month++) {
            balance = balance * (1 + annualRate / 12) - payment;
        }
        expect(payment).toBeGreaterThan(0);
        expect(balance).toBeCloseTo(0, 5);
    });

    test.each([
        [-0.35, 12], [-0.10, 60], [0, 24], [0.025, 18], [0.075, 84],
        [0.12, 360], [0.30, 48], [1.0, 12]
    ])('IRR recovers a constructed annual return of %s over %s months', (annualReturn, totalMonths) => {
        const cashFlows = [
            { month: 0, amount: 100_000 },
            { month: Math.floor(totalMonths / 3), amount: 12_345 },
            { month: Math.floor(totalMonths * 0.8), amount: 4_321 }
        ];
        const finalValue = cashFlows.reduce(
            (sum, flow) => sum + flow.amount * Math.pow(1 + annualReturn, (totalMonths - flow.month) / 12),
            0
        );
        expect(Logic.calcIRR(cashFlows, finalValue, totalMonths)).toBeCloseTo(annualReturn * 100, 7);
    });

    test.each([
        [0, 1], [1_500_000, 1_978_745], [1_978_745, 2_100_000], [2_347_040, 4_000_000],
        [6_055_070, 8_000_000], [20_183_565, 25_000_000]
    ])('purchase tax is non-negative and monotonic from %s to %s', (lower, upper) => {
        for (const singleHome of [true, false]) {
            const lowerTax = Logic.calcPurchaseTax(lower, singleHome);
            const upperTax = Logic.calcPurchaseTax(upper, singleHome);
            expect(lowerTax).toBeGreaterThanOrEqual(0);
            expect(upperTax).toBeGreaterThanOrEqual(lowerTax);
            expect(upperTax).toBeLessThanOrEqual(upper);
        }
    });

    test.each([
        ['spitzer', false, 0], ['equalPrincipal', false, 0],
        ['spitzer', true, 0.01], ['equalPrincipal', true, 0.01],
        ['spitzer', true, 0.03], ['equalPrincipal', true, 0.03]
    ])('schedule reconciles every row: %s CPI=%s rate=%s', (method, cpiLinked, cpiRate) => {
        const result = Logic.generateSchedule({
            principal: 640_000,
            annualRate: 0.047,
            termMonths: 180,
            method,
            cpiLinked,
            cpiRate
        });
        let priorBalance = 640_000;
        result.schedule.forEach(row => {
            expect(row.payment).toBeCloseTo(row.interest + row.principal, 2);
            expect(priorBalance + row.cpiAdjustment - row.principal).toBeCloseTo(row.balance, 1);
            expect(row.balance).toBeGreaterThanOrEqual(0);
            priorBalance = row.balance;
        });
        expect(result.schedule).toHaveLength(180);
        expect(priorBalance).toBeCloseTo(0, 2);
    });

    test.each([
        [0.03, 0.06, 0.02, 0.025],
        [0.05, 0.09, 0.04, 0.03],
        [-0.02, -0.10, 0.07, 0],
        [0.10, 0.15, 0.01, 0.05]
    ])('simulation remains finite across RE=%s SP=%s rate=%s rent=%s', (reApp, sp, boi, rentYield) => {
        const result = Logic.simulate({
            equity: 500_000,
            downPct: 0.4,
            loanTerm: 25,
            simHorizon: 20,
            mix: { prime: 30, kalats: 40, katz: 0, malatz: 30, matz: 0 },
            rates: { prime: boi + 0.015, kalats: 0.047, katz: 0.03, malatz: 0.046, matz: 0.032 },
            market: { sp, reApp, cpi: 0.025, boi, rentYield },
            fees: { buy: 0.02, sell: 0.02, trade: 0.001, mgmt: 0.0015, purchaseTax: 0, earlyRepayment: 7_500 },
            maintPct: 0.08,
            entryCostsFromEquity: true,
            tax: { useSP: true, useRE: true, useRent: true, useMasShevach: true, masShevachType: 'single', mode: 'real' },
            config: { drift: 0, surplusMode: 'invest', exMode: 'hedged', history: {}, repayMethod: 'spitzer' },
            returnSeries: true
        });
        ['netRE', 'netSP', 'cagrRE', 'cagrSP', 'totalCashInvested', 'remainingLoan'].forEach(key => {
            expect(Number.isFinite(result[key])).toBe(true);
        });
        expect(result.totalCashInvested).toBeGreaterThanOrEqual(result.initialCashOutlay);
        expect(result.totalRentTax).toBeGreaterThanOrEqual(0);
        expect(result.totalMaintenance).toBeGreaterThanOrEqual(0);
        expect(result.masShevach).toBeGreaterThanOrEqual(0);
        expect(result.spTax).toBeGreaterThanOrEqual(0);
        expect(result.series.labels).toHaveLength(20);
    });
});
