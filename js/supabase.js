// Supabase client + config. Paste your project values (Project Settings → API). The anon key is public by design.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://fzgzjdoqpszwgkinlsiu.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_PoCCybL-eafqeGfMhpmVmg_WcyKroGl';

export const configured = !SUPABASE_URL.startsWith('YOUR_') && !SUPABASE_ANON_KEY.startsWith('YOUR_');
export const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

// Public URL of a photo in the item-photos bucket.
export const photoUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/item-photos/${path}`;
