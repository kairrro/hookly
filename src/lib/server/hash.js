import crypto from 'node:crypto';

// A short id for "the same inputs", used to keep and reuse what was made from them.
export const fingerprint = (value) => crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 16);
