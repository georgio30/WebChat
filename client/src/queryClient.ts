import { QueryClient } from "@tanstack/react-query";

// Shared so code outside React (axios interceptors, session timers) can reach the cache
export const queryClient = new QueryClient();
