/**
 * @jest-environment jsdom
 */

const fs = require('fs');
const path = require('path');
const Logic = require('../src/logic.js');

describe('Prepayments entry-cost balance estimates', () => {
    beforeEach(() => {
        window.Logic = Logic;
        document.body.innerHTML = `
            <input id="inpEquity" value="1000000">
            <input id="rDown" value="50">
            <input id="rBuyCost" value="2">
            <input type="checkbox" id="cEntryCostsFromEquity" checked>
            <input type="checkbox" id="cPurchaseTax" checked>
            <select id="buyerType"><option value="investor" selected>Investor</option></select>
            <input id="pctPrime" value="100">
            <input id="pctKalats" value="0">
            <input id="pctKatz" value="0">
            <input id="pctMalatz" value="0">
            <input id="pctMatz" value="0">
            <input id="ratePrime" value="5">
            <input id="termPrime" value="30">
        `;
        const prepayCode = fs.readFileSync(path.resolve(__dirname, '../src/prepayments/index.js'), 'utf8');
        eval(prepayCode);
    });

    test('uses effective loan after purchase tax and buy costs are deducted from equity', () => {
        const expected = Logic.solveAssetFromEquity(1000000, 0.5, 0.02, false, true).loan;

        expect(window.Prepayments.getTrackInitialBalance('p')).toBeCloseTo(expected, 6);
    });
});
