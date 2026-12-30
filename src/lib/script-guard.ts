/**
 * Erkennt Hiragana, Katakana, CJK und Hangul in Texten für Nicht-CJK-Sprachen.
 * Bereinigt bekannte Lecks und meldet Species-ID plus Feld.
 */

export const CJK_LOCALES = new Set(["ja", "zh", "ko", "zh-hans", "zh-hant", "zh-cn", "zh-tw"]);

const FOREIGN_SCRIPT_RE =
  /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]/;

const FOREIGN_SCRIPT_GLOBAL_RE =
  /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]+/g;

/** Bekannte Katakana-/CJK-Namen, die in lateinische Formen zurückgeführt werden. */
export const KNOWN_SCRIPT_REPLACEMENTS: Record<string, string> = {
  ランジュ: "Lanjut",
  ハマイヌビワ: "Hama-inubiwa",
  コウシュンツゲ: "Koshun-tsuge",
  シグレアデク: "Shigure-adeku",
  ゲンノショウコ: "Gen no shoko",
  ブドウハゼ: "Budo-haze",
  アサムマンゴ: "Asam-Mango",
  イトマユミ: "Itomayumi",
  ミナトムグラ: "Minato-mugura",
  シダーベイチェリー: "Cedar Bay cherry",
  エゾワサビ: "Ezo-Wasabi",
  ツルヤブミョウガ: "Tsuru-yabu-myoga",
  アリサンサルナシ: "Arisan-sarunashi",
  ハナガサノキ: "Hanagasanoki",
  クロバイ: "Kurobai",
  カイナンエビヅル: "Kainan-ebizuru",
  キールンブドウ: "Kirun-budo",
};

export type ScriptLeak = {
  speciesId: string;
  field: string;
  locale: string;
  sample: string;
};

export type ScriptGuardResult = {
  text: string | null;
  leaks: ScriptLeak[];
  changed: boolean;
};

export function isCjkLocale(locale: string | null | undefined): boolean {
  const code = (locale ?? "").trim().toLowerCase();
  if (!code) return false;
  if (CJK_LOCALES.has(code)) return true;
  return CJK_LOCALES.has(code.slice(0, 2));
}

export function containsForeignScript(value: string | null | undefined): boolean {
  return Boolean(value && FOREIGN_SCRIPT_RE.test(value));
}

export function detectScriptLeaks(
  speciesId: string,
  locale: string,
  fields: Record<string, string | null | undefined>,
): ScriptLeak[] {
  if (isCjkLocale(locale)) return [];
  return Object.entries(fields).flatMap(([field, value]) => {
    if (!containsForeignScript(value)) return [];
    return [
      {
        speciesId,
        field,
        locale,
        sample: (value ?? "").replace(/\s+/g, " ").trim().slice(0, 80),
      },
    ];
  });
}

function tidyCleanedText(value: string): string {
  return value
    .replace(/\b(?:auch\s+)?bekannt als\s*,/gi, "")
    .replace(/\bknown as\s*,/gi, "")
    .replace(/\b(?:auch\s+)?bekannt als\s*\./gi, ".")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .trim();
}

export function sanitizeScriptText(
  value: string | null | undefined,
  locale: string,
): ScriptGuardResult {
  if (value == null) return { text: null, leaks: [], changed: false };
  if (isCjkLocale(locale) || !containsForeignScript(value)) {
    return { text: value, leaks: [], changed: false };
  }

  let next = value;
  for (const [leak, replacement] of Object.entries(KNOWN_SCRIPT_REPLACEMENTS)) {
    next = next.split(leak).join(replacement);
  }
  next = tidyCleanedText(next.replace(FOREIGN_SCRIPT_GLOBAL_RE, ""));
  return {
    text: next || null,
    leaks: [],
    changed: next !== value,
  };
}

export function guardScriptText(
  speciesId: string,
  locale: string,
  field: string,
  value: string | null | undefined,
): { text: string | null; leaks: ScriptLeak[] } {
  const leaks = detectScriptLeaks(speciesId, locale, { [field]: value });
  const sanitized = sanitizeScriptText(value, locale);
  return { text: sanitized.text, leaks };
}

export function reportScriptLeaks(
  leaks: ScriptLeak[],
  options: { block?: boolean; label?: string } = {},
): void {
  if (!leaks.length) return;
  const label = options.label ?? "script-leak";
  for (const leak of leaks) {
    console.warn(
      `${label} · ${leak.speciesId} · ${leak.locale} · ${leak.field} · ${leak.sample}`,
    );
  }
  if (options.block) {
    throw new Error(
      `${label}: ${leaks.length} Skript-Leck(s) in Nicht-CJK-Texten.`,
    );
  }
}

export function guardRecordTexts<T extends Record<string, unknown>>(
  speciesId: string,
  locale: string,
  record: T,
  fields: (keyof T)[],
): { record: T; leaks: ScriptLeak[] } {
  const next = { ...record };
  const leaks: ScriptLeak[] = [];
  for (const field of fields) {
    const value = next[field];
    if (typeof value !== "string" && value != null) continue;
    const guarded = guardScriptText(
      speciesId,
      locale,
      String(field),
      typeof value === "string" ? value : null,
    );
    leaks.push(...guarded.leaks);
    next[field] = guarded.text as T[keyof T];
  }
  return { record: next, leaks };
}
