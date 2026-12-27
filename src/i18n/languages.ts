export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  dir: "ltr" | "rtl";
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", nativeName: "English", dir: "ltr" },
  { code: "ar", name: "Arabic", nativeName: "العربية", dir: "rtl" },
  { code: "es", name: "Spanish", nativeName: "Español", dir: "ltr" },
  { code: "fr", name: "French", nativeName: "Français", dir: "ltr" },
  { code: "de", name: "German", nativeName: "Deutsch", dir: "ltr" },
  { code: "ja", name: "Japanese", nativeName: "日本語", dir: "ltr" },
  { code: "ko", name: "Korean", nativeName: "한국어", dir: "ltr" },
  { code: "zh", name: "Chinese", nativeName: "中文", dir: "ltr" },
  { code: "tr", name: "Turkish", nativeName: "Türkçe", dir: "ltr" },
  { code: "pt", name: "Portuguese", nativeName: "Português", dir: "ltr" },
  { code: "it", name: "Italian", nativeName: "Italiano", dir: "ltr" },
  { code: "ru", name: "Russian", nativeName: "Русский", dir: "ltr" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", dir: "ltr" },
  { code: "id", name: "Indonesian", nativeName: "Bahasa Indonesia", dir: "ltr" },
  { code: "ur", name: "Urdu", nativeName: "اردو", dir: "rtl" },
  { code: "fa", name: "Persian", nativeName: "فارسی", dir: "rtl" },
  { code: "nl", name: "Dutch", nativeName: "Nederlands", dir: "ltr" },
  { code: "pl", name: "Polish", nativeName: "Polski", dir: "ltr" },
  { code: "sv", name: "Swedish", nativeName: "Svenska", dir: "ltr" },
  { code: "th", name: "Thai", nativeName: "ไทย", dir: "ltr" },
  { code: "vi", name: "Vietnamese", nativeName: "Tiếng Việt", dir: "ltr" },
  { code: "el", name: "Greek", nativeName: "Ελληνικά", dir: "ltr" },
  { code: "cs", name: "Czech", nativeName: "Čeština", dir: "ltr" },
  { code: "ro", name: "Romanian", nativeName: "Română", dir: "ltr" },
  { code: "uk", name: "Ukrainian", nativeName: "Українська", dir: "ltr" },
  { code: "ms", name: "Malay", nativeName: "Bahasa Melayu", dir: "ltr" },
  { code: "tl", name: "Filipino", nativeName: "Filipino", dir: "ltr" },
];

export function getLanguageMeta(code: string): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}

export interface UiStrings {
  home: string;
  pdfLibrary: string;
  myStudio: string;
  storyTime: string;
  newBtn: string;
  trash: string;
  create: string;
  createPdf: string;
  pdfName: string;
  finish: string;
  cancel: string;
  recent: string;
  noRecent: string;
  search: string;
  searchPdfs: string;
  sortLastOpened: string;
  sortAZ: string;
  sortZA: string;
  gridView: string;
  listView: string;
  visPrivate: string;
  visPublic: string;
  visSelected: string;
  all: string;
  download: string;
  open: string;
  restore: string;
  deleteForever: string;
  clearAll: string;
  moveToTrash: string;
  duplicate: string;
  settings: string;
  policies: string;
  privacyPolicy: string;
  termsOfService: string;
  logOut: string;
  signIn: string;
  logIn: string;
  theme: string;
  dark: string;
  light: string;
  system: string;
  language: string;
  deleteAccount: string;
  exportPdf: string;
  currentTab: string;
  allDocuments: string;
  back: string;
  saved: string;
  saving: string;
  words: string;
  tabs: string;
  daysLeft: string;
  emptyTrashTitle: string;
  emptyTrashDesc: string;
  trashNotice: string;
}

