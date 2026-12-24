// ربط الموقع بمشروع Supabase. غيّر السطرين اللي تحت بس.
// من Supabase: زر Connect فوق (أو Settings ثم API Keys).
//   SUPABASE_URL       = Project URL، شكله https://xxxx.supabase.co
//   SUPABASE_ANON_KEY  = Publishable key، يبدأ بـ sb_publishable_
// المفتاح اللي يبدأ بـ sb_secret_ لا ينحط هنا أبدًا.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'YOUR_PROJECT_URL';
export const SUPABASE_ANON_KEY = 'YOUR_PUBLISHABLE_KEY';

export const configured = !SUPABASE_URL.startsWith('YOUR_') && !SUPABASE_ANON_KEY.startsWith('YOUR_');
export const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
export const BOX_ID = 'WD-01';
export const NOT_LINKED = 'الموقع ما انربط بـ Supabase للحين. افتح js/supabase.js وحط الرابط والمفتاح.';

export async function readBox() {
  if (!configured) return null;
  const { data } = await supabase.from('locker_status').select('*').eq('id', BOX_ID).maybeSingle();
  return data || null;
}

// Public URL of a photo in the item-photos bucket.
// Only paths made by the site (<uuid>.jpg) are ever used as image sources.
export const isRealPhoto = (p) => typeof p === 'string' && /^[0-9a-f-]{36}\.jpg$/.test(p);
export const photoUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/item-photos/${encodeURIComponent(path)}`;
