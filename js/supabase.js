// Supabase client + config. Paste your project values (Project Settings → API). The anon key is public by design.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://fzgzjdoqpszwgkinlsiu.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_PoCCybL-eafqeGfMhpmVmg_WcyKroGl';

export const configured = !SUPABASE_URL.startsWith('YOUR_') && !SUPABASE_ANON_KEY.startsWith('YOUR_');
export const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// Public URL of a photo in the item-photos bucket.
// Only paths made by the site (<uuid>.jpg) are ever used as image sources; anything else falls back to a stock photo.
export const isRealPhoto = (p) => typeof p === 'string' && /^[0-9a-f-]{36}\.jpg$/.test(p);
export const photoUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/item-photos/${encodeURIComponent(path)}`;
