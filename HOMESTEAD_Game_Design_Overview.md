x# HOMESTEAD — Game Design Overview

**Document type:** Vision & Design Bible (non-technical)
**Companion document:** HOMESTEAD_PRD.md (technical product requirements for the AI builder)
**Version:** 1.0
**Status:** Approved design direction from creative lead

---

## 1. Elevator Pitch

**HOMESTEAD** is a third-person, cel-shaded, day/night farm-defense game. By day you run a
family farm under a colony dome on a hostile alien world — planting, harvesting, raising
cattle, repairing your homemade mech, and buying gear from the weekly orbital freighter. By
night, tears open in the dome and swarms of native creatures — the settlers dismissively call
them **Vermin** — pour in to eat your cattle, melt your crops, and kill your family. You climb
into your mech and hold the line.

Every run is endless and escalating. You will eventually be overrun. The question is:
**how many nights can you last?**

One sentence: *Stardew Valley's farm, The Riftbreaker's siege, a run-based "how far can you
get" structure — piloted from inside a scrap-built mech, in the tone of a tired farmer who
treats an alien horde like a coyote problem.*

---

## 2. Tone & Creative Direction

The emotional register is **bored competence in the face of horror**. These are not soldiers;
they are farmers who happen to own war machines the way farmers own tractors. The horror is a
chore. The mechs smell like diesel and hay. Turrets are hidden in hay bales. The missile
battery lives inside the grain silo. Dialogue is dry, rural, understated:

> "Vermin again."
> "Third time this week."
> "Gonna be a long night. Put the kettle on."

**The dark joke underneath everything:** the players are the invaders. Humanity terraformed
this planet and built domed colonies on it. The Vermin are the natives defending their home.
The game never lectures about this — it reveals it, environmentally and in flavor text, the
way the source inspiration does with its final shot. Long-time players should slowly realize
the "monsters" never started this.

**Violence:** heavy, physical, satisfying. Green ichor sprays, carapaces shatter, limbs are
blown off and enemies drag themselves forward on stumps. Mechs lose arms, weapons, and legs
as visible, physical damage — never a red blink. Destruction is the feedback language of the
entire game.

**Art direction:** stylized cel-shaded 3D — bold outlines, painterly comic shading, saturated
warm farm palette by day shifting to cold moonlit blues and the sickly green of Vermin blood
and acid by night. Chunky, homemade, asymmetrical mech silhouettes: welded plates, mismatched
paint, a scarecrow with a lightbulb head in the cornfield.

---

## 3. World & Lore (original IP)

- **The planet:** a terraformed frontier world orbiting a distant star, ringed like Saturn.
  Human civilization here lives in **domes** — shimmering energy shields over pockets of
  transplanted Earth ecology. Outside the domes, the planet still belongs to the Vermin.
- **Your dome:** an agricultural dome called **Greenreach Valley** — four family farms, a
  shared town depot, dirt roads, a ridge line along the dome's edge.
- **The Hub:** the unseen central civilization. Once a week, a heavy cargo lifter descends
  through a controlled aperture in the dome, buys the valley's harvest and beef, and delivers
  whatever the families ordered the week before. The Hub does not send soldiers. The farms
  defend themselves.
- **The Vermin:** native fauna that tear through weak points in the dome at night. Nobody in
  the valley philosophizes about them. They are treated like weather.
- **The mechs:** homemade, hand-welded agricultural machines retrofitted for war. Every family
  has one, kept in the barn. By day they pull combines and lift crates; by night the work
  attachments come off and the guns bolt on.

---

## 4. Design Pillars

1. **The farm is the health bar.** Enemies want your cattle, crops, and people — not just you.
   Defense placement, sensor intel, and where you stand all matter because everything you own
   is edible.
2. **Machines you maintain, not stats you read.** Ammo runs dry mid-fight. Arms get torn off.
   You repair in the barn, reload from drone drops, and feel every dent.
3. **Days are earned by nights; nights are funded by days.** The two halves of the loop feed
   each other. Every credit is a crop you protected; every upgrade is a night you survived.
4. **Escalation without end.** Difficulty always rises. Every run ends in being overrun. The
   score is nights survived; the meta-game is coming back stronger.
5. **People are permanent.** Your spouse, your kids, your neighbors — all mortal, all
   per-run-permanent. Loss is the story engine.

---

## 5. The Core Loop

### The Day (≈10 real minutes)
Wake at dawn. Straggler Vermin inside the dome are dead or scattered. Then:
- **Farm:** drive the planter, extend fields, place sprinklers, tend cattle, harvest with the
  combine on harvest day (neighbors harvest alongside you).
- **Maintain:** repair mech damage at the barn (credits), swap between **work loadout**
  (lifter claws, combine hitch, crate forks) and **combat loadout** (guns).
- **Build:** buy and place turrets, upgrade sensors, reinforce the compound.
- **Trade:** on freighter day, sell the week's harvest and meat, collect last week's order,
  place next week's order.
