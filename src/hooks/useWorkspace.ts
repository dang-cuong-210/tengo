import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../app/providers/AuthProvider";
import { workspaceService } from "../services/workspace";
export function useWorkspace() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ["workspace", session?.user.id],
    queryFn: workspaceService.load,
    enabled: !!session,
    staleTime: 30000,
    retry: 1,
  });
}
export function useWorkspaceAction<T>(action: (value: T) => Promise<unknown>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: () => cache.invalidateQueries({ queryKey: ["workspace"] }),
  });
}
