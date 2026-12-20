/** Converts Fahrenheit to Celsius, rounded to one decimal. */
export function fahrenheitToCelsius(valueF: number): number {
  return Math.round(((valueF - 32) * 5) / 9 * 10) / 10;
}