- **Command:** review the sensor forecast for tonight, position neighbor mechs, decide where
  you'll stand.

### The Dusk (gradual)
Light fades gradually. You can keep working into the dark — greed is allowed — but the first
breach can catch you in a work loadout, out of position, with your family still in the fields.
**Sounding the alarm** sends all non-combatants to the bunker. Sound it too late and people die
outside.

### The Night (≈8 real minutes, lengthening as runs progress)
Breaches tear open at the dome's weak points (six known locations; later, burrowers emerge
from the soil itself). Vermin flow in continuously — no wave breaks, just escalating pressure
until dawn. They pursue goals: cattle first, crops, defenses, and above all **people and the
bunker door**. You fight from the mech, exit on foot when you must, call ammo drones, order
neighbors around, and keep the silo cannon loaded for a Big One. At dawn, breaches seal.
Count your losses. Do it again.

### The Week
Crops take multiple nights to mature — a torched field is days of income gone, not seconds.
Harvest day, then freighter day. The weekly ordering rhythm (gear arrives *next* freighter)
forces planning: order the railgun now for the horde you'll face in ten nights.

---

## 6. The People

- **Your pilot:** man or woman, name and light cosmetic customization.
- **Your spouse:** chosen at run start (husband or wife). Runs **mission control** from the
  bunker command suite: live sensor map, breach callouts, remote turret control, drone
  dispatch, and the farm's hidden **silo cannon**. Their usefulness scales with sensor
  upgrades you buy. Can pilot a mech or fight on foot if it comes to that.
- **Two kids:** help with daytime chores (slower than adults), and can fly the family
  **utility drone** — scouting, small grenade drops, a light gun when upgraded.
- **Three neighbor families:** each with a farm, a spouse, 1–3 kids, and a mech whose chassis
  *you* assign at run start (you're the valley's de facto militia leader). Pilot personalities
  (aggression, discipline) are generated per run. Command them tactically at night or leave
  them autonomous defending their own land.
- **Death is permanent for the run.** Pilots can die. Kids can die. When a farm's family is
  wiped or widowed, survivors shelter at your compound and their fields become yours to work —
  the valley visibly hollowing out is the run's death spiral made physical.
- **Takeover chain (when your character dies):** you continue as your spouse (mech or on
  foot), then a surviving kid (drones and turret suite only — a desperate endgame), then
  surviving neighbor pilots. **Game over when the bunker falls or no one is left.**

---

## 7. The Mechs

Four chassis, one per family, assigned by you at run start. All share the slot system:
**left arm / right arm / shoulder / back-utility**, plus swappable **work attachments** for
daytime. All mechs can farm; some farm better.

| Class | Silhouette | Fantasy | Combat profile | Farm profile |
|---|---|---|---|---|
| **Workhorse** | Broad bipedal, cab in the chest | Hank-style all-rounder | Balanced armor, ammo, speed | Best farmer — combine hitch, strong lifter arms |
| **Longstride** | Tall, lean, long-legged | Scout / first responder | Fastest, lightest armor, small ammo bays | Weak farmer, great courier |
| **Widow** | Low four-legged spider | Stable weapons platform | Slowest, most stable (accuracy bonus, heavy shoulder mounts), all-terrain | Mediocre farmer, can't pull the combine |
| **Jackknife** | Top-heavy, garish, homemade | Glass cannon | Highest damage ceiling, exotic weapon slots, slow reloads, thin armor, smallest reserves | Poor farmer |

**Shared mech systems:**
- **Ammo economy:** every weapon has a magazine and a reserve. Reserves refill at the barn or
  via **drone resupply** called mid-fight (costs credits, arrives by parachute — generous, not
  punishing, but running dry mid-swarm should happen when you get greedy).
- **Locational damage:** arms, legs, and mounted weapons are individually damageable and
  destructible. A one-armed mech fights on. A legged mech crawls. Field-repairable if not
  fully destroyed; barn repairs between nights cost credits.
- **Ejection:** pilots can bail from a dying mech and flee on foot.
- **Reactor overload (self-destruct):** the last resort. Massive area detonation, the mech is
  **gone for the entire run**, pilot ejects at the final second with survival odds improvable
  in the meta tree. A destroyed family's farm remains workable by the survivors.

---

## 8. The Vermin

Native fauna. Chitinous, eyeless, mouths full of needles, green blood. Goal-driven every
night: eat cattle, melt crops, smash defenses, and break into the bunker where the soft things
hide. Sometimes they go for you — mostly they go for what you love.

