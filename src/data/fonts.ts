export interface FontOption {
  family: string;
  category: "arabic" | "serif" | "sans" | "display" | "handwriting" | "mono";
  sample: string;
  preloaded?: boolean;
}

export const DEFAULT_STORY_FONTS: FontOption[] = [
  { family: "IBM Plex Sans Arabic", category: "arabic", sample: "كان يا ما كان · Once upon a time", preloaded: true },
  { family: "Amiri", category: "arabic", sample: "رواية فصيحة · Classic Literary", preloaded: true },
  { family: "Cairo", category: "arabic", sample: "كتابة عصرية · Modern Story", preloaded: true },
  { family: "Tajawal", category: "arabic", sample: "نص واضح ومريح · Clean Reading", preloaded: true },
  { family: "Noto Naskh Arabic", category: "arabic", sample: "خط النسخ للقصص · Book Naskh", preloaded: true },
  { family: "Lora", category: "serif", sample: "The quiet library glowed at dusk.", preloaded: true },
  { family: "Merriweather", category: "serif", sample: "Chapter One: Beyond the Ridge", preloaded: true },
  { family: "EB Garamond", category: "serif", sample: "A timeless literary manuscript.", preloaded: true },
  { family: "Playfair Display", category: "display", sample: "The Midnight Chronicle", preloaded: true },
  { family: "Plus Jakarta Sans", category: "sans", sample: "Crisp modern narrative prose.", preloaded: true },
  { family: "Outfit", category: "sans", sample: "Clean titles and chapter heads.", preloaded: true },
  { family: "Caveat", category: "handwriting", sample: "Dear diary, tonight everything changed...", preloaded: true },
  { family: "JetBrains Mono", category: "mono", sample: "Log 04: Signal received at 02:14.", preloaded: true },
];

export const GOOGLE_FONTS_CATALOG: FontOption[] = [
  ...DEFAULT_STORY_FONTS,
  // More Arabic story & editorial fonts
  { family: "Scheherazade New", category: "arabic", sample: "ألف ليلة وليلة · Classic Naskh" },
  { family: "Aref Ruqaa", category: "arabic", sample: "خط الرقعة الفني · Calligraphic" },
  { family: "Reem Kufi", category: "arabic", sample: "عناوين عربية مميزة · Display Kufi" },
  { family: "Lateef", category: "arabic", sample: "قراءة هادئة وسلسة · Soft Arabic" },
  { family: "Almarai", category: "arabic", sample: "أسلوب واضح ومرتب · Crisp Arabic" },
  { family: "El Messiri", category: "arabic", sample: "رواية حديثة أنيقة · Editorial Arabic" },
  { family: "Mada", category: "arabic", sample: "بسيط وعملي للكتابة · Minimal Arabic" },
  { family: "Readex Pro", category: "arabic", sample: "مناسب للقراءة الطويلة · Long Form" },
  { family: "Changa", category: "arabic", sample: "عناوين جريئة · Bold Headline" },
  { family: "Rakkas", category: "arabic", sample: "أغلفة القصص · Cover Title" },
  { family: "Lalezar", category: "arabic", sample: "عنوان رواية ضخم · Heavy Title" },
  { family: "Markazi Text", category: "arabic", sample: "نص أدبي كلاسيكي · Literary Book" },
  { family: "Katibeh", category: "arabic", sample: "مخطوطة قصصية · Storybook Title" },
  { family: "Harmattan", category: "arabic", sample: "نسخ مريح للعين · Warm Reading" },
  // More Serif / Novel fonts
  { family: "Libre Baskerville", category: "serif", sample: "Printed novel typography at its best." },
  { family: "Crimson Pro", category: "serif", sample: "Warm book serif for long chapters." },
  { family: "Cormorant Garamond", category: "serif", sample: "Elegant drama and period fiction." },
  { family: "Source Serif 4", category: "serif", sample: "Balanced literary reading experience." },
  { family: "Spectral", category: "serif", sample: "Designed for digital manuscripts." },
  { family: "Literata", category: "serif", sample: "Created specifically for reading books." },
  { family: "Bitter", category: "serif", sample: "Steady slab-serif story voice." },
  { family: "PT Serif", category: "serif", sample: "Classic editorial storytelling." },
  { family: "Cardo", category: "serif", sample: "Historical & scholarly fiction." },
  { family: "Alegreya", category: "serif", sample: "Dynamic rhythm for epic tales." },
  // More Sans / Clean fonts
  { family: "DM Sans", category: "sans", sample: "Clean contemporary story draft." },
  { family: "Manrope", category: "sans", sample: "Balanced geometric reading." },
  { family: "Nunito", category: "sans", sample: "Friendly, warm narrative voice." },
  { family: "Work Sans", category: "sans", sample: "Readable notes and outlines." },
  { family: "Rubik", category: "sans", sample: "Rounded modern prose & titles." },
  { family: "Quicksand", category: "sans", sample: "Light and airy story chapters." },
  // Display / Cover / Chapter Title fonts
  { family: "Cinzel", category: "display", sample: "THE EMPIRE OF ASH" },
  { family: "Abril Fatface", category: "display", sample: "A Bold Opening" },
  { family: "Fraunces", category: "display", sample: "Folktales & Fables" },
  { family: "Uncial Antiqua", category: "display", sample: "Chronicles of Old" },
  { family: "Special Elite", category: "display", sample: "Case File #409 — Classified." },
  { family: "Bebas Neue", category: "display", sample: "CHAPTER IV: THE RETURN" },
  // Handwriting / Letters / Diary fonts
  { family: "Dancing Script", category: "handwriting", sample: "A handwritten letter tucked in a book." },
  { family: "Shadows Into Light", category: "handwriting", sample: "Notes scribbled in the margin..." },
  { family: "Kalam", category: "handwriting", sample: "Personal journal entry, June 12." },
  { family: "Patrick Hand", category: "handwriting", sample: "Quick scene sketch and ideas." },
  // Monospace / Screenplay
  { family: "Courier Prime", category: "mono", sample: "INT. LIBRARY - NIGHT. Rain taps the glass." },
  { family: "IBM Plex Mono", category: "mono", sample: "TRANSMISSION // 08:42 UTC" },
];

const loadedFonts = new Set<string>(
  DEFAULT_STORY_FONTS.filter((f) => f.preloaded).map((f) => f.family),
);

export function loadGoogleFont(family: string): void {
  const clean = family.trim();
  if (!clean || loadedFonts.has(clean) || typeof document === "undefined") return;
  const slug = encodeURIComponent(clean).replace(/%20/g, "+");
  const id = `uw-gfont-${clean.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  if (document.getElementById(id)) {
    loadedFonts.add(clean);
    return;
  }
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${slug}:ital,wght@0,400;0,600;0,700;1,400&display=swap`;
  document.head.appendChild(link);
  loadedFonts.add(clean);
}

export function loadGoogleFonts(families: string[]): void {
  for (const f of families) loadGoogleFont(f);
}
