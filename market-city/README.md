# Market city

A 3D night world that shows the state of the market. Eight district buildings each vote on
the day, and couriers carry the votes to the Regime tower in the middle. The Themes button switches
between the wizard world and the modern city. Click a building
to enter its office.

Open `index.html` in a browser to run it on sample prices. No build step.

| File | What to change there |
| --- | --- |
| `js/data.js` | Districts, vote rules, alerts, the rule scanner, trade file readers |
| `js/world.js` | Modern city, sky and weather, camera, theme switching |
| `js/wizard.js` | Wizard world: castle, buildings, owls, dragon, the study |
| `js/office.js` | Office and what each monitor shows |
| `js/app.js` | Labels, panels, live price connection |

Live prices work only on the published claude.ai page, through the viewer's own Robinhood
connector, using three read-only tools: `get_equity_historicals`, `get_equity_quotes` and
`get_index_quotes`.
