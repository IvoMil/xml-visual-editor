/**
 * Pure character-level inline diff helper for Compare Grid cells & HTML diff reports.
 * Uses prefix/suffix trimming + DP LCS bounded to 1,500 chars for instant rendering.
 */

export interface CharDiffSegment {
  text: string;
  changed: boolean;
}

const MAX_LCS_CHARS = 1500;

export function computeInlineCharDiff(
  leftText: string,
  rightText: string,
): { leftSegs: CharDiffSegment[]; rightSegs: CharDiffSegment[] } {
  if (leftText === rightText) {
    return {
      leftSegs: leftText ? [{ text: leftText, changed: false }] : [],
      rightSegs: rightText ? [{ text: rightText, changed: false }] : [],
    };
  }
  if (!leftText || !rightText) {
    return {
      leftSegs: leftText ? [{ text: leftText, changed: true }] : [],
      rightSegs: rightText ? [{ text: rightText, changed: true }] : [],
    };
  }

  let prefixLen = 0;
  const minLen = Math.min(leftText.length, rightText.length);
  while (prefixLen < minLen && leftText.charCodeAt(prefixLen) === rightText.charCodeAt(prefixLen)) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    leftText.charCodeAt(leftText.length - 1 - suffixLen) ===
      rightText.charCodeAt(rightText.length - 1 - suffixLen)
  ) {
    suffixLen++;
  }

  const prefix = leftText.slice(0, prefixLen);
  const suffix = suffixLen > 0 ? leftText.slice(leftText.length - suffixLen) : '';
  const a = leftText.slice(prefixLen, leftText.length - suffixLen);
  const b = rightText.slice(prefixLen, rightText.length - suffixLen);

  const leftSegs: CharDiffSegment[] = [];
  const rightSegs: CharDiffSegment[] = [];
  const push = (arr: CharDiffSegment[], text: string, changed: boolean): void => {
    if (!text) return;
    const prev = arr[arr.length - 1];
    if (prev && prev.changed === changed) prev.text += text;
    else arr.push({ text, changed });
  };

  push(leftSegs, prefix, false);
  push(rightSegs, prefix, false);

  if (a.length === 0 || b.length === 0 || a.length * b.length > MAX_LCS_CHARS * MAX_LCS_CHARS) {
    push(leftSegs, a, true);
    push(rightSegs, b, true);
  } else {
    const m = a.length;
    const n = b.length;
    const dp = new Uint16Array((m + 1) * (n + 1));
    for (let i = m - 1; i >= 0; i--) {
      const rowOff = i * (n + 1);
      const nextOff = (i + 1) * (n + 1);
      for (let j = n - 1; j >= 0; j--) {
        if (a.charCodeAt(i) === b.charCodeAt(j)) {
          dp[rowOff + j] = dp[nextOff + j + 1] + 1;
        } else {
          const down = dp[nextOff + j];
          const right = dp[rowOff + j + 1];
          dp[rowOff + j] = down >= right ? down : right;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a.charCodeAt(i) === b.charCodeAt(j)) {
        push(leftSegs, a[i], false);
        push(rightSegs, b[j], false);
        i++;
        j++;
      } else if (dp[(i + 1) * (n + 1) + j] >= dp[i * (n + 1) + j + 1]) {
        push(leftSegs, a[i], true);
        i++;
      } else {
        push(rightSegs, b[j], true);
        j++;
      }
    }
    while (i < m) {
      push(leftSegs, a[i], true);
      i++;
    }
    while (j < n) {
      push(rightSegs, b[j], true);
      j++;
    }
  }

  push(leftSegs, suffix, false);
  push(rightSegs, suffix, false);
  return { leftSegs, rightSegs };
}
