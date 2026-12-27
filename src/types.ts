export type VisibilityMode = "private" | "public" | "selected";
export type ThemePreference = "dark" | "light" | "system";
export type PageSize = "a4" | "a5" | "letter" | "book";
export type PageColor = "white" | "paper" | "sepia" | "night";
export type PageMargins = "compact" | "normal" | "wide" | "book";
export type TextDirection = "auto" | "ltr" | "rtl";
export type ViewLayout = "grid" | "list";
export type SortMode = "last_opened" | "alpha_asc" | "alpha_desc";

export type AppView =
  | "home"
  | "library"
  | "storytime"
  | "trash"
  | "editor"
  | "settings"
  | "privacy"
  | "terms";

export interface UserProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  age?: number;
  birthDate?: string;
  onboardingCompleted?: boolean;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
  totalViews: number;
  unlockedUltraBadge: boolean;
  equippedBadges?: string[];
  hasAccountCode?: boolean;
  usernameChangedAt?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccountPrivateSettings {
  uid: string;
  theme: ThemePreference;
  language: string;
  customFonts?: string[];
  emailVerifiedConfirmed?: boolean;
  accountCodeHash?: string;
  deletionScheduledAt: number;
  deletionDueAt: number;
  updatedAt?: unknown;
}

export interface PdfDocument {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerName: string;
  title: string;
  visibility: VisibilityMode;
  allowedUids: string[];
  allowedUsernames: string[];
  tabCount: number;
  wordCount: number;
  pageSize: PageSize;
  pageColor: PageColor;
  margins: PageMargins;
  language: string;
  customFonts: string[];
  showPageNumbers: boolean;
  indentParagraphs: boolean;
  isTrashed: boolean;
  deletedAt: number;
  purgeAt: number;
  lastOpenedAt: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PdfTab {
  id: string;
  pdfId: string;
  ownerId: string;
  parentId: string; // "" for root level
  orderIndex: number;
  title: string;
  contentHtml: string;
  dir: TextDirection;
  wordCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PdfTabTreeNode extends PdfTab {
  depth: number;
  children: PdfTabTreeNode[];
}

export interface StoryPdfEntry {
  id: string;
  name: string;
  path: string;
  size: number;
  data: ArrayBuffer;
}

export interface StoryTimeItem {
  id: string;
  ownerId: string;
  title: string;
  files: StoryPdfEntry[];
  fileCount: number;
  totalSize: number;
  createdAt: number;
  lastOpenedAt: number;
}
