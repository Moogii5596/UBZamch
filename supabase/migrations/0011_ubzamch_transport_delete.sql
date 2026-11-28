-- UBZamch: admin-PIN protected removal of one transport schedule row.
-- STILL NOT APPLIED (retried with 0012) to the project: the database tool asks for a confirmation on DELETE statements that the
-- cloud session cannot show. Run this file once in the Supabase SQL editor.

create function public.ubzamch_admin_delete_transport(p_admin_pin text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  delete from public.ubzamch_transport_schedules where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Хуваарь олдсонгүй');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function ubzamch_api.ubzamch_admin_delete_transport(p_admin_pin text, p_id uuid)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_delete_transport(p_admin_pin, p_id); $$;

revoke all on function
  public.ubzamch_admin_delete_transport(text, uuid),
  ubzamch_api.ubzamch_admin_delete_transport(text, uuid)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_admin_delete_transport(text, uuid),
  ubzamch_api.ubzamch_admin_delete_transport(text, uuid)
to anon, authenticated;

notify pgrst, 'reload schema';
