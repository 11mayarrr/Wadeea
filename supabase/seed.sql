-- Dev seed. Device secret for WD-01 (CHANGE before real use): wadeea-dev-secret
-- The hash below is sha256('wadeea-dev-secret').
insert into lockers (id, name, location, location_hint, device_secret_hash, last_seen_at)
values ('WD-01', 'صندوق وديعة 1', 'مبنى 3 · الدور الأرضي', 'جنب مدخل المكتبة',
        encode(extensions.digest('wadeea-dev-secret', 'sha256'), 'hex'), now())
on conflict (id) do update set device_secret_hash = excluded.device_secret_hash;

insert into items (ref, name, category, description, found_location, photo_path, status, deposited_at) values
 ('LF-0001','سماعة بيضاء','إلكترونيات','سماعة لاسلكية بعلبة شحن','المكتبة','seed/placeholder.jpg','available', now() - interval '2 hours'),
 ('LF-0002','بطاقة جامعية','بطاقات ومفاتيح','بطاقة داخل حافظة شفافة','المقصف','seed/placeholder.jpg','available', now() - interval '5 hours'),
 ('LF-0003','جاكيت كحلي','ملابس وشنط','جاكيت شتوي مقاس وسط','قاعة 204','seed/placeholder.jpg','available', now() - interval '1 day'),
 ('LF-0004','كتاب فيزياء','كتب وأدوات','كتاب مع ملاحظات بقلم رصاص','مبنى 3 الدور الأول','seed/placeholder.jpg','available', now() - interval '2 days')
on conflict (ref) do nothing;

select setval('item_ref_seq', greatest(nextval('item_ref_seq'), 100));
