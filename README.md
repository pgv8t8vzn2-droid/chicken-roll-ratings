# Chicken Roll Ratings

Rate Irish chicken fillet rolls with your friends. Build your order, score the roll, pin the shop on the map of Ireland and climb the leaderboard.

**Website:** https://pgv8t8vzn2-droid.github.io/chicken-roll-ratings/

## How it works

- **GitHub Pages** hosts the website (the files in this repository).
- **Supabase** stores reviews, chat, votes, friends and photos, and handles sign-in.

| File | What it is |
| --- | --- |
| `index.html` | The whole app |
| `backend.js` | Connects the app to Supabase and adds the sign-in screen |
| `site.css` | Styles for the sign-in screen and account button |
| `supabase/setup.sql` | Database setup. Run once in Supabase's SQL Editor |
| `shops.json`, `ie.json` | Shop list and the map of Ireland (from OpenStreetMap) |
| `vendor/` | The Supabase browser library |

## Security

The key in `backend.js` is Supabase's *publishable* key, which is designed to be public. What people can do is set by the row-level security rules in `supabase/setup.sql`: anyone can read, signed-in people can only add or change their own posts and photos, and only the owner can tidy up other people's.

Never put the `service_role` / secret key or the database password in this repository.

Shop data © OpenStreetMap contributors (ODbL).
