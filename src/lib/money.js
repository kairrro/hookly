// Script calls cost fractions of a cent, so small amounts need more decimals.
export function money(usd) {
	if (usd > 0 && usd < 0.0001) return 'under $0.0001';
	return `$${usd > 0 && usd < 0.01 ? usd.toFixed(4).replace(/0$/, '') : usd.toFixed(2)}`;
}

// $0.05/s, $0.076/s
export const perSecond = (usd) => `$${usd.toFixed(3).replace(/0$/, '')}/s`;
