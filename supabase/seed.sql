-- Local development only. These accounts are confirmed so two devices can log in immediately.
insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change)
values
('00000000-0000-0000-0000-000000000000','11111111-1111-4111-8111-111111111111','authenticated','authenticated','maya@loop.local',crypt('LoopSocial!2026',gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','',''),
('00000000-0000-0000-0000-000000000000','22222222-2222-4222-8222-222222222222','authenticated','authenticated','noah@loop.local',crypt('LoopSocial!2026',gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','',''),
('00000000-0000-0000-0000-000000000000','33333333-3333-4333-8333-333333333333','authenticated','authenticated','avery@loop.local',crypt('LoopSocial!2026',gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),'','','','')
on conflict(id) do nothing;
insert into auth.identities(id,user_id,provider_id,identity_data,provider,created_at,updated_at,last_sign_in_at)
select id,id,id::text,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),'email',now(),now(),now()
from auth.users where email in ('maya@loop.local','noah@loop.local','avery@loop.local') on conflict(provider_id,provider) do nothing;
update public.profiles set username='maya',display_name='Maya Chen',bio='Finding little wonders in the everyday. ☀️' where id='11111111-1111-4111-8111-111111111111';
update public.profiles set username='noah',display_name='Noah Williams',bio='On the road. Collecting moments.',is_private=true where id='22222222-2222-4222-8222-222222222222';
update public.profiles set username='avery',display_name='Avery Rivera',bio='Here for a fresh perspective.' where id='33333333-3333-4333-8333-333333333333';
