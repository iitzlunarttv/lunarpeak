# LunarPeak — Fast, Offline-First Puffco BLE Controller for iOS

A lightweight, zero-cloud Web Bluetooth controller for **Puffco Peak Pro (V1, V2, 3DXL)** and **New Proxy** designed specifically for **iPhone & iPad** via **Path Browser** or **Bluefy** (and Chrome/Edge on desktop).

No account login. No loading spinners. Works completely offline after first load.

## How to Use on iPhone / iPad

1. Install **Path Browser** or **Bluefy** from the iOS App Store (Apple Safari does not implement Web Bluetooth).
2. Close the official Puffco app (Puffco devices only accept one active Bluetooth connection at a time).
3. Put your Puffco into pairing mode: **hold the power button until the light pulses blue**.
4. Open **https://iitzlunarttv.github.io/lunarpeak/** in Path Browser or Bluefy.
5. Tap **Connect Puffco** and accept the iOS Bluetooth pairing prompt.

> Tip: Open **https://iitzlunarttv.github.io/lunarpeak/?demo** (Peak Pro 3DXL) or `?demo=proxy` (New Proxy) to launch the built-in interactive hardware simulator without a physical device.

## What Works Better Than the Official App

- **Universal Auto-Detect BLE Engine**: Automatically speaks **LORAX Peak Pro** (`pikachoid`), **LORAX New Proxy** (`toad`), and **Legacy GATT** (pre-AB Peak Pro firmware with Firmware X `0xE0` auth). Includes automatic OS bonding trigger and broad-scan fallback for iOS BLE browsers.
- **Zero Cloud Bloat & Auto-Reconnect**: Instant startup, cached offline with a PWA Service Worker, and automatic reconnection if BLE drops.
- **Pro Session Console**: Calibrated radial thermal dial, live chamber temperature curve, one-tap Start/Stop, instant active-session `+Temp`, `+Time`, and `Combo` boost controls, plus synthesized Web Audio + vibration Ready chimes.
- **Complete 3DXL & Profile Studio**: Edit all 4 on-device hardware slots (including **3DXL Vapor Control**: Standard `0.0` / High `0.5` / Max `1.0` / XL `1.5`), browse curated concentrate templates, build a stepped 4-slot pack in one tap, save unlimited profiles to your local **Profile Vault**, and export/import JSON backups.
- **Mood Lights, 4-Zone Brightness & Limited-Edition Themes**: Full RGB + animation studio (`Steady`, `Breathing`, `Rising`, `Circling`, `Slow Orbit`), instant Stealth & Lantern shortcuts, independent 4-zone Peak Pro LED brightness sliders, and 6 hardware-inspired app themes (**Onyx**, **Pearl**, **Flourish**, **Desert**, **Guardian**, **Daybreak**).
- **Hidden Telemetry & Battery Preservation**: View lifetime dabs, dabs/day, approximate dabs remaining on battery, live heater watts, battery voltage/temp, chamber type, resettable trip odometer, Ready Mode (Power Dock) picker, and **80% Battery Preservation** charge limiter.

## Local Development

Zero build step and zero dependencies:

```bash
python3 -m http.server 8765
```

Open `http://localhost:8765` in Chrome/Edge (or `http://localhost:8765/?demo` to test the simulator).

## Disclaimer

Not affiliated with or endorsed by Puffco. Use only with devices you own.
