const UNIT_TO_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 60 * 60,
  d: 60 * 60 * 24,
};

export function durationToSeconds(input: string): number {
  const match = /^(\d+)\s*(s|m|h|d)$/.exec(input.trim());
  if (!match) {
    throw new Error(
      `Invalid duration string: "${input}". Use formats like 15m, 2h, 30d.`,
    );
  }
  const amountStr = match[1];
  const unit = match[2];
  if (!amountStr || !unit) {
    throw new Error(
      `Invalid duration string: "${input}". Use formats like 15m, 2h, 30d.`,
    );
  }
  const secondsPerUnit = UNIT_TO_SECONDS[unit];
  if (secondsPerUnit === undefined) {
    throw new Error(`Invalid duration unit in string: "${input}".`);
  }
  return Number(amountStr) * secondsPerUnit;
}
