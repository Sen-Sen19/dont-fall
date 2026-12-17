// Usage:  node tools/gift-hash.mjs "my secret code"
// Prints the scrambled code to paste into GIFT_CODES in js/config.js:  { 'THE_HASH': 'royal' }
import { giftHash } from '../js/wallet.js';
const code = process.argv[2];
if (!code) { console.log('Give a secret code:  node tools/gift-hash.mjs "my secret code"'); process.exit(1); }
console.log(giftHash(code.trim()));