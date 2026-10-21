export type Currency = 'USD' | 'COP';

export const COP_PER_USD = 4000;

export function convertAmount(amountInUSD: number, currency: Currency): number {
  if (currency === 'COP') {
    return Math.round(amountInUSD * COP_PER_USD);
  }
  return Number(amountInUSD.toFixed(2));
}

export function convertBackToUSD(amountInCurrency: number, currency: Currency): number {
  if (currency === 'COP') {
    return Number((amountInCurrency / COP_PER_USD).toFixed(2));
  }
  return Number(amountInCurrency.toFixed(2));
}

export function formatCurrency(
  amountInUSD: number,
  currency: Currency,
  options?: { showCode?: boolean; compact?: boolean; hideDecimals?: boolean }
): string {
  const showCode = options?.showCode ?? true;
  const compact = options?.compact ?? false;

  if (currency === 'COP') {
    const copVal = Math.round(amountInUSD * COP_PER_USD);
    const isNegative = copVal < 0;
    const absVal = Math.abs(copVal);

    if (compact) {
      if (absVal >= 1_000_000) {
        return `${isNegative ? '-' : ''}$${(absVal / 1_000_000).toFixed(1)}M${showCode ? ' COP' : ''}`;
      }
      if (absVal >= 1_000) {
        return `${isNegative ? '-' : ''}$${(absVal / 1_000).toFixed(0)}k${showCode ? ' COP' : ''}`;
      }
    }

    const formatted = absVal.toLocaleString('es-CO');
    return `${isNegative ? '-' : ''}$${formatted}${showCode ? ' COP' : ''}`;
  }

  // USD formatting
  const isNegative = amountInUSD < 0;
  const absVal = Math.abs(amountInUSD);

  if (compact && absVal >= 10_000) {
    return `${isNegative ? '-' : ''}$${(absVal / 1000).toFixed(1)}k`;
  }

  const fractionDigits = options?.hideDecimals || absVal >= 1000 ? 0 : 2;
  const formatted = absVal.toLocaleString('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits
  });

  return `${isNegative ? '-' : ''}$${formatted}${showCode ? ' USD' : ''}`;
}

export function formatStake(amountInUSD: number, currency: Currency): string {
  if (currency === 'COP') {
    const cop = Math.round(amountInUSD * COP_PER_USD);
    return `$${cop.toLocaleString('es-CO')} COP`;
  }
  return `$${amountInUSD.toFixed(2)}`;
}
