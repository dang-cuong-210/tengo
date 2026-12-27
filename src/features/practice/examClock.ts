export function secondsRemaining(deadline: number | undefined, now: number): number | undefined {
  return deadline === undefined ? undefined : Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function formatRemaining(seconds: number): string {
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

/** Called only by the answer event, including before the next countdown tick. */
export function deadlinePassed(deadline: number | undefined): boolean {
  return deadline !== undefined && Date.now() >= deadline;
}
