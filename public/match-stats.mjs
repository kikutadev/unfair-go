const WINS_KEY = 'unfair-go-records';
const LOSSES_KEY = 'unfair-go-losses-v1';
function entries(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(value) ? value.filter(item => item && typeof item === 'object' && !Array.isArray(item)) : [];
    }
    catch {
        return [];
    }
}
/** Retain verified wins from the existing match log. Reference scores do not count. */
export function matchStats() {
    const wins = entries(WINS_KEY).filter(entry => entry.rulesVersion === 'pass-review-v2');
    const losses = entries(LOSSES_KEY).filter(entry => entry.rulesVersion === 'pass-review-v2');
    return { wins: wins.length, losses: losses.length, winningRecords: wins };
}
export function recordVerifiedLoss(size, visits, diff) {
    try {
        const records = entries(LOSSES_KEY);
        const next = { rulesVersion: 'pass-review-v2', date: new Date().toISOString(), size, visits, diff };
        localStorage.setItem(LOSSES_KEY, JSON.stringify([...records, next].slice(-30)));
    }
    catch { /* Storage can be blocked; never interfere with scoring. */ }
}
