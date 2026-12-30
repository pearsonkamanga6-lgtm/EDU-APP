# Deploying EduSend (`EDU-APP`) to Cloudflare Workers

This `cloudflare` branch runs EduSend on **Cloudflare Workers + Static Assets** backed directly by your **existing Supabase** database—so there are zero Render cold starts and **no teacher data is lost**.

## 1. Before You Turn Off Render
- Leave **`EDU-APP`** and **`EDU-APP-1`** running on Render during the switch.
- Copy the Supabase env vars from **`EDU-APP-1`** into **`EDU-APP`** on Render if any teachers on `edu-app-l2h8.onrender.com` need their data synced to Supabase first.

## 2. Create the Cloudflare Worker (takes ~2 minutes)
1. Go to **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect to Git**.
2. Select repository **`pearsonkamanga6-lgtm/EDU-APP`** and branch **`cloudflare`**.
3. Leave build command empty and deploy command as `npx wrangler deploy`.
4. Under **Settings → Variables and Secrets**, add these exact values (copied from Render `EDU-APP-1`):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `OWNER_EMAIL`
   - `OWNER_PASSCODE`
   - `TOKEN_SECRET` *(must match Render so existing `/restore?token=...` links continue working!)*
   - `OPENAI_API_KEY` *(optional)*

## 3. Switch Teachers With Zero Data Loss
- Once deployed, open the new `https://edusend-app.<your-subdomain>.workers.dev` URL and confirm `/api/health` returns `"supabase": true`.
- Teachers coming from `EDU-APP-1` can keep all their marks immediately using their `/restore?token=...` link from your Admin portal.
