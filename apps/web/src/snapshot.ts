/** Detach Vue proxies and retain the existing JSON persistence representation. */
export const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
