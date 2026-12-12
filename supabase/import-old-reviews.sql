-- Chicken Roll Ratings: bring over the reviews from the Claude version.
-- 1. Each person makes an account on the website first.
-- 2. Replace the two email addresses below (keep the quote marks).
-- 3. Paste into Supabase -> SQL Editor -> new query, then click Run.
-- Running it again doesn't make duplicates. If one person hasn't signed up
-- yet, their part does nothing; run it again once they have.

-- Person A: 2 reviews, Dunnes Stores Maynooth
insert into public.docs (coll, uid, items)
select 'rolls', id::text, '{"mxgsc003kl45o8":{"at":1796860475139,"lat":53.38222,"lon":-6.59395,"notes":"","order":{"chicken":"Spicy fillet","fills":["Lettuce","Red onion"],"sauces":["Mayo"],"size":5,"toasted":false},"osm":"n401248769","price":5,"scores":{"bread":5,"chicken":4.5,"crunch":2.5,"dist":5,"fill":5,"fresh":3.5,"qual":3,"rmt":2,"sauce":4,"spcm":3,"value":4.5},"shop":"Dunnes Stores","street":"Mill Street","sub":"Maynooth"},"mxj0e4rz24oqq8":{"at":1796994943919,"lat":53.38222,"lon":-6.59395,"maker":"chinease woman","notes":"","order":{"chicken":"Spicy fillet","fills":["Lettuce","Red onion"],"sauces":["Mayo"],"size":5,"toasted":false},"osm":"n401248769","price":4.9,"scores":{"bread":5,"chicken":5,"crunch":6.5,"dist":6,"fill":6.5,"fresh":5,"qual":5.5,"rmt":5.5,"sauce":5.5,"spcm":7,"value":5.5},"shop":"Dunnes Stores","street":"Mill Street","sub":"Maynooth"}}'::jsonb
from auth.users where email = 'PERSON-A-EMAIL'
on conflict (coll, uid) do update set items = public.docs.items || excluded.items;

-- Person B: 1 review, Centra Lucan
insert into public.docs (coll, uid, items)
select 'rolls', id::text, '{"mxjmqvkqz8yzzh":{"at":1797032490074,"lat":53.35659,"lon":-6.45071,"notes":"Too much cheese , over powering the flavour and sickening","order":{"chicken":"Spicy fillet","fills":["Lettuce","Cheese"],"sauces":["Taco"],"size":5.5,"toasted":false},"osm":"n506821597","price":5.5,"scores":{"bread":8,"chicken":7,"crunch":6.5,"dist":2.5,"fill":0.5,"fresh":6,"qual":5.5,"rmt":1.5,"sauce":5,"spcm":1,"value":7},"shop":"Centra","street":"Main Street","sub":"Lucan"}}'::jsonb
from auth.users where email = 'PERSON-B-EMAIL'
on conflict (coll, uid) do update set items = public.docs.items || excluded.items;

-- Check: shows each person's name and how many reviews they have.
select coalesce(p.name, '(no name yet)') as name, (select count(*) from jsonb_object_keys(d.items)) as reviews
from public.docs d left join public.profiles p on p.id = d.uid
where d.coll = 'rolls';
