"use client";

import { createContext, useContext, ReactNode } from "react";
import {
  hasPermission,
  type UserPermissions,
  type ModulePermissions,
} from "@/shared/application/auth/permission-utils";
import type { ModuleName } from "@/shared/application/auth/modules";
import type { UserAuthorizationResolution } from "@/shared/application/auth/authorization-engine";

export type ClientAuthorizationSummary = Pick<
  UserAuthorizationResolution,
  "packageContext" | "capabilities" | "commercialAvailability"
>;

const PermissionsContext = createContext<UserPermissions | null>(null);
const AuthorizationContext = createContext<ClientAuthorizationSummary | null>(null);

export function PermissionsProvider({
  children,
  permissions,
  authorization = null,
}: {
  children: ReactNode;
  permissions: UserPermissions;
  authorization?: ClientAuthorizationSummary | null;
}) {
  return (
    <PermissionsContext.Provider value={permissions}>
      <AuthorizationContext.Provider value={authorization}>
        {children}
      </AuthorizationContext.Provider>
    </PermissionsContext.Provider>
  );
}

/**
 * Hook to access the current user's effective permissions (from the centralized engine).
 */
export function usePermissions(): UserPermissions {
  const context = useContext(PermissionsContext);
  if (context === null) {
    return {};
  }
  return context;
}

/**
 * Hook to access commercial package context, capabilities, and diagnostic availability
 * resolved on the server by the centralized authorization engine.
 */
export function useAuthorizationContext(): ClientAuthorizationSummary | null {
  return useContext(AuthorizationContext);
}

/**
 * Hook to access module permissions and read-only status in client components.
 */
export function useModulePermissions(
  module: ModuleName | readonly ModuleName[],
): ModulePermissions & { isReadOnly: boolean } {
  const permissions = usePermissions();
  const canRead = hasPermission(permissions, module, "canRead");
  const canCreate = hasPermission(permissions, module, "canCreate");
  const canUpdate = hasPermission(permissions, module, "canUpdate");
  const canDelete = hasPermission(permissions, module, "canDelete");
  const isReadOnly = canRead && !canCreate && !canUpdate && !canDelete;
  return { canRead, canCreate, canUpdate, canDelete, isReadOnly };
}
