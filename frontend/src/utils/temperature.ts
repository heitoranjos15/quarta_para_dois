/** Fahrenheit to Celsius, unrounded. */
export const fToC = (f: number): number => ((f - 32) * 5) / 9;

/** Whole degrees Celsius, e.g. "13°C". Never renders "-0". */
export const formatTempC = (f: number): string => `${Math.round(fToC(f)) + 0}°C`;
