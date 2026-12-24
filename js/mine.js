// What this browser remembers: one unfinished deposit, and the claims the person sent.
const DEP = 'wadeea_item', CLAIMS = 'wadeea_claims', OLD = 'wadeea_claim';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const savedDeposit = () => read(DEP, null);
export const saveDeposit = (v) => write(DEP, v);

export function myClaims() {
  const old = read(OLD, null); // saved by the earlier version of the site
  if (old) { write(CLAIMS, [old, ...read(CLAIMS, [])]); write(OLD, null); }
  return read(CLAIMS, []);
}
export const addClaim = (c) => write(CLAIMS, [c, ...myClaims().filter((x) => x.ref !== c.ref)]);
export const dropClaim = (id) => write(CLAIMS, myClaims().filter((x) => x.claim_id !== id));
