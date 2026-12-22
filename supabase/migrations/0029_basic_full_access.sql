-- Basic bay tout fonksyon app la: plan peye yo diferan sèlman pa kantite itilizatè (max_members).
-- Free pa chanje. Antrepriz swiv kontra li.
update public.plans set features = features || case when kind = 'pharmacy'
    then '{"offline":true,"forecast":true,"scan":"extended","multi_branch":true}'::jsonb
    else '{"offline":true,"multi_branch":true}'::jsonb end
where tier in ('basic', 'pro', 'plus');
