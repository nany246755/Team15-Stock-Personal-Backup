import { createContext, useContext, useMemo } from "react";

// The signed-in layout supplies the role and a function to get a fresh token.
// The pricing context does not store tokens.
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
