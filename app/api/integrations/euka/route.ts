import { NextResponse } from 'next/server';
import { access, sbAnon, SERVER_SECRET } from '@/lib/supabase-server';
import { eukaBrands } from '@/lib/euka';

export const dynamic = 'force-dynamic';

// Connect a shop to its Euka brand with an OpenAPI key. The key is stored server-side only.
export async function POST(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canEdit, s } = await access(ws);
  if (!user || !canEdit) return NextResponse.json({ error: 'No access' }, { status: 403 });
  const { data: staff } = await s.rpc('hub_is_staff');
  if (!staff) return NextResponse.json({ error: 'Team only' }, { status: 403 });
  const { key, brand_id } = await req.json().catch(() => ({}));
  if (!key || !/^euka_/.test(String(key).trim())) return NextResponse.json({ error: 'That does not look like a Euka OpenAPI key (it starts with euka_).' }, { status: 400 });
  let brands: { id: string; name: string }[];
  try { brands = await eukaBrands(String(key).trim()); } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
  if (!brands.length) return NextResponse.json({ error: 'This key cannot see any Euka brands.' }, { status: 400 });
  const brand = brand_id ? brands.find((b) => b.id === brand_id) : brands.length === 1 ? brands[0] : null;
  if (!brand) return NextResponse.json({ choose: brands });
  const { error } = await sbAnon().rpc('hub_server_integration_save', { p_secret: SERVER_SECRET, ws, p_provider: 'euka', p_key: String(key).trim(), p_meta: { brand_id: brand.id, brand_name: brand.name }, p_uid: user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, brand });
}

export async function DELETE(req: Request) {
  const ws = new URL(req.url).searchParams.get('ws') || '';
  const { user, canEdit } = await access(ws);
  if (!user || !canEdit) return NextResponse.json({ error: 'No access' }, { status: 403 });
  await sbAnon().rpc('hub_server_integration_save', { p_secret: SERVER_SECRET, ws, p_provider: 'euka', p_key: null, p_meta: null, p_uid: user.id });
  return NextResponse.json({ ok: true });
}