const EN_STRINGS: UiStrings = {
  home: "Home",
  pdfLibrary: "PDF Library",
  myStudio: "My Studio",
  storyTime: "Story Time",
  newBtn: "New",
  trash: "Trash",
  create: "Create",
  createPdf: "Create PDF",
  pdfName: "PDF Name",
  finish: "Finish",
  cancel: "Cancel",
  recent: "Recent",
  noRecent: "No recent PDFs yet",
  search: "Search",
  searchPdfs: "Search PDFs...",
  sortLastOpened: "Last Opened",
  sortAZ: "A → Z",
  sortZA: "Z → A",
  gridView: "Grid View",
  listView: "List View",
  visPrivate: "Private",
  visPublic: "Public",
  visSelected: "Selected",
  all: "All",
  download: "Download PDF",
  open: "Open",
  restore: "Restore",
  deleteForever: "Delete Forever",
  clearAll: "Clear All",
  moveToTrash: "Move to Trash",
  duplicate: "Duplicate",
  settings: "Settings",
  policies: "Policies",
  privacyPolicy: "Privacy Policy",
  termsOfService: "Terms of Service",
  logOut: "Log Out",
  signIn: "Sign in",
  logIn: "Log in",
  theme: "Theme",
  dark: "Dark",
  light: "Light",
  system: "System",
  language: "Language",
  deleteAccount: "Delete Account",
  exportPdf: "Export PDF",
  currentTab: "Current Tab",
  allDocuments: "All Documents",
  back: "Back",
  saved: "Saved",
  saving: "Saving...",
  words: "words",
  tabs: "tabs",
  daysLeft: "days left",
  emptyTrashTitle: "Trash is empty",
  emptyTrashDesc: "Deleted PDFs stay here for 30 days before they are permanently removed.",
  trashNotice: "Items in Trash are permanently deleted automatically after 30 days.",
};

const AR_STRINGS: UiStrings = {
  home: "الرئيسية",
  pdfLibrary: "مكتبة PDF",
  myStudio: "الاستوديو",
  storyTime: "Story Time",
  newBtn: "New",
  trash: "سلة المهملات",
  create: "إنشاء",
  createPdf: "إنشاء PDF جديد",
  pdfName: "اسم الملف PDF",
  finish: "Finish",
  cancel: "Cancel",
  recent: "الأخيرة",
  noRecent: "لا توجد ملفات PDF حديثة",
  search: "بحث",
  searchPdfs: "ابحث في ملفات PDF...",
  sortLastOpened: "آخر ما فتحته",
  sortAZ: "A → Z",
  sortZA: "Z → A",
  gridView: "عرض الشبكة",
  listView: "عرض القائمة",
  visPrivate: "Private",
  visPublic: "Public",
  visSelected: "Selected",
  all: "الكل",
  download: "تحميل PDF",
  open: "فتح",
  restore: "استعادة",
  deleteForever: "حذف نهائي",
  clearAll: "مسح الكل",
  moveToTrash: "نقل إلى المهملات",
  duplicate: "نسخ",
  settings: "الإعدادات",
  policies: "السياسات",
  privacyPolicy: "سياسة الخصوصية",
  termsOfService: "شروط الاستخدام",
  logOut: "تسجيل الخروج",
  signIn: "إنشاء حساب",
  logIn: "تسجيل الدخول",
  theme: "المظهر",
  dark: "داكن",
  light: "فاتح",
  system: "النظام",
  language: "اللغة",
  deleteAccount: "حذف الحساب",
  exportPdf: "تصدير PDF",
  currentTab: "التبويب الحالي",
  allDocuments: "كل المستندات مدمجة",
  back: "رجوع",
  saved: "تم الحفظ",
  saving: "جاري الحفظ...",
  words: "كلمة",
  tabs: "تبويبات",
  daysLeft: "يوم متبقي",
  emptyTrashTitle: "سلة المهملات فارغة",
  emptyTrashDesc: "تبقى ملفات PDF المحذوفة هنا لمدة 30 يوماً قبل الحذف النهائي.",
  trashNotice: "يتم حذف الملفات نهائياً تلقائياً بعد مرور 30 يوماً في سلة المهملات.",
};

export function getUiStrings(langCode: string): UiStrings {
  if (langCode === "ar") return AR_STRINGS;
  return EN_STRINGS;
}
