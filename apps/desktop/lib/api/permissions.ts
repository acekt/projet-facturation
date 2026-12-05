import { NextResponse } from 'next/server';
import { ownershipScope, isDocumentOwner } from '@/lib/permissions';

/**
 * Checks if the current user owns the document or is an admin.
 * If the user does not have permission, returns a 403 Forbidden response.
 * Otherwise, returns null, indicating the request can proceed.
 */
export function verifyDocumentOwnership(
  documentOwnerId: string | undefined,
  sessionUserId: string,
  sessionRole: string,
  action: 'access' | 'update' | 'delete' = 'access'
): NextResponse | null {
  // E2 : même règle que lib/permissions.ts — administrateur, ou opérateur auteur ; un rôle vide, inconnu ou hérité
  // est refusé même sur son propre document (auparavant, seul `admin` était distingué).
  const scope = ownershipScope(sessionRole, sessionUserId);
  const allowed = scope.kind === 'all' || (scope.kind === 'own' && isDocumentOwner(documentOwnerId, sessionUserId));
  if (!allowed) {
    return NextResponse.json(
      { error: `Forbidden: You can only ${action} your own documents` },
      { status: 403 }
    );
  }
  return null;
}