| Type | Intro (approx.) | Role | Signature |
|---|---|---|---|
| **Skitters** | Night 1 | Fast dog-sized swarmers | Numbers, leaping, leg-loss crawl behavior |
| **Spitters** | ~Night 4 | Ranged artillery | Green acid glob: corrodes mech armor over time, **kills crops**, leaves burning ground pools |
| **Bruisers** | ~Night 8 | Slow heavy shock troops | Armor plates that must be shot off; hits send mechs staggering |
| **Shriekers** | ~Night 14 | Flyers | Ignore ground defenses, dive at cattle and people, scream buffs nearby Vermin |
| **Burrowers** | ~Night 20 | Sappers | Emerge **inside** the dome — even inside your fields; only late-tier sensors detect tunnels |
| **Broodmothers** | ~Night 26 | Mobile spawners | Waddle in and start birthing Skitters; kill the source or drown |
| **Big Ones** | ~Night 30, recurring | Siege bosses | Building-sized. No scripted kill: blast armor plates off locationally, cripple legs, the mouth is the soft spot, the silo cannon hits like a train. Environmental anchor points let a mech brace against its charge. |

Difficulty scales primarily by **count, composition, and simultaneous breach pressure** — not
HP inflation — so the destruction physics stay meaningful forever.

---

## 9. Defense & Intelligence

- **Six dome weak points** ring the valley — known, learnable, defensible. Later nights open
  multiple at once; burrowers eventually make "the edge" a lie.
- **Turrets:** bought with credits, placed anywhere on your land, infinite ammo, destructible
  (rebuy or repair at half cost). Disguised as farm equipment — hay-bale gun nests, water-tank
  autocannons.
- **The silo cannon:** the compound's hidden heavy gun. Long reload, devastating hit. Fired by
  the spouse from the bunker (or by a co-op player in Phase 2).
- **Sensor suite (bunker):** four upgrade tiers —
  **T1** breach direction only → **T2** enemy count estimate + composition → **T3** next-night
  forecast at ~70% confidence → **T4** ~90% forecast (never certain) + underground burrow
  detection. Intel is the real difficulty knob you buy.
- **The alarm:** you decide when the family runs for the bunker. Early = lost farm labor.
  Late = funerals.
- **The bunker:** sensor/turret command suite and the family's last shelter. Its blast door
  has a health bar. When the door falls and the last survivor dies, the run ends.

---

## 10. Economy & Progression

- **One currency: credits.** Earned from the weekly freighter sale (crops + beef — the engine,
  ~85–90% of income) and a small **bounty per kill** (garnish, rewards aggression).
- **Food:** a share of every harvest and slaughter feeds the compound before sale. Shortfalls
  don't kill — they **weaken**: slower chores, degraded sensor readings, grounded kid drones.
  A soft spiral you can farm your way out of.
- **The freighter:** sell on arrival, then place orders that arrive **next week**. Delayed
  gratification is sacred — no express delivery. Ammo restocks, weapons, chassis, turrets,
  calves, seed, sensor tiers all flow through it.
- **In-run mech skill trees:** a modest per-chassis tree (~10–12 nodes) bought during the run;
  resets each run. Neighbor pilots spend their own.
- **Global meta tree (persists across runs):** XP from kills, weighted by enemy type. Three
  branches — **Pilot** (handling, reloads, ejection survival), **Homestead** (starting
  credits, yields, cheaper defenses, extra calves), **Arsenal** (unlocks new weapons, turret
  types, drone types, and chassis into the freighter catalog — veterans have a bigger toy box
  *available*, but everything still costs in-run credits).
- **Difficulty knobs at run start:** starting funds, breach frequency, Vermin aggression.
  Future maps and planets (harder terrain, new Vermin) extend the ladder.

---

## 11. Structure & Platform Vision

- **Run-based endless sandbox.** Nights survived = score. The year calendar is flavor only —
  no seasons. You will lose; the leaderboard is your own history.
- **Phase 1 — Single-player** (this PRD): you hot-swap between any allied mech at will; AI
  runs the rest under your standing orders.
- **Phase 2 — Co-op, up to 8 players:** 4 mech pilots + 4 support players (spouses running
  bunker suites: sensors, remote turrets, drone dispatch, silo cannon — a light RTS layer over
  the pilots' action layer). Downed players are revived via repair/rescue; a fully dead player
  takes over a family member. Phase 1 is architected so this bolts on, not rebuilds.
- **Phase 1.5 (post-MVP):** inter-dome radio trading with drone caravans that can be ambushed.
- **Tech:** browser-first prototype in Three.js + Rapier physics; design kept engine-agnostic
  for a possible move to a native engine if the game outgrows the browser.

---

## 12. Why This Will Be Fun (design bets)

1. **The greed dial:** working into the dusk, planting the expensive slow crop, skipping a
   turret to afford the railgun — every system lets you gamble.
2. **Physical combat feedback:** dismemberment on them, dismemberment on you. A night's story
   is written on your mech's hull.
3. **Intel as drama:** a 90%-confident forecast that's wrong once is scarier than no forecast.
4. **Protecting things that matter:** cattle you raised, fields you extended, kids you armed
   with a grenade drone. Loss aversion is the strongest engagement loop in games.
5. **The quiet reveal:** the longer you survive, the more the world hints that you're the
   invasion. Endless mode gets thematically darker the better you are at it.
