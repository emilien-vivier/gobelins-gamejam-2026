# Controller

The arcade ring controller: a ring slides along a tube (the teat) and can be squeezed. An Arduino reads both and sends them to the game in the browser over USB, through Web Serial.

- `paf_controller/paf_controller.ino`: Émilien's firmware (Arduino UNO R4 Minima or WiFi).

## Hardware and wiring

| Part | Arduino UNO R4 |
|---|---|
| VL53L0X laser (Pololu-style module, board marked "VL53L0/1XV2") VIN | 5V |
| laser GND | GND |
| laser SDA | A4 (or the pin marked SDA) |
| laser SCL | A5 (or the pin marked SCL) |
| laser XSHUT, GPIO1 | not connected (XSHUT to GND turns the laser off) |
| pressure sensor | A0 (an FSR needs a 10 kΩ resistor from A0 to GND, its other leg on 5V) |

The laser looks along the tube at the ring: in Émilien's tube it reads about 60 mm (top) to 130 mm (bottom) (his values, 2026-12-17; the game's defaults). About 8190 means it sees nothing. Under about 30 mm its readings get unreliable.

## Upload

1. Arduino IDE, Boards Manager: install **Arduino UNO R4 Boards**, then pick the board and its port.
2. Library Manager: install **VL53L0X by Pololu** (not Adafruit's: the code uses Pololu's functions). A VL53L1X chip needs Pololu's VL53L1X library instead, and a changed setup.
3. Upload. In the serial monitor (115200 baud, "New line"), send `type:ping`: the board answers `type:ready__controller:paf_controller`. "Sensor init failed" means the laser does not answer on I²C: check the wiring first.

Close the serial monitor before playing: only one program can open the port at a time.

**On the Axis arcade cabinet**, plug the board into the cabinet: its launcher opens the port, sends the same `type:ping` and keeps the board once it answers `type:ready__controller:paf_controller`, then passes its lines to the game (see "Arcade cabinet (Axis)" in `apps/game/README.md`). Nothing to click in the game. The launcher tries 115200 baud first, our speed. If the board's name changes in the firmware, change `CONTROLLER_CONFIG.cabinetName` too.

## Protocol (115200 baud, one message per line, ending in `\r\n`)

Fields joined by `__`, each `name:value`.

| Direction | Line | When |
|---|---|---|
| game → board | `type:ping` | the game asks who is there, every 0.5 s after connecting until it gets an answer |
| board → game | `type:ready__controller:paf_controller` | on boot and on each ping |
| board → game | `type:alternative__key:sensor__pressure:<0..1023>__position:<mm>__velocity:<mm/s>__acceleration:<mm/s²>` | when a value changed past its threshold (pressure 10, position 5 mm, speed 20 mm/s, acceleration 100 mm/s²) |

A still ring sends nothing: after connecting, the game shows the controller's values once the ring moves or is squeezed.

The laser reads about 50 times a second (`setMeasurementTimingBudget(20000)` and `startContinuous()` with no pause). `ALPHA_POS` smooths the position on the board; up to about 0.5 makes the game feel more direct, a bit noisier.

## In the game

Chrome or Edge only (Web Serial). Start the game (`pnpm start:game`), show the debug panel (H), then "Connect the controller" in the bar at the bottom, or "controller" → "connect" in the panel, and pick the board's port. Chrome remembers the choice: the next times, and when the board is plugged back in, the game reconnects on its own, no click needed. The mouse and Space keep working until the controller's first values arrive, and again once it is unplugged.

The debug panel's "controller" folder shows the live values (raw mm and pressure, what the game gets, lines per second) and calibrates: "top = ring now" and "bottom = ring now", or slide the ring end to end and "top..bottom = range seen"; "rest = pressure now" and "max = strongest squeeze seen". The calibration is remembered in that browser. Defaults are in `apps/game/src/common/gameConfig.ts` (`CONTROLLER_CONFIG`).

Without the hardware: "fake controller (no hardware)" in that folder, or open the game with `?fakeController` (dev only). It plays the same protocol, cut in random chunks like a real cable, with a ring going up and down and squeezing on the way down.
