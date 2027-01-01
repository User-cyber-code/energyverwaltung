# Many users at the same time

`scripts/loadTest.ts` fills a PostgreSQL with 10,000 companies (200,000 meters, 800,000 readings) and lets many
signed-in people work at once: nine of ten requests open the whole portal, one saves a change. GitHub repeats it with
every upload; the figures are shown as notices of the check "hosting".

## Measured on 2 January 2027 (GitHub computer; database and load test on the same machine)

| Portal | At the same moment | Requests per second | Half answered within | 95 % within | Errors |
|---|---|---|---|---|---|
| ½ processor, 512 MB (Render free) | 10 | 28 | 0.3 s | 0.6 s | 0 |
| ½ processor, 512 MB (Render free) | 50 | 31 | 1.4 s | 2.4 s | 0 |
| ½ processor, 512 MB (Render free) | 200 | 34 | 4.8 s | 8.2 s | 0 |
| 1 server, 1 processor | 50 | 69 | 0.7 s | 1.2 s | 0 |
| 2 servers, 1 processor each | 100 | 118 | 0.9 s | 1.2 s | 0 |

The list of 10,000 customers in the LORE view takes 0.3 s with one processor.

## What this means (calculated, not measured)

Assumption: a person who works in the portal clicks once every 30 seconds.

| People working at the same moment | Requests per second | Servers with 1 processor |
|---|---|---|
| 800 | 27 | the free server, at its limit |
| 2,000 | 67 | 1 |
| 10,000 | 333 | 5–6 |
| 100,000 | 3,300 | about 50 |
| 1,000,000 | 33,000 | about 500, plus a database built for it |

Two servers reached 1.7 times the speed of one. Beyond that the database becomes the limit first. Before such
numbers: replicas for reading, files in an object store instead of the database, and smaller answers than the whole portal.
Supabase limits the connections: servers × `DATABASE_POOL_SIZE` has to stay below that limit.
