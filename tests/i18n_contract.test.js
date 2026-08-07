const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const dictionaries = {
    en: require('../src/i18n/en.js'),
    he: require('../src/i18n/he.js')
};

function sourceKeys(locale) {
    const source = fs.readFileSync(path.join(ROOT, `src/i18n/${locale}.js`), 'utf8');
    return [...source.matchAll(/^\s{4}([A-Za-z0-9_]+):/gm)].map(match => match[1]);
}

describe('localization contract', () => {
    test.each(['en', 'he'])('%s dictionary has no duplicate keys', locale => {
        const keys = sourceKeys(locale);
        expect(new Set(keys).size).toBe(keys.length);
    });

    test('English and Hebrew dictionaries expose the same interface', () => {
        expect(Object.keys(dictionaries.he).sort()).toEqual(Object.keys(dictionaries.en).sort());
    });

    test('every data-t key in the page exists and has a non-empty translation', () => {
        const html = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');
        const usedKeys = [...html.matchAll(/data-t="([^"]+)"/g)].map(match => match[1]);

        usedKeys.forEach(key => {
            expect(dictionaries.en[key]).toEqual(expect.any(String));
            expect(dictionaries.en[key].trim()).not.toBe('');
            expect(dictionaries.he[key]).toEqual(expect.any(String));
            expect(dictionaries.he[key].trim()).not.toBe('');
        });
    });

    test('critical Hebrew financial labels describe the modeled route precisely', () => {
        expect(dictionaries.he.downPayment).toBe('הון עצמי לרכישה');
        expect(dictionaries.he.rentTax).toContain('10% מהשכירות ברוטו');
        expect(dictionaries.he.entryCostsFromEquity).toContain('מתוך ההון');
    });
});
