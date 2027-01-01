/**
 * Runs an optimistic UI update immediately, then commits on success or rolls back on error.
 */
export async function runOptimistic<T>({
  apply,
  commit,
  rollback,
  onError,
}: {
  apply: () => void;
  commit: () => Promise<T>;
  rollback: () => void;
  onError?: (err: unknown) => void;
}): Promise<T | undefined> {
  apply();
  try {
    return await commit();
  } catch (err) {
    rollback();
    onError?.(err);
    return undefined;
  }
}
