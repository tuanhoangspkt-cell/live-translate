export interface LanguageOption {
  code: string;
  nameVi: string;
  nativeName: string;
  flag: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'vi', nameVi: 'Tiếng Việt', nativeName: 'Tiếng Việt', flag: '🇻🇳' },
  { code: 'en', nameVi: 'Tiếng Anh', nativeName: 'English', flag: '🇺🇸' },
  { code: 'ja', nameVi: 'Tiếng Nhật', nativeName: '日本語', flag: '🇯🇵' },
  { code: 'ko', nameVi: 'Tiếng Hàn', nativeName: '한국어', flag: '🇰🇷' },
  { code: 'zh', nameVi: 'Tiếng Trung', nativeName: '中文', flag: '🇨🇳' },
  { code: 'fr', nameVi: 'Tiếng Pháp', nativeName: 'Français', flag: '🇫🇷' },
  { code: 'de', nameVi: 'Tiếng Đức', nativeName: 'Deutsch', flag: '🇩🇪' },
  { code: 'es', nameVi: 'Tiếng Tây Ban Nha', nativeName: 'Español', flag: '🇪🇸' },
  { code: 'th', nameVi: 'Tiếng Thái', nativeName: 'ไทย', flag: '🇹🇭' },
  { code: 'id', nameVi: 'Tiếng Indonesia', nativeName: 'Bahasa Indonesia', flag: '🇮🇩' },
  { code: 'ru', nameVi: 'Tiếng Nga', nativeName: 'Русский', flag: '🇷🇺' },
  { code: 'pt', nameVi: 'Tiếng Bồ Đào Nha', nativeName: 'Português', flag: '🇧🇷' },
  { code: 'it', nameVi: 'Tiếng Ý', nativeName: 'Italiano', flag: '🇮🇹' },
  { code: 'hi', nameVi: 'Tiếng Hindi', nativeName: 'हिन्दी', flag: '🇮🇳' },
  { code: 'ar', nameVi: 'Tiếng Ả Rập', nativeName: 'العربية', flag: '🇸🇦' },
  { code: 'nl', nameVi: 'Tiếng Hà Lan', nativeName: 'Nederlands', flag: '🇳🇱' },
  { code: 'pl', nameVi: 'Tiếng Ba Lan', nativeName: 'Polski', flag: '🇵🇱' },
  { code: 'tr', nameVi: 'Tiếng Thổ Nhĩ Kỳ', nativeName: 'Türkçe', flag: '🇹🇷' },
  { code: 'uk', nameVi: 'Tiếng Ukraina', nativeName: 'Українська', flag: '🇺🇦' },
  { code: 'ms', nameVi: 'Tiếng Mã Lai', nativeName: 'Bahasa Melayu', flag: '🇲🇾' },
];

export const QUICK_LANGUAGE_CODES = ['vi', 'en', 'ja', 'ko', 'zh', 'fr'];
