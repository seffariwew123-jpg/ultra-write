# ULTRAWRITE Security Specification

## Data Invariants
1. A `PdfDocument` (`/pdfs/{pdfId}`) can only be created, updated, trashed, restored, or permanently deleted by its authenticated owner (`ownerId == request.auth.uid`).
2. A `PdfDocument` can be read (`get`/`list`) ONLY if:
   - The requester is the owner (`ownerId == request.auth.uid`), OR
   - The document is NOT trashed (`isTrashed == false`) AND `visibility == 'public'`, OR
   - The document is NOT trashed (`isTrashed == false`) AND `visibility == 'selected'` AND `request.auth.uid in allowedUids`.
3. Trashed documents (`isTrashed == true`) are strictly owner-only — never visible in public or selected library queries.
4. A `PdfTab` (`/pdfs/{pdfId}/tabs/{tabId}`) inherits access directly from its parent `/pdfs/{pdfId}` document via the Master Gate (`get()`), and only the parent owner can create, update, or delete tabs.
5. `ownerId`, `id`, `pdfId`, and `createdAt` are immutable on update.
6. All `allowedUids`, `allowedUsernames`, and `customFonts` arrays are strictly bounded (`<= 30` / `<= 25`).
7. Private account settings (`/users/{uid}/private/account`) are strictly owner-only.
8. A `PdfAsset` (`/pdfs/{pdfId}/assets/{assetId}`) inherits read access directly from its parent `/pdfs/{pdfId}` document via the Master Gate (`get()`), only accepts image data URLs (`image/webp`, `image/jpeg`, `image/png`) capped at `850000` characters, and can only be created, updated, or deleted by the parent owner.

## Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on PDF Create**: Creating `/pdfs/p1` with `ownerId: "victimUid"` when signed in as `"attackerUid"`.
2. **Reading Private PDF**: User B calling `get` or `list` on User A's PDF with `visibility: "private"`.
3. **Reading Unshared Selected PDF**: User C (not in `allowedUids`) reading User A's PDF with `visibility: "selected"`.
4. **Reading Trashed Public PDF**: User B reading User A's PDF with `visibility: "public"` and `isTrashed: true`.
5. **Shadow Field Injection on PDF**: Creating `/pdfs/p2` with an undeclared field `isAdmin: true`.
6. **Modifying Someone Else's PDF**: User B updating `title` or `visibility` on User A's PDF.
7. **Mutating Immutable Owner**: Owner updating `ownerId` on their own PDF.
8. **Tab Poisoning / Orphaned Tab**: Creating `/pdfs/p1/tabs/t1` when `pdfId` doesn't match path or parent belongs to another user.
9. **Oversized Content Overflow**: Writing a `contentHtml` string exceeding `600000` characters on a tab.
10. **Unbounded Array Attack**: Setting `allowedUids` with 35 entries (`> 30`).
11. **PII Leak on Account Private**: User B calling `get` on `/users/userA/private/account`.
12. **Client Timestamp Forgery**: Creating a PDF with `createdAt` set to a forged past timestamp instead of `request.time`.
13. **Asset Data URL Injection / Foreign Write**: Writing a non-image `dataUrl` or creating `/pdfs/p1/assets/a1` on another user's PDF.
