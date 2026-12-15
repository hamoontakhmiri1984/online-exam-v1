import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './apiClient';

// Cache remote server state; keep short-lived data fresh without refetching
// on every component render or navigation.
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: (failureCount, error) => {
          // Client errors (including authorization and validation failures)
          // are not transient. Network and 5xx failures get one retry.
          if (error instanceof ApiError && error.status > 0 && error.status < 500) {
            return false;
          }
          return failureCount < 1;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryClient = createAppQueryClient();
