const fs = require('fs');
const path = require('path');
const en = require('../src/i18n/en.js');
const he = require('../src/i18n/he.js');
const Logic = require('../src/logic.js');

const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
const document = new DOMParser().parseFromString(html, 'text/html');

describe('Professional UI contract', () => {
    test('all DOM ids are unique', () => {
        const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('every visible localization and accessibility key exists in both languages', () => {
        const keys = new Set();
        document.querySelectorAll('[data-t], [data-t-title], [data-t-aria], [data-t-placeholder]').forEach(el => {
            ['t', 'tTitle', 'tAria', 'tPlaceholder'].forEach(attr => {
                if (el.dataset[attr]) keys.add(el.dataset[attr]);
            });
        });
        keys.forEach(key => {
            expect(en[key]).toEqual(expect.any(String));
            expect(en[key].trim()).not.toBe('');
            expect(he[key]).toEqual(expect.any(String));
            expect(he[key].trim()).not.toBe('');
        });
    });

    test('mobile navigation switches one canonical assumptions/results DOM', () => {
        expect(document.querySelectorAll('.sidebar')).toHaveLength(1);
        expect(document.querySelectorAll('.main')).toHaveLength(1);
        expect(document.querySelectorAll('.mobile-nav')).toHaveLength(1);
        expect(document.querySelector('#mobileResults [data-t="showResults"]')).not.toBeNull();
        expect(document.querySelector('#mobileAssumptions [data-t="showAssumptions"]')).not.toBeNull();
    });

    test('methodology exposes the modeled tax, rate, and return limitations', () => {
        expect(document.querySelector('.methodology-card')).not.toBeNull();
        ['methodologyTax', 'methodologyRates', 'methodologyCapitalGains', 'methodologyReturns'].forEach(key => {
            expect(document.querySelector(`[data-t="${key}"]`)).not.toBeNull();
            expect(he[key].length).toBeGreaterThan(45);
        });
    });

    test('charts have localized accessible names and utility buttons are not anonymous', () => {
        document.querySelectorAll('canvas').forEach(canvas => {
            expect(canvas.getAttribute('role')).toBe('img');
            expect(canvas.dataset.tAria).toBeTruthy();
        });
        document.querySelectorAll('.util-btn').forEach(button => {
            expect(button.dataset.tAria).toBeTruthy();
            expect(button.dataset.tTitle).toBeTruthy();
        });
    });

    test('obsolete fake credit pricing and the false rent threshold are absent', () => {
        expect(html).not.toMatch(/creditScore|Risk Tier|10%\s*>\s*5\.6k/i);
        const appSource = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
        expect(appSource).not.toMatch(/CREDIT_MATRIX|creditScore|riskTier/);
    });

    test('every built-in mortgage preset satisfies the regulatory mix guardrail', () => {
        const configSource = fs.readFileSync(path.join(__dirname, '../src/config/index.js'), 'utf8');
        const profiles = {};
        const sandboxWindow = { AppConfig: null };
        Function('window', `${configSource}; Object.assign(window, { result: window.AppConfig });`)(sandboxWindow);
        Object.assign(profiles, sandboxWindow.result.TAMHEEL_PROFILES);
        Object.values(profiles).forEach(profile => {
            expect(Logic.validateMortgageMix({ prime: profile.p, kalats: profile.k, katz: profile.z, malatz: profile.m, matz: profile.mt }).valid).toBe(true);
        });
    });

    test('local production assets carry a cache-busting version', () => {
        [...document.querySelectorAll('script[src^="./"], link[href^="./styles.css"]')].forEach(asset => {
            expect(asset.getAttribute('src') || asset.getAttribute('href')).toMatch(/\?v=\d{4}\.\d{2}\.\d{2}(?:-\d+)?$/);
        });
    });
});
