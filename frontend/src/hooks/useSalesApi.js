import { useMemo } from 'react';
import { createSalesApi } from '../services/salesApi.js';
import { useAuth } from './useAuth.js';

// The Sales API for the signed-in user.
export function useSalesApi() {
  const { api } = useAuth();
  return useMemo(() => createSalesApi(api), [api]);
}
