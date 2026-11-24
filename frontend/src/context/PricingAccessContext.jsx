import { createContext, useContext, useMemo } from "react";

// The Cognito teammate supplies these three props after sign-in. No tokens
// are stored here, and an unverified role is never sent to the backend.
const Context = createContext({
  authenticated: false,
  role: null,
  getAccessToken: async () => null
});

export function PricingAccessProvider({
  children,
  isAuthenticated = false,
  role = null,
  getAccessToken
}) {
  const value = useMemo(() => ({
    authenticated: isAuthenticated === true && typeof getAccessToken === "function",
    role,
    getAccessToken: typeof getAccessToken === "function"
      ? getAccessToken : async () => null
  }), [isAuthenticated, role, getAccessToken]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePricingAccess() {
  return useContext(Context);
}
