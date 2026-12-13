if (!process.env.PRACTICE_TEST_DATABASE_URL)
  throw new Error(
    "PRACTICE_TEST_DATABASE_URL must point to disposable localhost /tengo_fsrs_test",
  );
await import("./practice.mjs");
