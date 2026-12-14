import { useQuery, type QueryClient } from "@tanstack/react-query";
import { summaryFor, type Scope } from "../services/statistics";

export const statisticsKey = ({
  user,
  id,
  zone,
  kind,
  topic,
  level,
}: Scope) => [
  "library",
  user,
  id,
  "statistics",
  zone,
  kind || "",
  topic || "",
  level || "",
];
export function refreshStatistics(
  cache: QueryClient,
  language: { user_id: string; id: string },
) {
  void cache.invalidateQueries({
    queryKey: ["library", language.user_id, language.id, "statistics"],
  });
}
export function useStatistics(scope: Scope) {
  return useQuery({
    queryKey: statisticsKey(scope),
    queryFn: () => summaryFor(scope),
    enabled: !!scope.id,
    staleTime: 60000,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
}
