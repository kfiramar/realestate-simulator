// Configuration constants
(function() {
    const SCENARIOS = {
        bear: { sp: 7.0, app: 3.0, int: 5.0, inf: 3.5, yld: 2.5, drift: 1.0 },
        base: { sp: 9.5, app: 5.0, int: 4.25, inf: 2.5, yld: 2.8, drift: 0.5 },
        bull: { sp: 10.0, app: 7.0, int: 3.0, inf: 2.0, yld: 3.0, drift: -0.5 }
    };

    const TAMHEEL_PROFILES = {
        defaultEven: { p: 30, k: 40, z: 0, m: 30, mt: 0, tP: 30, tK: 20, tZ: 20, tM: 30, tMt: 15 },
        shield: { p: 25, k: 50, z: 0, m: 25, mt: 0, tP: 30, tK: 25, tZ: 25, tM: 30, tMt: 20 },
        investor: { p: 33, k: 34, z: 0, m: 0, mt: 33, tP: 30, tK: 20, tZ: 20, tM: 30, tMt: 20 },
        arbitrage: { p: 36, k: 34, z: 0, m: 30, mt: 0, tP: 30, tK: 12, tZ: 12, tM: 30, tMt: 10 }
    };

    const TERM_MIN = 1, TERM_MAX = 30;
    const LTV_MIN = { first: 25, replacement: 30, investor: 50 };

    window.AppConfig = { SCENARIOS, TAMHEEL_PROFILES, TERM_MIN, TERM_MAX, LTV_MIN };
})();
