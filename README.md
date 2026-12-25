# Savan

A demonstration property site: a 22-storey tower where every floor opens into a plan, prices and a furnished flat you can walk through. The project, prices and availability are fictional.

Next.js, React Three Fiber, Tailwind CSS. The tower is an original path-traced render (`scripts/render-tower.mjs`), set in a generated city (`scripts/render-city.mjs`) and assembled by `scripts/make-hero.mjs`. Interior light is baked by `scripts/bake.mjs`.

The hero photograph exists by night and by day. For the day version set `TIME=day`, then run `node scripts/render-city.mjs hero day 3200 9`, `node scripts/render-tower.mjs 30 32` and `node scripts/make-hero.mjs`.

## Run

```
npm install
cp .env.example .env.local   # set ADMIN_PASSWORD and SESSION_SECRET
npm run dev                  # http://localhost:3100
```

The sales desk is at `/admin`.

## Data

Enquiries and flat status are kept in SQLite under `.data`. On Vercel only temporary storage is writable, so they are lost when an instance restarts; connect a hosted database before taking real enquiries.

## Credits

Some furniture models and textures are CC0 works from [Poly Haven](https://polyhaven.com).
