/**
 * Pure Excel-style Series Auto-Fill pattern detection and extrapolation engine.
 *
 * Supports:
 * - Linear numeric sequences (integers & decimals preserving decimal places)
 * - Prefixed/suffixed IDs with zero-padding (`loc_01`, `loc_02` -> `loc_03`)
 * - ISO-8601 calendar dates (`YYYY-MM-DD`, daily/weekly/monthly/yearly steps)
 * - Single-seed repeat (default) or `+1` step when `incrementSingle` is true
 */

const NUM_RE = /^[-+]?\d+(?:\.\d+)?$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const AFFIX_NUM_RE = /^(.*?)(\d+)([^\d]*)$/;

function parseIsoDateUtc(s: string): Date | null {
  const m = s.match(ISO_DATE_RE);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

function formatIsoDateUtc(dt: Date): string {
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function decimalPlaces(s: string): number {
  const dot = s.indexOf('.');
  return dot >= 0 ? s.length - dot - 1 : 0;
}

function tryNumericSeries(seeds: readonly string[], count: number): string[] | null {
  if (!seeds.every((s) => NUM_RE.test(s.trim()))) return null;
  const nums = seeds.map((s) => Number(s.trim()));
  const maxDec = Math.max(...seeds.map((s) => decimalPlaces(s.trim())));

  if (nums.length === 1) {
    const start = nums[0];
    return Array.from({ length: count }, (_, i) => {
      const val = start + i + 1;
      return maxDec > 0 ? val.toFixed(maxDec) : String(val);
    });
  }

  const step = nums[1] - nums[0];
  for (let i = 2; i < nums.length; i++) {
    if (Math.abs(nums[i] - nums[i - 1] - step) > 1e-9) return null;
  }
  const last = nums[nums.length - 1];
  return Array.from({ length: count }, (_, i) => {
    const val = last + step * (i + 1);
    return maxDec > 0 ? val.toFixed(maxDec) : String(Math.round(val));
  });
}

function tryIsoDateSeries(seeds: readonly string[], count: number): string[] | null {
  const dates = seeds.map((s) => parseIsoDateUtc(s.trim()));
  if (dates.some((d) => d === null)) return null;
  const valid = dates as Date[];

  if (valid.length === 1) {
    const base = valid[0];
    return Array.from({ length: count }, (_, i) => {
      const next = new Date(base.getTime() + (i + 1) * 86_400_000);
      return formatIsoDateUtc(next);
    });
  }

  // Check uniform day delta
  const dayStep = Math.round((valid[1].getTime() - valid[0].getTime()) / 86_400_000);
  let uniformDays = true;
  for (let i = 2; i < valid.length; i++) {
    if (Math.round((valid[i].getTime() - valid[i - 1].getTime()) / 86_400_000) !== dayStep) {
      uniformDays = false;
      break;
    }
  }
  if (uniformDays) {
    const last = valid[valid.length - 1];
    return Array.from({ length: count }, (_, i) =>
      formatIsoDateUtc(new Date(last.getTime() + dayStep * (i + 1) * 86_400_000)),
    );
  }

  // Check uniform monthly step on same day-of-month
  const sameDom = valid.every((d) => d.getUTCDate() === valid[0].getUTCDate());
  if (sameDom) {
    const monthStep =
      (valid[1].getUTCFullYear() - valid[0].getUTCFullYear()) * 12 +
      (valid[1].getUTCMonth() - valid[0].getUTCMonth());
    let uniformMonths = true;
    for (let i = 2; i < valid.length; i++) {
      const delta =
        (valid[i].getUTCFullYear() - valid[i - 1].getUTCFullYear()) * 12 +
        (valid[i].getUTCMonth() - valid[i - 1].getUTCMonth());
      if (delta !== monthStep) {
        uniformMonths = false;
        break;
      }
    }
    if (uniformMonths) {
      const last = valid[valid.length - 1];
      return Array.from({ length: count }, (_, i) => {
        const dt = new Date(
          Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + monthStep * (i + 1), last.getUTCDate()),
        );
        return formatIsoDateUtc(dt);
      });
    }
  }

  return null;
}

function tryAffixNumberSeries(seeds: readonly string[], count: number): string[] | null {
  const parsed = seeds.map((s) => s.match(AFFIX_NUM_RE));
  if (parsed.some((m) => m === null)) return null;
  const parts = parsed as RegExpMatchArray[];
  const prefix = parts[0][1];
  const suffix = parts[0][3];
  if (!parts.every((p) => p[1] === prefix && p[3] === suffix)) return null;

  const nums = parts.map((p) => Number(p[2]));
  const padWidth = parts.some((p) => p[2].length > 1 && p[2].startsWith('0'))
    ? Math.max(...parts.map((p) => p[2].length))
    : 0;

  let step = 1;
  if (nums.length >= 2) {
    step = nums[1] - nums[0];
    for (let i = 2; i < nums.length; i++) {
      if (nums[i] - nums[i - 1] !== step) return null;
    }
  }

  const last = nums[nums.length - 1];
  return Array.from({ length: count }, (_, i) => {
    const val = Math.max(0, last + step * (i + 1));
    const numStr = padWidth > 0 ? String(val).padStart(padWidth, '0') : String(val);
    return `${prefix}${numStr}${suffix}`;
  });
}

/**
 * Generates `count` extrapolated values following `seeds`.
 * - With 2+ seeds: automatically detects numeric, ISO date, or prefixed-ID series.
 * - With 1 seed: repeats the seed unless `incrementSingle` is true (or `Ctrl` held).
 */
export function extrapolateSeries(
  seeds: readonly string[],
  count: number,
  incrementSingle = false,
): string[] {
  if (count <= 0 || seeds.length === 0) return [];
  if (seeds.length === 1 && !incrementSingle) {
    return Array.from({ length: count }, () => seeds[0]);
  }
  return (
    tryIsoDateSeries(seeds, count) ??
    tryNumericSeries(seeds, count) ??
    tryAffixNumberSeries(seeds, count) ??
    Array.from({ length: count }, (_, i) => seeds[i % seeds.length])
  );
}
