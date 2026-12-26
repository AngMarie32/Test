# Market city

A 3D night world that shows the state of the market. Eight district buildings each vote on
the day, and couriers carry the votes to the Regime tower in the middle. The Themes button switches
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
| `js/village.js` | Strategy houses, their growth, the Great Hall building |
| `js/hall.js` | Great Hall dashboard, Strategies panel, reading the sources |
| `js/ninja.js` | NinjaTrader add-on for the optional inbox |
| `api/`, `server/` | The optional inbox: receives webhooks directly |

Live prices work only on the published claude.ai page, through the viewer's own Robinhood
connector, using three read-only tools: `get_equity_historicals`, `get_equity_quotes` and
`get_index_quotes`.

## Strategies and alerts

Every strategy is a house. It grows at 10 and 50 closed trades, and its colour shows its position.
The Great Hall shows all of them on one page. Until a source is connected, the houses are samples.

On the published page, strategies and alerts arrive through claude.ai custom connectors, named exactly:

| Connector | Gives | Needs |
| --- | --- | --- |
| Trade Pulse | Strategies and confirmed fills | A read-only `read_city` tool on the site's MCP server |
| Free Agent Trader | Published alerts | An MCP server with the same tool |
| Market City | Strategies sent straight to the inbox | The inbox below |

The Strategies panel holds the full request to paste into each Lovable project.
The page only reads from the first two. It never places orders.

The page asks for new trades every 20 seconds and re-reads the whole history every 5 minutes, when you come back to
the page, and on Check again. Trades edited, added late or cleared on the site therefore change here too. Alerts are
re-read in full every time.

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
