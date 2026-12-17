create table public.comments (
  id uuid primary key default gen_random_uuid(),
  target_id text not null check (char_length(target_id) between 1 and 200),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  reply_to uuid references public.comments (id) on delete set null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);

create index comments_target_idx on public.comments (target_id, created_at);
create index comments_profile_idx on public.comments (profile_id, created_at);
create index comments_reply_to_idx on public.comments (reply_to);

create table public.comment_likes (
  comment_id uuid not null references public.comments (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, profile_id)
);

create index comment_likes_profile_idx on public.comment_likes (profile_id);

create table public.post_likes (
  target_id text not null check (char_length(target_id) between 1 and 200),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (target_id, profile_id)
);

create index post_likes_profile_idx on public.post_likes (profile_id);

alter table public.comments enable row level security;
alter table public.comment_likes enable row level security;
alter table public.post_likes enable row level security;

revoke all on table public.comments, public.comment_likes, public.post_likes from anon, authenticated;

create function private.comments_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create function private.comment_body(p_body text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_body text := trim(p_body);
begin
  if v_body is null or char_length(v_body) not between 1 and 1000 then
    raise exception 'Invalid comment' using errcode = '22023';
  end if;
  return v_body;
end;
$$;

create function public.comments(p_target text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'likes', (select count(*) from public.post_likes where target_id = p_target),
    'liked', exists (select 1 from public.post_likes where target_id = p_target and profile_id = auth.uid()),
    'comments', coalesce((
      select json_agg(json_build_object(
        'id', c.id,
        'profileId', c.profile_id,
        'name', p.name,
        'avatarUrl', p.avatar_url,
        'replyTo', c.reply_to,
        'body', c.body,
        'createdAt', c.created_at,
        'editedAt', c.edited_at,
        'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
        'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.profile_id = auth.uid()),
        'mine', coalesce(c.profile_id = auth.uid(), false),
        'canDelete', coalesce(c.profile_id = auth.uid() or private.is_admin(), false)
      ) order by c.created_at, c.id)
      from (
        select * from public.comments
        where target_id = p_target
        order by created_at desc, id desc
        limit 500
      ) c
      join public.profiles p on p.id = c.profile_id
    ), '[]'::json)
  );
$$;

create function public.add_comment(p_target text, p_body text, p_reply_to uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  burst constant int := 5;
  v_uid uuid := private.comments_user();
  v_body text := private.comment_body(p_body);
  v_id uuid;
begin
  if p_reply_to is not null and not exists (
    select 1 from public.comments where id = p_reply_to and target_id = p_target
  ) then
    raise exception 'That comment is gone' using errcode = 'P0002';
  end if;
  if (select count(*) from public.comments
      where profile_id = v_uid and created_at > now() - interval '1 minute') >= burst then
    raise exception 'Too many comments' using errcode = 'PT429';
  end if;
  insert into public.comments (target_id, profile_id, reply_to, body)
  values (p_target, v_uid, p_reply_to, v_body)
  returning id into v_id;
  perform private.notify(
    (select profile_id from public.comments where id = p_reply_to),
    'comment_reply', 'replies', v_uid, jsonb_build_object('targetId', p_target, 'commentId', v_id)
  );
end;
$$;

create function public.edit_comment(p_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.comments_user();
  v_body text := private.comment_body(p_body);
begin
  update public.comments set body = v_body, edited_at = now()
  where id = p_id and profile_id = v_uid and body is distinct from v_body;
  if not found and not exists (select 1 from public.comments where id = p_id and profile_id = v_uid) then
    raise exception 'Not your comment' using errcode = '42501';
  end if;
end;
$$;

create function public.delete_comment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.comments_user();
begin
  delete from public.comments where id = p_id and (profile_id = v_uid or private.is_admin());
  if not found then
    raise exception 'Not your comment' using errcode = '42501';
  end if;
end;
$$;

create function public.like_comment(p_id uuid, p_liked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.comments_user();
begin
  if not p_liked then
    delete from public.comment_likes where comment_id = p_id and profile_id = v_uid;
    return;
  end if;
  if not exists (select 1 from public.comments where id = p_id) then
    raise exception 'That comment is gone' using errcode = 'P0002';
  end if;
  insert into public.comment_likes (comment_id, profile_id) values (p_id, v_uid) on conflict do nothing;
end;
$$;

create function public.like_post(p_target text, p_liked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.comments_user();
begin
  if p_liked then
    insert into public.post_likes (target_id, profile_id) values (p_target, v_uid) on conflict do nothing;
  else
    delete from public.post_likes where target_id = p_target and profile_id = v_uid;
  end if;
end;
$$;

revoke all on function private.comments_user() from public, anon, authenticated;
revoke all on function private.comment_body(text) from public, anon, authenticated;
revoke all on function public.comments(text) from public;
revoke all on function public.add_comment(text, text, uuid) from public, anon;
revoke all on function public.edit_comment(uuid, text) from public, anon;
revoke all on function public.delete_comment(uuid) from public, anon;
revoke all on function public.like_comment(uuid, boolean) from public, anon;
revoke all on function public.like_post(text, boolean) from public, anon;

grant execute on function public.comments(text) to anon, authenticated;
grant execute on function public.add_comment(text, text, uuid) to authenticated;
grant execute on function public.edit_comment(uuid, text) to authenticated;
grant execute on function public.delete_comment(uuid) to authenticated;
grant execute on function public.like_comment(uuid, boolean) to authenticated;
grant execute on function public.like_post(text, boolean) to authenticated;
