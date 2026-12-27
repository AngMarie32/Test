# Market city

A 3D night world that shows the state of the market. Eight district buildings each vote on
the day, and couriers carry the votes to the Regime tower in the middle. Behind the votes, nine departments, instrument
pages and daily briefings explain the market: see [docs/QUANT.md](docs/QUANT.md). The Themes button switches
between the wizard world, the spy headquarters and the modern city. Click a building
to enter its office.

Tour starts a hands-off camera loop for a second monitor; any click or key stops it. Sound is off
until you turn it on. Themes also has a Picture setting that drops to a lighter picture on slow devices.

Open `index.html` in a browser to run it on sample prices. No build step.

| File | What to change there |
| --- | --- |
| `js/data.js` | Districts, vote rules, alerts, the rule scanner, trade file readers |
| `js/world.js` | Modern city, sky and weather, camera, theme switching |
| `js/wizard.js` | Wizard world: castle, buildings, owls, dragon, the study |
| `js/spy.js` | Spy headquarters: base, radar, drones, helicopter, rain |
| `js/office.js` | Office and what each monitor shows |
| `js/houses.js` | Village cottages and city towers that fill each town |
| `js/people.js` | Walking, talking, riding and seated people: poses, paths, how many of each |
| `js/models.js` | Trees, cars, helicopter, drones, fire, roofs, placing props |
| `js/ground.js` | Streets, pavements, cobbles and snow |
| `js/assets.js` | Loads the picture packs in `assets/` when a theme needs them |
| `js/sound.js` | Every sound, made in code, and the background wind and music |
| `js/app.js` | Labels, panels, camera tour, when sounds play, live price connection |
| `js/sources.js` | Where strategies and alerts come from, and the requests to paste into Lovable |
| `js/strategies.js` | Dollars per point, position and profit maths, the sample village |
| `js/quant/` | The market engine: calendar, maths, instruments, models, departments, weights, research, briefings. No page or theme code |
| `js/brain.js` | Runs the engine, saves briefings and settings, asks Claude only on request |
| `js/desk.js` | What the market rooms show beside the monitors |
| `test/` | `node --test test/*.mjs` |
| `js/village.js` | Strategy houses, their growth, the Great Hall and the alerts building |
| `js/hall.js` | Great Hall dashboard, Strategies panel, reading the sources |
| `js/alerts.js` | Alert types, the four daily sends, the 6am day change, the archive's rules, sample alerts |
| `js/rooms.js` | The alerts building: front desk, a room for each type, the archive, live prices beside alerts |
| `js/ninja.js` | NinjaTrader add-on for the optional inbox |
| `api/`, `server/` | The optional inbox: receives webhooks directly |

Live prices work only on the published claude.ai page, through the viewer's own Robinhood
connector, using eight read-only tools: `get_equity_historicals`, `get_equity_quotes`, `get_index_quotes`,
`get_index_historicals`, `get_crypto_quotes`, `get_option_chains`, `get_option_instruments` and `get_earnings_calendar`. While you are in a room its prices refresh every 30 seconds, with today's
5 minute bars. Each room says whether its prices are live, from the last close, or samples.

## Strategies and alerts

Every strategy is a house. It grows at 10 and 50 closed trades, and its colour shows its position.
The Great Hall shows all of them on one page. Alerts are kept apart, in their own building. Until a source is connected, the houses are samples.

On the published page, strategies and alerts arrive through claude.ai custom connectors, named exactly:

| Connector | Gives | Needs |
| --- | --- | --- |
| Trade Pulse | Strategies and confirmed fills | A read-only `read_city` tool on the site's MCP server |
| Free Agent Trader | Published alerts | An MCP server with the same tool |
| Market City | Strategies sent straight to the inbox | The inbox below |

The Strategies panel holds the full request to paste into each Lovable project.
The page only reads from the first two. It never places orders.

The page asks for new trades every 20 seconds and re-reads the whole history every 5 minutes, when you come back to
the page, and on Check again. Trades edited, added late or cleared on the site therefore change here too.

### The alerts building

The Owlery, the Wire Room or the Alert Center, depending on the theme. Inside are a front desk, a room each for stocks,
options, futures, forex and perps, and the archive. A new alert lights a beam over the building.

- The day runs from 6am to 6am New York time, so the 7pm send stays up overnight. At 6am the rooms clear.
- Every day is kept in the archive, in the page's own private database (collection `alert-days`, one record per day).
  Without that database, for example when the page is opened from a file, the last 120 days stay in the browser.
- An alert's room comes from the feed's `market` field, or from its symbol when that is missing. Its send comes from the
  `send` field, or from the time it arrived. Change the times in `SENDS` in `js/alerts.js`.
- An alert deleted on the site goes from here too, as long as the site still returns alerts from that time.
  Older days stay as they were.
- Stock and option alerts show the live share price, perps the spot price. Robinhood has no futures or forex prices.
- If a send or a type has not arrived for a week, the front desk says so and gives the request to paste into Lovable.

## Optional inbox

For strategies that do not go through Trade Pulse. Deploy this folder to Vercel with an Upstash Redis
database connected, which sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Open the site at once and press
"Make this my inbox": the first visitor becomes the owner. Save the city key it shows. If it is lost,
delete the `key` entry in the Redis database and claim the inbox again. The strategies stay.
Never commit the key, webhook links or tokens.

## Picture packs

`assets/*.js` hold the photographed surfaces, people and props as text, so the page works from a file and inside
claude.ai. A theme's packs load the first time it is chosen (about 2 MB for spy, 4 MB for wizard). If one
cannot load, plain shapes stay in its place.

Everything in them is free to use without credit (CC0). With thanks to:

- [Poly Haven](https://polyhaven.com): stone, slate, cobble, snow, wood, concrete and asphalt surfaces; lamps, doors, statue, barrels, chairs and desk things
- [MakeHuman](https://static.makehumancommunity.org) and its MPFB add-on: bodies, faces, hair, shoes and base clothing
- MargaretToigo (MakeHuman community): the suits

The walls, robes, coats, cars, aircraft, trees, owls and dragon were made for this project.
