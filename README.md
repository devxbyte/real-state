# Savan

A demonstration property site: a 22-storey tower where every floor opens into a plan, prices and a furnished flat you can walk through. The project, prices and availability are fictional.

Next.js, React Three Fiber, Tailwind CSS. The tower is an original path-traced render (`scripts/render-tower.mjs`, assembled by `scripts/make-hero.mjs`).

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

Lake panoramas, some furniture models and some textures are CC0 works from [Poly Haven](https://polyhaven.com).
