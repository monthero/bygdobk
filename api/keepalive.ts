import { supabaseRpc } from './_supabase.js';

export const GET = async () => {
  const response = await supabaseRpc('shift_counts', { p_event_id: 'keepalive' });
  if (!response) return new Response('Supabase is not configured', { status: 500 });
  if (!response.ok) return new Response(`Supabase answered ${response.status}`, { status: 502 });
  return new Response('ok');
};
