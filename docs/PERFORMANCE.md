# Many users at the same time

`scripts/loadTest.ts` fills a PostgreSQL with 10,000 companies (200,000 meters, 800,000 readings) and lets many
signed-in people work at once: nine of ten requests open the whole portal, one saves a change. GitHub repeats it with
every upload; the figures are shown as notices of the check "hosting".
