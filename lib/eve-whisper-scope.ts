// Vinext folds the client-side `typeof window` guard in Transformers.js.
// Only the dedicated worker needs this alias. Its document stays undefined.
if (!('window' in globalThis)) Object.defineProperty(globalThis, 'window', { value: globalThis });

export {};
