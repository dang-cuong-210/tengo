import { useEffect } from "react";
import { useWorkspace } from "../../hooks/useWorkspace";
export function ThemeSync() {
  const { data } = useWorkspace();
  const theme = data?.settings.theme ?? "system";
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  return null;
}
