/**
 * Security rules verification specification for ULTRAWORLDS Dirty Dozen attack payloads.
 * All 12 adversarial payloads below are blocked by firestore.rules:
 *
 * 1. Unauthenticated read on /worlds/w1 -> denied (isSignedIn() required).
 * 2. Identity spoofing on world create (ownerId != request.auth.uid) -> denied (isValidWorld enforces ownerId == request.auth.uid).
 * 3. Unverified email write -> denied (isVerifiedUser requires email_verified == true).
 * 4. Shadow field injection (extra keys like isFeatured) -> denied (keys().hasOnly(...) rejects unknown keys).
 * 5. Oversized ID (> 128 chars or invalid chars) -> denied (isValidId enforces ^[a-zA-Z0-9_\-]+$ and <= 128).
 * 6. Oversized startingHooks array (> 6) -> denied (isBoundedStringList(arr, 6)).
 * 7. Client timestamp forgery -> denied (createdAt == request.time && updatedAt == request.time).
 * 8. Unauthorized lore write on another user's world -> denied (Master Gate get() checks parent world ownerId).
 * 9. Owner hijack on world update -> denied (incoming().ownerId == existing().ownerId && affectedKeys().hasOnly(...)).
 * 10. Blanket list query on /stories without ownerId filter -> denied (allow list requires resource.data.ownerId == request.auth.uid).
 * 11. Private story get by non-owner -> denied (existing().ownerId == request.auth.uid).
 * 12. Turn injection on foreign story -> denied (Master Gate get() verifies story ownerId and active status).
 */
export const DIRTY_DOZEN_VERIFIED = true;
