// Portable export/validation limits. The first transactional restore is smaller
// to keep a single bounded database transaction on the existing service tier.
export const historyRecordLimit = 20000;
export const historyByteLimit = 20 * 1024 * 1024;
export const restoreRecordLimit = 1000;
export const restoreRequestByteLimit = 2 * 1024 * 1024;
