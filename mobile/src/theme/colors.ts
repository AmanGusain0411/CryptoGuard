// CryptoGuard — Design System Color Tokens
// Existing `Colors` object kept for backward compatibility with all screens.
// `COLORS` is the new canonical object matching the master prompt spec exactly.

// ── Canonical token set (spec-exact) ──────────────────────────────────────────

export const COLORS = {
  background:     '#0d0d0f',
  surface:        '#18181c',
  border:         '#2a2a2e',
  textPrimary:    '#f0f0f0',
  textSecondary:  '#d0d0d0',
  textMuted:      '#888',
  textDim:        '#666',
  textFaint:      '#555',
  encryptPrimary: '#534AB7',
  encryptDark:    '#3C3489',
  encryptLight:   '#AFA9EC',
  encryptBg:      '#12101e',
  encryptBgDeep:  '#1a1230',
  decryptPrimary: '#1D9E75',
  decryptDark:    '#0F6E56',
  decryptLight:   '#5DCAA5',
  decryptBg:      '#041a12',
  decryptBgMid:   '#0d2b1a',
  highText:       '#f09595',
  highBg:         '#3d1515',
  medText:        '#EF9F27',
  medBg:          '#2e2200',
  lowText:        '#97C459',
  lowBg:          '#0d2b1a',
  danger:         '#E24B4A',
  warning:        '#BA7517',
  warningBg:      '#1e1810',
  warningBorder:  '#2e2200',
  success:        '#97C459',
  white:          '#ffffff',
  transparent:    'transparent',
} as const;

// ── Legacy Colors object — keeps all existing screen imports working ───────────

export const Colors = {
  // ── Backgrounds ──────────────────────────────────────────────────────────
  background:   '#0d0d0f',
  surface:      '#18181c',
  surfaceDeep:  '#12101e',

  // ── Borders ───────────────────────────────────────────────────────────────
  border: '#2a2a2e',

  // ── Text ──────────────────────────────────────────────────────────────────
  textPrimary:   '#f0f0f0',
  textSecondary: '#888888',
  textMuted:     '#666666',
  textDim:       '#555555',

  // ── Encrypt Accent (Purple) ───────────────────────────────────────────────
  encryptPrimary: '#534AB7',
  encryptDark:    '#3C3489',
  encryptLight:   '#AFA9EC',
  encryptSurface: '#EEEDFE',

  // ── Decrypt Accent (Teal) ─────────────────────────────────────────────────
  decryptPrimary: '#1D9E75',
  decryptDark:    '#0F6E56',
  decryptLight:   '#5DCAA5',

  // ── Sensitivity: HIGH (Red) ───────────────────────────────────────────────
  sensitivityHighText:   '#f09595',
  sensitivityHighBg:     '#3d1515',
  sensitivityHighDot:    '#E24B4A',
  sensitivityHighCard:   '#1e0d0d',
  sensitivityHighBorder: '#3d1515',

  // ── Sensitivity: MEDIUM (Amber) ───────────────────────────────────────────
  sensitivityMediumText:   '#EF9F27',
  sensitivityMediumBg:     '#2e2200',
  sensitivityMediumDot:    '#EF9F27',
  sensitivityMediumCard:   '#1e1600',
  sensitivityMediumBorder: '#2e2200',

  // ── Sensitivity: LOW (Green) ──────────────────────────────────────────────
  sensitivityLowText:   '#97C459',
  sensitivityLowBg:     '#0d2b1a',
  sensitivityLowDot:    '#97C459',
  sensitivityLowCard:   '#0a1a0e',
  sensitivityLowBorder: '#0d2b1a',

  // ── Utility ───────────────────────────────────────────────────────────────
  white:   '#ffffff',
  success: '#97C459',
  error:   '#E24B4A',
} as const;

// ── Sensitivity level type ────────────────────────────────────────────────────

export type SensitivityLevel = 'HIGH' | 'MEDIUM' | 'LOW';

// ── Sensitivity color helper (used by EncryptScreen, EncryptResultScreen, etc) ─

export function getSensitivityColors(level: SensitivityLevel): {
  text: string;
  bg: string;
  dot: string;
  cardBg: string;
  border: string;
  label: string;
  algorithm: string;
} {
  switch (level) {
    case 'HIGH':
      return {
        text:    Colors.sensitivityHighText,
        bg:      Colors.sensitivityHighBg,
        dot:     Colors.sensitivityHighDot,
        cardBg:  Colors.sensitivityHighCard,
        border:  Colors.sensitivityHighBorder,
        label:   'Maximum Security Mode',
        algorithm: 'AES-256-GCM + RSA-2048',
      };
    case 'MEDIUM':
      return {
        text:    Colors.sensitivityMediumText,
        bg:      Colors.sensitivityMediumBg,
        dot:     Colors.sensitivityMediumDot,
        cardBg:  Colors.sensitivityMediumCard,
        border:  Colors.sensitivityMediumBorder,
        label:   'Standard Security Mode',
        algorithm: 'AES-128-GCM + RSA-2048',
      };
    case 'LOW':
      return {
        text:    Colors.sensitivityLowText,
        bg:      Colors.sensitivityLowBg,
        dot:     Colors.sensitivityLowDot,
        cardBg:  Colors.sensitivityLowCard,
        border:  Colors.sensitivityLowBorder,
        label:   'Basic Security Mode',
        algorithm: 'AES-128-CBC + RSA-2048',
      };
  }
}
