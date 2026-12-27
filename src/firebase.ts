import { initializeApp } from "firebase/app";
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  fetchSignInMethodsForEmail,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
} from "firebase/auth";
import { doc, getDocFromServer, getFirestore } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value.trim());
  const buf = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signInWithGoogle() {
  googleProvider.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(auth, googleProvider);
}

export function formatAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const raw = err instanceof Error ? err.message : String(err || "");

  if (code === "auth/popup-closed-by-user" || raw.includes("popup-closed-by-user")) {
    return "Sign-in popup was closed. Please try again.";
  }
  if (code === "auth/cancelled-popup-request" || raw.includes("cancelled-popup-request")) {
    return "Another sign-in popup is already open.";
  }
  if (code === "auth/popup-blocked" || raw.includes("popup-blocked")) {
    return "Your browser blocked the sign-in popup. Please allow popups and try again.";
  }
  if (code === "auth/unauthorized-domain" || raw.includes("unauthorized-domain")) {
    return "This domain is not authorized in Firebase Authentication settings.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found" ||
    raw.includes("invalid-credential") ||
    raw.includes("wrong-password") ||
    raw.includes("user-not-found")
  ) {
    return "Incorrect email or password.";
  }
  if (code === "auth/invalid-email" || raw.includes("invalid-email")) {
    return "Please enter a valid email address.";
  }
  if (code === "auth/email-already-in-use" || raw.includes("email-already-in-use")) {
    return "An account with this email already exists. Switch to Log in instead.";
  }
  if (code === "auth/weak-password" || raw.includes("weak-password")) {
    return "Password must be at least 6 characters.";
  }
  if (code === "auth/operation-not-allowed" || raw.includes("operation-not-allowed")) {
    return "Email/Password sign-in is currently disabled in Firebase Console (Authentication → Sign-in method → Email/Password → Enable). You can enable it there or continue with Google right now.";
  }
  if (code === "auth/too-many-requests" || raw.includes("too-many-requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (code === "auth/network-request-failed" || raw.includes("network-request-failed")) {
    return "Network error. Please check your connection and try again.";
  }
  if (raw.startsWith("{") && raw.includes('"error":')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // fall through
    }
  }
  return raw || "Sign-in failed. Please try again.";
}

export async function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signUpWithEmail(email: string, password: string) {
  return createUserWithEmailAndPassword(auth, email, password);
}

export async function checkEmailHasAccount(email: string): Promise<boolean> {
  try {
    const methods = await fetchSignInMethodsForEmail(auth, email.trim());
    return methods.length > 0;
  } catch {
    return false;
  }
}

export async function attachPasswordToCurrentUser(password: string) {
  const current = auth.currentUser;
  if (!current || !current.email) return;
  const hasPassword = current.providerData.some((p) => p.providerId === "password");
  if (hasPassword) {
    await updatePassword(current, password);
    return;
  }
  try {
    const cred = EmailAuthProvider.credential(current.email, password);
    await linkWithCredential(current, cred);
  } catch {
    // Fallback if credential linking is disabled or already linked
  }
}

export async function sendResetEmail(email: string) {
  const actionUrl = `${window.location.origin}${window.location.pathname}`;
  return sendPasswordResetEmail(auth, email, { url: actionUrl, handleCodeInApp: true });
}

export async function sendFirebaseVerificationEmail() {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const actionUrl = `${window.location.origin}${window.location.pathname}`;
  return sendEmailVerification(user, { url: actionUrl });
}

export async function reloadAndCheckEmailVerified(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  await user.reload();
  return Boolean(auth.currentUser?.emailVerified);
}

export async function completePasswordReset(oobCode: string, newPassword: string) {
  return confirmPasswordReset(auth, oobCode, newPassword);
}

export async function changeCurrentPassword(newPassword: string) {
  if (!auth.currentUser) throw new Error("Not signed in");
  return updatePassword(auth.currentUser, newPassword);
}

export async function signOutUser() {
  return signOut(auth);
}
