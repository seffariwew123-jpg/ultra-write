// Identity moderation & formatting rules for ULTRAWRITE.
// NOTE: Explicitly allows mild profanity like "fuck" and "shit" per product policy,
// while blocking explicit sexual/NSFW terms in usernames and display names ONLY.

export const DISPLAY_NAME_MAX_LENGTH = 20;
export const USERNAME_MAX_LENGTH = 20;
export const USERNAME_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const BLOCKED_IDENTITY_TERMS = [
  "porn",
  "pornstar",
  "pornhub",
  "nsfw",
  "xxx",
  "xnxx",
  "xvideos",
  "brazzers",
  "hentai",
  "onlyfans",
  "ecchi",
  "erotic",
  "sex",
  "sexy",
  "nude",
  "nudes",
  "naked",
  "boob",
  "boobs",
  "tits",
  "titty",
  "pussy",
  "dick",
  "cock",
  "penis",
  "vagina",
  "blowjob",
  "handjob",
  "anal",
  "rape",
  "cum",
  "slut",
  "whore",
  "سكس",
  "إباحي",
  "اباحي",
  "إباحية",
  "اباحية",
  "شرموط",
  "زنا",
  "نيك",
  "عاري",
  "عريان",
];

function normalizeForScan(raw: string): string {
  // Fold Unicode compatibility forms (e.g. mathematical bold/italic fancy letters)
  const folded = raw.normalize("NFKD").toLowerCase();
  // Map common leetspeak digits/symbols used to bypass filters
  return folded
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/@/g, "a")
    .replace(/\$/g, "s");
}

export function containsBlockedIdentityTerm(raw: string): boolean {
  if (!raw) return false;
  const normalized = normalizeForScan(raw);
  // 1) Compact version stripping punctuation/spaces/separators (catches p.o.r.n, x-x-x, s_e_x)
  const compact = normalized.replace(/[^a-z\u0600-\u06FF]/g, "");
  // 2) Word-token version splitting on separators (catches standalone short words like "cum", "sex", "anal")
  const tokens = normalized.split(/[^a-z\u0600-\u06FF]+/).filter(Boolean);

  for (const term of BLOCKED_IDENTITY_TERMS) {
    if (term.length <= 4) {
      // Exact token match OR full compact substring for unmistakable short explicit tokens
      if (tokens.includes(term)) return true;
      if (
        (term === "porn" ||
          term === "nsfw" ||
          term === "xxx" ||
          term === "sex" ||
          term === "nude" ||
          term === "rape" ||
          term === "dick" ||
          term === "cock" ||
          term === "tits" ||
          term === "boob" ||
          term === "slut" ||
          term === "سكس" ||
          term === "زنا" ||
          term === "نيك") &&
        compact.includes(term)
      ) {
        return true;
      }
    } else {
      if (compact.includes(term)) return true;
    }
  }
  return false;
}

export function getDisplayNameLength(value: string): number {
  return [...value.trim()].length;
}

export function validateUsernameInput(raw: string): string | null {
  const clean = raw.trim().replace(/^@/, "");
  if (!/^[a-zA-Z0-9_.]{3,20}$/.test(clean)) {
    return "Username must be 3-20 characters (letters, numbers, _, .).";
  }
  if (containsBlockedIdentityTerm(clean)) {
    return "This username contains restricted sexual/NSFW terms. Choose another username.";
  }
  return null;
}

export function formatDobInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}/${digits.slice(4)}`;
  return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6)}`;
}

export function parseDobAndComputeAge(
  raw: string,
): { birthDate: string; age: number } | { error: string } {
  const trimmed = raw.trim();
  const match = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(trimmed);
  if (!match) {
    return { error: "Please enter your date of birth in YYYY/MM/DD format." };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const currentYear = new Date().getFullYear();

  if (year < 1900 || year > currentYear) {
    return { error: "Please enter a valid birth year." };
  }
  if (month < 1 || month > 12) {
    return { error: "Month must be between 01 and 12." };
  }
  const testDate = new Date(year, month - 1, day);
  if (
    testDate.getFullYear() !== year ||
    testDate.getMonth() !== month - 1 ||
    testDate.getDate() !== day
  ) {
    return { error: "That calendar date does not exist. Check month and day." };
  }

  const today = new Date();
  let age = today.getFullYear() - year;
  const hasHadBirthdayThisYear =
    today.getMonth() > month - 1 ||
    (today.getMonth() === month - 1 && today.getDate() >= day);
  if (!hasHadBirthdayThisYear) {
    age -= 1;
  }

  if (age < 13 || age > 120) {
    return { error: "You must be between 13 and 120 years old to use this app." };
  }

  return { birthDate: trimmed, age };
}

export function validateDisplayNameInput(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) {
    return "Display name cannot be empty.";
  }
  if (getDisplayNameLength(clean) > DISPLAY_NAME_MAX_LENGTH) {
    return `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`;
  }
  if (containsBlockedIdentityTerm(clean)) {
    return "This display name contains restricted sexual/NSFW terms. Choose another name.";
  }
  return null;
}

export function getUsernameCooldownRemaining(lastChangedAt?: number): {
  locked: boolean;
  remainingMs: number;
  label: string;
} {
  if (!lastChangedAt || lastChangedAt <= 0) {
    return { locked: false, remainingMs: 0, label: "" };
  }
  const elapsed = Date.now() - lastChangedAt;
  const remainingMs = USERNAME_COOLDOWN_MS - elapsed;
  if (remainingMs <= 0) {
    return { locked: false, remainingMs: 0, label: "" };
  }
  const totalHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const label =
    days > 0
      ? hours > 0
        ? `${days}d ${hours}h`
        : `${days}d`
      : `${Math.max(1, hours)}h`;
  return { locked: true, remainingMs, label };
}
