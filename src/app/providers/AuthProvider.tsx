import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { authService } from "../../services/auth";
import { configured } from "../../lib/supabase/client";
const Context = createContext<{
  session: Session | null;
  loading: boolean;
  failed: boolean;
}>({ session: null, loading: true, failed: false });
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    session: Session | null;
    loading: boolean;
    failed: boolean;
  }>({ session: null, loading: configured, failed: false });
  const cache = useQueryClient();
  useEffect(() => {
    if (!configured) return;
    let alive = true;
    let observed = false;
    const {
      data: { subscription },
    } = authService.subscribe((event, session) => {
      observed = true;
      if (alive) {
        if (event === "SIGNED_OUT") cache.clear();
        setState({ session, loading: false, failed: false });
        if (event === "PASSWORD_RECOVERY")
          sessionStorage.setItem("tengo-recovery", "1");
      }
    });
    authService
      .session()
      .then(({ data, error }) => {
        if (alive && !observed)
          setState({ session: data.session, loading: false, failed: !!error });
      })
      .catch(() => {
        if (alive && !observed)
          setState({ session: null, loading: false, failed: true });
      });
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, [cache]);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export const useAuth = () => useContext(Context);
