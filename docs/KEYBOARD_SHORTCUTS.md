# TurfHub Scoring Console Keyboard Shortcuts

All keyboard shortcuts inside scoring pads are guarded by `isTypingTarget(event.target)` so typing inside any `<input>`, `<textarea>`, `<select>`, or `contentEditable` field **never** triggers scoring events. Modifier combinations (`Cmd`, `Ctrl`, `Alt`) are also ignored.

## Global Owner Navigation

| Shortcut           | Scope                         | Action                          |
| :----------------- | :---------------------------- | :------------------------------ |
| `Cmd+K` / `Ctrl+K` | `/owner/*`                    | Open Quick-Jump Command Palette |
| `Escape`           | Any open bottom sheet / modal | Close sheet without submitting  |

## Cricket (`CricketPad`)

| Key       | Action                                      |
| :-------- | :------------------------------------------ |
| `0` – `6` | Record `0` to `6` runs off the bat (`BALL`) |
| `W`       | Open Extras sheet pre-set to Wide           |
| `N`       | Open Extras sheet pre-set to No-Ball        |
| `K`       | Open Wicket dismissal flow                  |
| `S`       | Swap batter strike (`STRIKE_SWAP`)          |

## Football & Hockey (`GoalSportPad`)

| Key        | Action                                                    |
| :--------- | :-------------------------------------------------------- |
| `G` or `1` | Record Goal for Home / Team 1                             |
| `H` or `2` | Record Goal for Away / Team 2                             |
| `P`        | Pause or Resume active period clock                       |
| `C`        | Open Card sheet (`YELLOW`/`RED`, plus `GREEN` for Hockey) |
| `F`        | Open Foul sheet (Football/Futsal)                         |

## Racket, Net & Volleyball (`RacketNetPad`)

| Key        | Action                              |
| :--------- | :---------------------------------- |
| `A` or `1` | Award Point to Left / Team A        |
| `B` or `2` | Award Point to Right / Team B       |
| `V`        | Open Change Server / Server # sheet |
| `X`        | Record Side Switch (`SIDE_CHANGE`)  |
| `T`        | Open Timeout sheet                  |

## Basketball (`BasketballPad`)

| Key           | Action                                                                           |
| :------------ | :------------------------------------------------------------------------------- |
| `1`, `2`, `3` | Add `+1`, `+2`, or `+3` points (respecting format `pointValues`) to focused team |
| `P`           | Pause or Resume game clock                                                       |
| `F`           | Open Foul sheet                                                                  |
| `T`           | Open Timeout sheet                                                               |

## Kabaddi (`KabaddiPad`, `QUICK` depth)

| Key      | Action                                                           |
| :------- | :--------------------------------------------------------------- |
| `E`      | Record Empty Raid                                                |
| `1`, `2` | Quick `+1` / `+2` Touch Raid for current raiding team            |
| `T`      | Record Tackle (+1 / Super Tackle +2 when defenders <= threshold) |
| `B`      | Record Bonus Only (+1)                                           |
| `C`      | Open Green / Yellow / Red Card sheet                             |
