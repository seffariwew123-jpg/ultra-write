/**
 * Client-side assistant endpoint resolver for static hosting (e.g., GitHub Pages).
 * Point VITE_AI_ENDPOINT at an external serverless proxy URL (Cloudflare Worker,
 * Firebase Function, etc.) if you want live AI features without a bundled backend.
 * Never store private API keys in client-side environment variables.
 */
export function getAssistantEndpoint(): string {
  const configured = (import.meta.env.VITE_AI_ENDPOINT || "").trim();
  return configured.replace(/\/+$/, "");
}

export function isAssistantConfigured(): boolean {
  return getAssistantEndpoint().length > 0;
}

export function getAssistantUnavailableMessage(userText = ""): string {
  const isArabic = /[\u0600-\u06FF]/.test(userText);
  if (isArabic) {
    return "هذا الإصدار يعمل بالكامل من جهة العميل (جاهز لـ GitHub Pages) مع الحفظ على Firebase، لذلك لا يوجد خادم خلفي مضمّن لتشغيل المساعد أو الترجمة الآلية. لتشغيلها لاحقاً اربط عنوان خادم خارجي عبر VITE_AI_ENDPOINT.";
  }
  return "This build runs purely client-side (GitHub Pages ready) with Firebase storage, so there is no bundled backend server for live AI or automatic translation. Configure an external proxy URL via VITE_AI_ENDPOINT to enable it.";
}
