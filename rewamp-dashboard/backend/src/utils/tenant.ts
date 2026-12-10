/**
 * Multi-tenant isolation helper (Task D-01).
 * Every workspace-scoped query should pass through this helper to guarantee
 * `workspaceId` filtering is never omitted.
 */
export function scopeToWorkspace<T extends Record<string, unknown>>(
  workspaceId: string,
  extraWhere?: T
): T & { workspaceId: string } {
  if (!workspaceId) {
    throw new Error('Tenant isolation error: workspaceId is required');
  }
  return {
    ...(extraWhere || ({} as T)),
    workspaceId,
  };
}
